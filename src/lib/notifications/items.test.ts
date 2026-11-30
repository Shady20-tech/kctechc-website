import { describe, expect, it } from "vitest";

import {
  STAFF_QUEUE_HREFS,
  customerNotificationItems,
  staffNotificationItems,
} from "@/lib/notifications/items";
import {
  NOTIFICATION_KINDS,
  summariseNotifications,
  type NotificationItem,
} from "@/lib/notifications/types";

/**
 * Notification items.
 *
 * The rules that matter are the ones a reader would notice if they broke: an
 * empty queue must not render a row, the badge counts records rather than items,
 * the things needing action sort first, and every staff item links to the console
 * queue it describes rather than to the console root.
 */

describe("staffNotificationItems", () => {
  it("builds one item per non-empty queue, linking to that queue", () => {
    const items = staffNotificationItems({
      ordersPending: 3,
      inquiriesNew: 2,
      submissionsPending: 0,
      kycPending: 1,
      reviewsPending: 4,
    });

    expect(items.map((item) => item.kind)).toEqual([
      "orders_pending",
      "inquiries_new",
      "kyc_pending",
      "reviews_pending",
    ]);
    expect(items[0]?.href).toBe(STAFF_QUEUE_HREFS.orders);
    expect(items[1]?.href).toBe(STAFF_QUEUE_HREFS.inquiries);
    expect(items[2]?.href).toBe(STAFF_QUEUE_HREFS.kyc);
    expect(items[3]?.href).toBe(STAFF_QUEUE_HREFS.reviews);
  });

  it("renders nothing for an empty queue", () => {
    expect(staffNotificationItems({})).toEqual([]);
    expect(
      staffNotificationItems({ ordersPending: 0, inquiriesNew: 0 }),
    ).toEqual([]);
  });

  it("marks money and identity work as a warning", () => {
    const items = staffNotificationItems({
      ordersPending: 1,
      inquiriesNew: 1,
      submissionsPending: 1,
      kycPending: 1,
      reviewsPending: 1,
    });
    const toneOf = (kind: string) => items.find((i) => i.kind === kind)?.tone;
    expect(toneOf("orders_pending")).toBe("warning");
    expect(toneOf("inquiries_new")).toBe("warning");
    expect(toneOf("submissions_pending")).toBe("info");
  });
});

describe("customerNotificationItems", () => {
  it("names the order a customer still has to pay for", () => {
    const items = customerNotificationItems(
      { awaitingPayment: ["KC-ORD-20260101-ABC123"] },
      "fr",
    );

    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe("order_awaiting_payment");
    expect(items[0]?.detail).toBe("KC-ORD-20260101-ABC123");
    // Links stay inside the localized account area, not the console.
    expect(items[0]?.href).toBe("/fr/account");
  });

  it("reports a rejected KYC application with a link to the application", () => {
    const items = customerNotificationItems({ kycNeedsAttention: true }, "en");
    expect(items[0]?.kind).toBe("kyc_update");
    expect(items[0]?.href).toBe("/en/account/kyc");
  });

  it("carries the order status label rather than a raw enum", () => {
    const items = customerNotificationItems(
      {
        latestUpdate: { reference: "KC-ORD-1", statusLabel: "En traitement" },
      },
      "fr",
    );
    expect(items[0]?.detail).toBe("KC-ORD-1 · En traitement");
  });

  it("is empty for a customer with nothing outstanding", () => {
    expect(customerNotificationItems({}, "en")).toEqual([]);
  });
});

describe("summariseNotifications", () => {
  const item = (
    kind: NotificationItem["kind"],
    count: number,
    tone: NotificationItem["tone"],
  ): NotificationItem => ({ id: kind, kind, count, href: "/x", tone });

  it("counts records, not items, for the badge", () => {
    const summary = summariseNotifications([
      item("orders_pending", 3, "warning"),
      item("reviews_pending", 2, "info"),
    ]);
    expect(summary.items).toHaveLength(2);
    expect(summary.total).toBe(5);
  });

  it("puts warnings first, then follows the declared kind order", () => {
    const summary = summariseNotifications([
      item("reviews_pending", 1, "info"),
      item("order_update", 1, "success"),
      item("orders_pending", 1, "warning"),
    ]);
    expect(summary.items.map((i) => i.kind)).toEqual([
      "orders_pending",
      "reviews_pending",
      "order_update",
    ]);
  });

  it("drops a zero-count item rather than showing an empty queue", () => {
    expect(
      summariseNotifications([item("orders_pending", 0, "warning")]),
    ).toEqual({ items: [], total: 0 });
  });

  it("only ever reports kinds the dictionaries define", () => {
    // A kind with no `notifications.kinds.<kind>` message renders its raw key as
    // visible text, so the list here is the contract with en.json / fr.json.
    expect([...NOTIFICATION_KINDS].sort()).toEqual([
      "inquiries_new",
      "kyc_pending",
      "kyc_update",
      "order_awaiting_payment",
      "order_update",
      "orders_pending",
      "reviews_pending",
      "submissions_pending",
    ]);
  });
});
