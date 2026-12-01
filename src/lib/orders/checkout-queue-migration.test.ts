import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Shape of the checkout admission queue.
 *
 * The behaviour that matters — that at most a few orders run at once, in ticket
 * order, and that a dead request gives its slot back — lives in SQL and in the
 * order of operations inside the Server Action. Neither can be exercised by a
 * unit test without a database, and a queue that is only proven in production is
 * a queue nobody has seen work. So this file pins the properties that make the
 * design correct, and `supabase/validate/180_checkout_queue_behaviour.sql` asserts
 * them against a real database.
 */

const ROOT = process.cwd();
const MIGRATION = readFileSync(
  join(ROOT, "supabase/migrations/20260101000090_checkout_queue.sql"),
  "utf8",
);
const ACTION = readFileSync(
  join(ROOT, "src/lib/orders/checkout-actions.ts"),
  "utf8",
);
const FORM = readFileSync(
  join(ROOT, "src/components/checkout/CheckoutForm.tsx"),
  "utf8",
);

function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe("checkout queue migration", () => {
  it("creates the ticket table with a two-state check", () => {
    expect(MIGRATION).toContain("create table public.checkout_queue");
    expect(MIGRATION).toContain(
      "constraint checkout_queue_state_valid check (state in ('waiting', 'processing'))",
    );
    // An identity column is what makes "order by ticket" the arrival order.
    expect(MIGRATION).toContain(
      "ticket bigint generated always as identity primary key",
    );
  });

  it("keeps the queue to the service role", () => {
    // RLS with no policy denies every browser read and write; the explicit revoke
    // removes the grant Supabase's default privileges would add.
    expect(MIGRATION).toContain(
      "alter table public.checkout_queue enable row level security",
    );
    expect(MIGRATION).toContain(
      "revoke all on public.checkout_queue from anon, authenticated",
    );
    expect(MIGRATION).not.toContain("create policy");
  });

  it("serialises the admission decision behind an advisory lock", () => {
    // "Count the processing tickets, then take a slot if one is free" is a
    // read-then-write. Without the lock two callers can both see the last slot.
    expect(
      count(MIGRATION, "perform pg_advisory_xact_lock("),
    ).toBeGreaterThanOrEqual(4);
    expect(MIGRATION).toContain("select 719247301845::bigint");
  });

  it("admits in ticket order and only up to the concurrency bound", () => {
    expect(MIGRATION).toContain("order by w.ticket");
    // A caller cannot disable the bound by passing zero or null.
    expect(
      count(MIGRATION, "greatest(coalesce(p_concurrency, 1), 1)"),
    ).toBeGreaterThanOrEqual(2);
  });

  it("prunes a dead request's ticket so its slot comes back", () => {
    // The only recovery mechanism: there is no cron sweeping the queue.
    expect(count(MIGRATION, "make_interval(secs =>")).toBeGreaterThanOrEqual(2);
    expect(MIGRATION).toContain("p_stale_seconds");
  });

  it("refuses rather than queues without bound", () => {
    expect(MIGRATION).toContain("'full'::text");
    expect(MIGRATION).toContain("p_max_waiting");
  });

  it("defines every function as security definer with a pinned search_path", () => {
    for (const name of [
      "checkout_queue_lock_key",
      "checkout_queue_promote",
      "checkout_queue_admit",
      "checkout_queue_status",
      "checkout_queue_leave",
    ]) {
      expect(MIGRATION).toContain(`function public.${name}(`);
    }
    expect(count(MIGRATION, "security definer")).toBe(4);
    expect(count(MIGRATION, "set search_path = public, pg_temp")).toBe(4);
  });

  it("classifies EXECUTE for every new function", () => {
    // Supabase grants EXECUTE to anon/authenticated on every new public function
    // by default. The Phase 12 hardening ran long before this migration, so the
    // revoke has to be repeated here -- and from the named roles, not just PUBLIC.
    expect(count(MIGRATION, "from public, anon, authenticated")).toBe(5);
    expect(
      count(MIGRATION, "grant execute on function public.checkout_queue_"),
    ).toBe(5);
    expect(count(MIGRATION, "to service_role")).toBe(6); // five functions plus the table
  });

  it("does not redefine place_order", () => {
    // The admission control wraps the order transaction; it must not become a
    // second copy of it.
    expect(MIGRATION).not.toContain("function public.place_order");
  });

  it("proves itself on the database that applies it", () => {
    expect(MIGRATION).toContain("CHECKOUT QUEUE FAIL");
    expect(MIGRATION).toContain("PASS  checkout queue bounds concurrency");
  });
});

describe("checkout action uses the queue", () => {
  it("asks for a slot after the cart is known and the rate limit has passed", () => {
    // The queue must not be filled by a spammer (rate limit) and must not be
    // joined for a cart that does not exist.
    expect(ACTION.indexOf("checkRateLimit(")).toBeLessThan(
      ACTION.indexOf("acquireCheckoutSlot("),
    );
    expect(ACTION.indexOf("getCartByToken(")).toBeLessThan(
      ACTION.indexOf("acquireCheckoutSlot("),
    );
  });

  it("places the order only after it has been admitted", () => {
    expect(ACTION.indexOf("acquireCheckoutSlot(")).toBeLessThan(
      ACTION.indexOf('"place_order"'),
    );
    expect(ACTION).toContain('return { status: "busy"');
  });

  it("releases the slot in a finally, around the order transaction only", () => {
    const tryAt = ACTION.indexOf("try {");
    const finallyAt = ACTION.indexOf("} finally {");
    const rpcAt = ACTION.indexOf('"place_order"');

    expect(tryAt).toBeGreaterThan(-1);
    expect(finallyAt).toBeGreaterThan(tryAt);
    // The order call is inside the guarded block...
    expect(rpcAt).toBeGreaterThan(tryAt);
    expect(rpcAt).toBeLessThan(finallyAt);
    // ...and the release is inside the finally, so it runs on every path. The
    // finally's own body ends at the first line holding only its closing brace.
    const finallyBody = ACTION.slice(
      finallyAt,
      ACTION.indexOf("\n  }", finallyAt),
    );
    expect(finallyBody).toContain("releaseCheckoutSlot(");
    // The emails come after the release, so a slow mail provider never holds a
    // slot.
    expect(ACTION.indexOf("sendOrderConfirmation(")).toBeGreaterThan(finallyAt);
  });

  it("tells the customer to retry, in both locales", () => {
    expect(FORM).toContain('state.status === "busy"');
    expect(FORM).toContain("checkout.busyBody");

    for (const locale of ["en", "fr"]) {
      const messages = JSON.parse(
        readFileSync(
          join(ROOT, `src/lib/i18n/messages/${locale}.json`),
          "utf8",
        ),
      ) as { checkout: Record<string, string> };
      expect(messages.checkout.busyTitle, `${locale} busyTitle`).toBeTruthy();
      expect(messages.checkout.busyBody, `${locale} busyBody`).toContain(
        "{seconds}",
      );
    }
  });
});
