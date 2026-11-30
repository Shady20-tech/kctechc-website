/**
 * Notification model.
 *
 * A notification is *derived*, never stored: every item is a count of real work
 * waiting for the signed-in account, read from the table that holds that work
 * (orders, enquiries, listing submissions, KYC applications, reviews). Nothing is
 * written to a `notifications` table, so there is no read state to get out of
 * step with the queue it describes — an item disappears when the work is done.
 *
 * Items carry a `kind`, a count and a link rather than a rendered sentence, so
 * the same payload localizes on the client and the English-only console and the
 * localized customer dashboard can share one implementation.
 */

export const NOTIFICATION_KINDS = [
  "orders_pending",
  "inquiries_new",
  "submissions_pending",
  "kyc_pending",
  "reviews_pending",
  "order_awaiting_payment",
  "order_update",
  "kyc_update",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export type NotificationTone = "info" | "warning" | "success";

export type NotificationItem = {
  /** Stable key: the kind, plus the entity id for a single-record item. */
  id: string;
  kind: NotificationKind;
  /** How many records this item stands for. Always at least 1. */
  count: number;
  href: string;
  /** Optional identifier shown beside the label, e.g. an order reference. */
  detail?: string;
  tone: NotificationTone;
};

export type NotificationSummary = {
  items: NotificationItem[];
  /** The badge figure: the number of records, not the number of items. */
  total: number;
};

export const EMPTY_NOTIFICATIONS: NotificationSummary = { items: [], total: 0 };

const TONE_ORDER: Record<NotificationTone, number> = {
  warning: 0,
  info: 1,
  success: 2,
};

/**
 * Sort items so the ones needing action come first, and total the records.
 *
 * The badge counts records, not items: "3 orders awaiting confirmation" is one
 * item and a badge of 3, because that is the number of things to do.
 */
export function summariseNotifications(
  items: readonly NotificationItem[],
): NotificationSummary {
  const visible = items.filter((item) => item.count > 0);
  const sorted = [...visible].sort((a, b) => {
    const tone = TONE_ORDER[a.tone] - TONE_ORDER[b.tone];
    if (tone !== 0) return tone;
    return (
      NOTIFICATION_KINDS.indexOf(a.kind) - NOTIFICATION_KINDS.indexOf(b.kind)
    );
  });
  return {
    items: sorted,
    total: sorted.reduce((total, item) => total + item.count, 0),
  };
}
