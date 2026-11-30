import type { Locale } from "@/lib/i18n/locales";
import type { NotificationItem } from "./types";

/**
 * Pure item builders.
 *
 * Kept free of any database import so the shape of each queue — which items
 * exist, what they link to and which tone they carry — is unit-testable without a
 * Supabase project. The loader only supplies counts.
 */

/** Console destinations for the staff queues. */
export const STAFF_QUEUE_HREFS = {
  orders: "/admin/orders?status=pending_payment",
  inquiries: "/admin/crm",
  submissions: "/admin/real-estate/submissions",
  kyc: "/admin/real-estate/kyc",
  reviews: "/admin/reviews",
} as const;

export type StaffQueueCounts = {
  ordersPending?: number;
  inquiriesNew?: number;
  submissionsPending?: number;
  kycPending?: number;
  reviewsPending?: number;
};

/**
 * The work waiting for a staff account.
 *
 * A zero count produces no item, so the panel lists only queues that actually
 * hold something — an empty "0 orders" row is noise on every page. Tones are
 * deliberate: money and identity decisions warn, queue work informs.
 */
export function staffNotificationItems(
  counts: StaffQueueCounts,
): NotificationItem[] {
  const items: NotificationItem[] = [];

  if (counts.ordersPending) {
    items.push({
      id: "orders_pending",
      kind: "orders_pending",
      count: counts.ordersPending,
      href: STAFF_QUEUE_HREFS.orders,
      tone: "warning",
    });
  }
  if (counts.inquiriesNew) {
    items.push({
      id: "inquiries_new",
      kind: "inquiries_new",
      count: counts.inquiriesNew,
      href: STAFF_QUEUE_HREFS.inquiries,
      tone: "warning",
    });
  }
  if (counts.submissionsPending) {
    items.push({
      id: "submissions_pending",
      kind: "submissions_pending",
      count: counts.submissionsPending,
      href: STAFF_QUEUE_HREFS.submissions,
      tone: "info",
    });
  }
  if (counts.kycPending) {
    items.push({
      id: "kyc_pending",
      kind: "kyc_pending",
      count: counts.kycPending,
      href: STAFF_QUEUE_HREFS.kyc,
      tone: "info",
    });
  }
  if (counts.reviewsPending) {
    items.push({
      id: "reviews_pending",
      kind: "reviews_pending",
      count: counts.reviewsPending,
      href: STAFF_QUEUE_HREFS.reviews,
      tone: "info",
    });
  }

  return items;
}

export type CustomerSignals = {
  /** References of the customer's orders still awaiting a payment decision. */
  awaitingPayment?: readonly string[];
  /** The most recent order that has moved past `pending_payment`. */
  latestUpdate?: { reference: string; statusLabel: string } | null;
  /** True when the customer's KYC application was rejected. */
  kycNeedsAttention?: boolean;
};

/**
 * The state of a customer's own account.
 *
 * These are per-record items rather than one aggregate, because a customer has a
 * handful of orders, not a queue: the reference is what tells them which one.
 * Every link stays inside the localized account area.
 */
export function customerNotificationItems(
  signals: CustomerSignals,
  locale: Locale,
): NotificationItem[] {
  const items: NotificationItem[] = [];
  const accountHref = `/${locale}/account`;

  for (const reference of signals.awaitingPayment ?? []) {
    items.push({
      id: `order_awaiting_payment:${reference}`,
      kind: "order_awaiting_payment",
      count: 1,
      href: accountHref,
      detail: reference,
      tone: "warning",
    });
  }

  if (signals.latestUpdate) {
    items.push({
      id: `order_update:${signals.latestUpdate.reference}`,
      kind: "order_update",
      count: 1,
      href: accountHref,
      detail: `${signals.latestUpdate.reference} · ${signals.latestUpdate.statusLabel}`,
      tone: "success",
    });
  }

  if (signals.kycNeedsAttention) {
    items.push({
      id: "kyc_update",
      kind: "kyc_update",
      count: 1,
      href: `/${locale}/account/kyc`,
      tone: "warning",
    });
  }

  return items;
}
