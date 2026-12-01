/**
 * Checkout admission control.
 *
 * The store must survive a burst of simultaneous checkouts. `place_order` is
 * already correct under concurrency — it takes stock with a conditional UPDATE,
 * so the last unit cannot be sold twice — but correctness is not capacity: every
 * checkout holds a pooled database connection for its transaction, and a burst
 * of a thousand needs a thousand connections. The pool is tens of connections,
 * so the excess waits, times out, and starves every other query on the site.
 *
 * So a checkout asks for one of a small number of slots first. The slots are
 * counted in the database (`supabase/migrations/20260101000090_checkout_queue.sql`)
 * because the site runs on more than one instance — an in-process semaphore
 * would multiply the limit by the instance count and would not exist at all on a
 * serverless platform. Only the admitted few call `place_order`; everyone else
 * waits here, in the application, holding no connection.
 *
 * This module is the waiting half: it owns the timing, the polling and the
 * decision about what a customer is told. It is deliberately pure — the database
 * calls arrive as ports — so the queue's behaviour is testable without a
 * database, which matters because a queue that is only exercised in production
 * is a queue nobody has seen work.
 */

/**
 * The tuning, in one place.
 *
 * The numbers are related, so they are explained rather than just listed:
 *
 * - `concurrency` 4 — an order transaction is a handful of inserts and updates
 *   with no network call inside it, so a slot is held for a few hundred
 *   milliseconds. Four at a time is roughly ten orders a second: it leaves the
 *   rest of the connection pool for page renders and search, and it still drains
 *   a backlog quickly.
 * - `maxWaiting` 40 — forty waiters at ten orders a second is about four seconds
 *   of backlog, which fits inside the wait budget below. A deeper queue would
 *   only convert a burst into a wall of timeouts, so beyond this the customer is
 *   told to send the order again instead.
 * - `waitBudgetMs` 5s — a checkout is a live HTTP request and the customer is
 *   watching it, so the whole action (admission, the order, both emails) has to
 *   fit inside the deployment's request limit; five seconds does that even on a
 *   10-second limit. Past the budget, "send it again in a moment" is the honest
 *   answer, and the retry is safe because the form's idempotency key is
 *   unchanged.
 * - `pollMs` 500 — with forty waiters that is about eighty tiny indexed reads a
 *   second, which is nothing next to forty concurrent order transactions.
 * - `staleSeconds` 30 — several times the longest legitimate ticket lifetime (the
 *   wait plus the checkout), so a live request is never pruned, and short enough
 *   that a request killed mid-flight returns its slot promptly. This is the only
 *   recovery mechanism: there is no cron to sweep the queue.
 * - `retryAfterSeconds` 10 — what the customer is told to wait. It is longer than
 *   one poll cycle so a retry is unlikely to meet the same full queue.
 */
export type CheckoutQueueSettings = {
  concurrency: number;
  maxWaiting: number;
  staleSeconds: number;
  pollMs: number;
  waitBudgetMs: number;
  retryAfterSeconds: number;
};

export const CHECKOUT_QUEUE_SETTINGS: CheckoutQueueSettings = {
  concurrency: 4,
  maxWaiting: 40,
  staleSeconds: 30,
  pollMs: 500,
  waitBudgetMs: 5_000,
  retryAfterSeconds: 10,
};

/** One row of `checkout_queue_admit`. */
export type CheckoutQueueAdmitRow = {
  admitted: boolean;
  ticket_id: number | null;
  queue_position: number | null;
  waiting_count: number | null;
  reason: string | null;
};

/** One row of `checkout_queue_status`. */
export type CheckoutQueueStatusRow = {
  admitted: boolean;
  queue_position: number | null;
  waiting_count: number | null;
  expired: boolean;
};

/**
 * The database calls, injected.
 *
 * Each returns `null` rather than throwing when the queue cannot be read, so the
 * caller can fail open: a checkout must never be refused because the admission
 * control itself is unavailable.
 */
export type CheckoutQueuePorts = {
  admit(): Promise<CheckoutQueueAdmitRow | null>;
  status(ticket: number): Promise<CheckoutQueueStatusRow | null>;
  leave(ticket: number): Promise<void>;
  now(): number;
  sleep(ms: number): Promise<void>;
};

export type CheckoutAdmission =
  | {
      /**
       * The order may be placed. `ticket` is null when admission was skipped —
       * either the queue is not deployed yet or it could not be read — and the
       * caller still proceeds, which is the fail-open rule.
       */
      kind: "admitted";
      ticket: number | null;
      degraded: boolean;
    }
  | { kind: "busy"; retryAfterSeconds: number };

function admitted(ticket: number | null, degraded: boolean): CheckoutAdmission {
  return { kind: "admitted", ticket, degraded };
}

/**
 * Wait for a checkout slot.
 *
 * Returns `admitted` immediately in the common case (the queue is empty), or
 * after polling until the ticket is promoted, or `busy` when the queue is full or
 * the budget runs out. A `busy` result has already left the queue, so nothing is
 * left holding a slot.
 */
export async function acquireCheckoutSlot(
  ports: CheckoutQueuePorts,
  settings: CheckoutQueueSettings = CHECKOUT_QUEUE_SETTINGS,
): Promise<CheckoutAdmission> {
  let first: CheckoutQueueAdmitRow | null;
  try {
    first = await ports.admit();
  } catch {
    // The admission control is not a reason to refuse a purchase.
    return admitted(null, true);
  }

  if (!first) return admitted(null, true);
  if (first.admitted) return admitted(first.ticket_id, false);

  // A full queue is an answer, not a wait: the request would outlive the budget.
  if (first.reason === "full" || first.ticket_id === null) {
    return { kind: "busy", retryAfterSeconds: settings.retryAfterSeconds };
  }

  const ticket = first.ticket_id;
  const deadline = ports.now() + settings.waitBudgetMs;
  // A hard stop on the loop. The deadline below is driven by the injected clock,
  // so a clock that does not advance would otherwise spin against the database.
  const maxPolls = Math.ceil(settings.waitBudgetMs / settings.pollMs) + 2;

  for (let poll = 0; poll < maxPolls; poll += 1) {
    const remaining = deadline - ports.now();
    if (remaining <= 0) break;

    await ports.sleep(Math.min(settings.pollMs, remaining));

    let row: CheckoutQueueStatusRow | null;
    try {
      row = await ports.status(ticket);
    } catch {
      // We cannot tell whether the ticket was promoted. Proceeding is the safe
      // direction — the order is idempotent — and the caller releases the ticket.
      return admitted(ticket, true);
    }

    if (!row) return admitted(ticket, true);
    if (row.expired) break;
    if (row.admitted) return admitted(ticket, false);
  }

  await releaseCheckoutSlot(ports, ticket);
  return { kind: "busy", retryAfterSeconds: settings.retryAfterSeconds };
}

/**
 * Give the slot back.
 *
 * Called from a `finally`, so it runs on success, on a refused order and on a
 * thrown error alike. A failed release is swallowed on purpose: the ticket
 * expires on its own, and turning that into an error would fail a checkout that
 * may already have succeeded.
 */
export async function releaseCheckoutSlot(
  ports: CheckoutQueuePorts,
  ticket: number | null,
): Promise<void> {
  if (ticket === null) return;
  try {
    await ports.leave(ticket);
  } catch {
    // The stale-ticket sweep in the database is the fallback.
  }
}
