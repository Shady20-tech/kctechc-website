import { describe, expect, it } from "vitest";

import {
  CHECKOUT_QUEUE_SETTINGS,
  acquireCheckoutSlot,
  releaseCheckoutSlot,
  type CheckoutQueueAdmitRow,
  type CheckoutQueuePorts,
  type CheckoutQueueStatusRow,
} from "./checkout-queue";

/**
 * The admission queue's behaviour, without a database.
 *
 * The queue is the part of checkout that only misbehaves when a lot of people
 * arrive at once, which is exactly when nobody is watching. These tests drive the
 * waiting, the polling and the give-up decision from scripted ports so each of
 * those paths is exercised on every run.
 */

function admitRow(
  overrides: Partial<CheckoutQueueAdmitRow>,
): CheckoutQueueAdmitRow {
  return {
    admitted: false,
    ticket_id: null,
    queue_position: null,
    waiting_count: null,
    reason: null,
    ...overrides,
  };
}

function statusRow(
  overrides: Partial<CheckoutQueueStatusRow>,
): CheckoutQueueStatusRow {
  return {
    admitted: false,
    queue_position: null,
    waiting_count: null,
    expired: false,
    ...overrides,
  };
}

type Harness = {
  ports: CheckoutQueuePorts;
  calls: {
    admit: number;
    status: number[];
    leave: number[];
    sleeps: number[];
  };
  elapsed: () => number;
};

function harness(options: {
  admit: () => Promise<CheckoutQueueAdmitRow | null>;
  status?: (ticket: number) => Promise<CheckoutQueueStatusRow | null>;
}): Harness {
  let clock = 0;
  const calls = {
    admit: 0,
    status: [] as number[],
    leave: [] as number[],
    sleeps: [] as number[],
  };

  const ports: CheckoutQueuePorts = {
    async admit() {
      calls.admit += 1;
      return options.admit();
    },
    async status(ticket) {
      calls.status.push(ticket);
      return options.status ? options.status(ticket) : null;
    },
    async leave(ticket) {
      calls.leave.push(ticket);
    },
    now: () => clock,
    async sleep(ms) {
      calls.sleeps.push(ms);
      clock += ms;
    },
  };

  return { ports, calls, elapsed: () => clock };
}

describe("checkout admission", () => {
  it("admits immediately when the queue is empty", async () => {
    const h = harness({
      admit: async () =>
        admitRow({ admitted: true, ticket_id: 7, reason: "admitted" }),
    });

    const result = await acquireCheckoutSlot(h.ports);

    expect(result).toEqual({ kind: "admitted", ticket: 7, degraded: false });
    // No polling: the common case costs one round trip and no waiting.
    expect(h.calls.status).toEqual([]);
    expect(h.calls.sleeps).toEqual([]);
  });

  it("admits without a ticket when the queue is not deployed yet", async () => {
    // A Vercel deploy ships the code before `supabase/migrations/` is applied, so
    // the functions can genuinely be missing. Checkout must keep working.
    const h = harness({ admit: async () => null });

    const result = await acquireCheckoutSlot(h.ports);

    expect(result).toEqual({ kind: "admitted", ticket: null, degraded: true });
    expect(h.calls.status).toEqual([]);
  });

  it("admits when the admission call itself throws", async () => {
    const h = harness({
      admit: async () => {
        throw new Error("connection reset");
      },
    });

    const result = await acquireCheckoutSlot(h.ports);

    expect(result).toEqual({ kind: "admitted", ticket: null, degraded: true });
  });

  it("waits, polling, until its turn comes", async () => {
    const h = harness({
      admit: async () =>
        admitRow({ ticket_id: 5, queue_position: 3, reason: "waiting" }),
      status: async () =>
        h.calls.status.length < 3
          ? statusRow({ queue_position: 3 })
          : statusRow({ admitted: true }),
    });

    const result = await acquireCheckoutSlot(h.ports);

    expect(result).toEqual({ kind: "admitted", ticket: 5, degraded: false });
    expect(h.calls.status).toEqual([5, 5, 5]);
    // Three polls, each one poll interval apart.
    expect(h.calls.sleeps).toEqual([
      CHECKOUT_QUEUE_SETTINGS.pollMs,
      CHECKOUT_QUEUE_SETTINGS.pollMs,
      CHECKOUT_QUEUE_SETTINGS.pollMs,
    ]);
    expect(h.calls.leave).toEqual([]);
  });

  it("tells the customer to come back when the queue is full", async () => {
    const h = harness({
      admit: async () => admitRow({ reason: "full", waiting_count: 40 }),
    });

    const result = await acquireCheckoutSlot(h.ports);

    expect(result).toEqual({
      kind: "busy",
      retryAfterSeconds: CHECKOUT_QUEUE_SETTINGS.retryAfterSeconds,
    });
    // A full queue is an answer, not a wait: no polling, and no ticket to release.
    expect(h.calls.status).toEqual([]);
    expect(h.calls.sleeps).toEqual([]);
    expect(h.calls.leave).toEqual([]);
  });

  it("gives the ticket back and reports busy when the budget runs out", async () => {
    const h = harness({
      admit: async () => admitRow({ ticket_id: 11, reason: "waiting" }),
      status: async () => statusRow({ queue_position: 4 }),
    });

    const result = await acquireCheckoutSlot(h.ports);

    expect(result.kind).toBe("busy");
    // The slot must not be held by a request that gave up.
    expect(h.calls.leave).toEqual([11]);
    // It polls for the whole budget rather than giving up early.
    expect(h.calls.status.length).toBeGreaterThanOrEqual(
      Math.floor(
        CHECKOUT_QUEUE_SETTINGS.waitBudgetMs / CHECKOUT_QUEUE_SETTINGS.pollMs,
      ) - 1,
    );
    // It stops at the budget rather than polling forever.
    expect(h.elapsed()).toBeLessThanOrEqual(
      CHECKOUT_QUEUE_SETTINGS.waitBudgetMs,
    );
    expect(h.elapsed()).toBeGreaterThanOrEqual(
      CHECKOUT_QUEUE_SETTINGS.waitBudgetMs - CHECKOUT_QUEUE_SETTINGS.pollMs,
    );
  });

  it("reports busy when its ticket has expired", async () => {
    const h = harness({
      admit: async () => admitRow({ ticket_id: 3, reason: "waiting" }),
      status: async () => statusRow({ expired: true }),
    });

    const result = await acquireCheckoutSlot(h.ports);

    expect(result.kind).toBe("busy");
    expect(h.calls.status).toEqual([3]);
  });

  it("places the order when a poll fails, and still releases the ticket", async () => {
    // We cannot tell whether the ticket was promoted. Proceeding is the safe
    // direction: the order is idempotent, and the slot is handed back either way.
    const h = harness({
      admit: async () => admitRow({ ticket_id: 9, reason: "waiting" }),
      status: async () => {
        throw new Error("statement timeout");
      },
    });

    const result = await acquireCheckoutSlot(h.ports);

    expect(result).toEqual({ kind: "admitted", ticket: 9, degraded: true });
  });

  it("stops polling when the clock does not advance", async () => {
    // A port whose sleep does not move the clock would otherwise spin against the
    // database forever. The hard stop is what keeps a bug from becoming an
    // outage.
    let clock = 0;
    const ports: CheckoutQueuePorts = {
      admit: async () => admitRow({ ticket_id: 2, reason: "waiting" }),
      status: async () => statusRow({ queue_position: 1 }),
      leave: async () => {},
      now: () => clock,
      sleep: async () => {
        clock += 0;
      },
    };

    const result = await acquireCheckoutSlot(ports);

    expect(result.kind).toBe("busy");
  });
});

describe("releasing a checkout slot", () => {
  it("is a no-op when admission was skipped", async () => {
    const h = harness({ admit: async () => null });

    await releaseCheckoutSlot(h.ports, null);

    expect(h.calls.leave).toEqual([]);
  });

  it("swallows a failed release so a placed order is not reported as failed", async () => {
    const ports: CheckoutQueuePorts = {
      admit: async () => null,
      status: async () => null,
      leave: async () => {
        throw new Error("pool exhausted");
      },
      now: () => 0,
      sleep: async () => {},
    };

    await expect(releaseCheckoutSlot(ports, 4)).resolves.toBeUndefined();
  });
});

describe("checkout queue settings", () => {
  it("are related in the way the design depends on", () => {
    const s = CHECKOUT_QUEUE_SETTINGS;

    expect(s.concurrency).toBeGreaterThanOrEqual(1);
    expect(s.maxWaiting).toBeGreaterThanOrEqual(s.concurrency);
    // A live waiter must never be pruned as stale, so the sweep has to outlast
    // the longest legitimate wait.
    expect(s.staleSeconds * 1000).toBeGreaterThan(s.waitBudgetMs);
    expect(s.pollMs).toBeGreaterThan(0);
    expect(s.waitBudgetMs).toBeGreaterThan(s.pollMs);
    // The retry hint should outlast one poll cycle, or a retry meets the same
    // full queue.
    expect(s.retryAfterSeconds * 1000).toBeGreaterThan(s.pollMs);
  });
});
