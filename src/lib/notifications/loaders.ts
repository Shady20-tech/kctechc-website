import "server-only";

import type { Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import {
  canAccessDepartment,
  getRoleDepartment,
  isDepartmentEditorRole,
  isKycReviewerRole,
  isRealEstateAdminRole,
  isSuperAdminRole,
  type AppRole,
} from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { customerNotificationItems, staffNotificationItems } from "./items";
import {
  EMPTY_NOTIFICATIONS,
  summariseNotifications,
  type NotificationSummary,
} from "./types";

/** How many individual unpaid orders a customer is told about. */
const CUSTOMER_ORDER_ITEMS = 3;

/**
 * The notifications for one signed-in account.
 *
 * Reads run through the service-role client *after* the caller's identity has
 * been established by the page that renders the bell, exactly as the console's
 * other read loaders do: the row sets are queue counts (staff) or the caller's own
 * records scoped by `user_id` / `customer_id` (customer), so the scope is the
 * query, not the caller's input.
 *
 * Every failure — no server key, a PostgREST error, a table the deployment has not
 * migrated — degrades to "no notifications". A bell is an aid; it must never be
 * the reason a dashboard fails to render.
 */
export async function loadNotifications({
  userId,
  role,
  locale,
}: {
  userId: string;
  role: AppRole;
  locale: Locale;
}): Promise<NotificationSummary> {
  const admin = createAdminClient();
  if (!admin) return EMPTY_NOTIFICATIONS;

  try {
    // A department *editor* works a queue; a real-estate agent reaches the
    // console but works only their own listings, so they get the customer view of
    // their own account rather than the company's order and enquiry queues.
    if (isDepartmentEditorRole(role)) {
      return summariseNotifications(await loadStaffItems(role));
    }
    return summariseNotifications(await loadCustomerItems(userId, locale));
  } catch {
    return EMPTY_NOTIFICATIONS;
  }
}

type CountResult = { count: number | null; error: unknown };

/** A failed count is 0, not an exception: one queue must not hide the others. */
async function countOf(query: PromiseLike<CountResult>): Promise<number> {
  const { count, error } = await query;
  return error ? 0 : (count ?? 0);
}

async function loadStaffItems(role: AppRole) {
  const admin = createAdminClient();
  if (!admin) return [];

  // An enquiry belongs to a department, so a department's staff are told about
  // their own queue rather than the company's. `super_admin` and
  // `department_staff` work across departments and see everything.
  const departmentSlug = getRoleDepartment(role);
  const crossDepartment = role === "super_admin" || role === "department_staff";
  let departmentId: string | null = null;
  if (departmentSlug && !crossDepartment) {
    const { data } = await admin
      .from("departments")
      .select("id")
      .eq("slug", departmentSlug)
      .maybeSingle();
    departmentId = data?.id ?? null;
  }

  const inquiriesQuery = admin
    .from("inquiries")
    .select("id", { count: "exact", head: true })
    .in("status", ["new", "assigned"]);

  // The store queues belong to the departments that sell; the moderation queue
  // belongs to marketing, which owns review content.
  const worksStore =
    canAccessDepartment(role, "digital-marketing") ||
    canAccessDepartment(role, "electrical-services");
  const worksMarketing =
    canAccessDepartment(role, "digital-marketing") ||
    role === "department_staff" ||
    isSuperAdminRole(role);

  const [
    ordersPending,
    inquiriesNew,
    submissionsPending,
    kycPending,
    reviewsPending,
  ] = await Promise.all([
    worksStore
      ? countOf(
          admin
            .from("orders")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending_payment"),
        )
      : Promise.resolve(0),
    countOf(
      departmentId
        ? inquiriesQuery.eq("department_id", departmentId)
        : inquiriesQuery,
    ),
    isRealEstateAdminRole(role)
      ? countOf(
          admin
            .from("listing_submissions")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending_review"),
        )
      : Promise.resolve(0),
    isKycReviewerRole(role)
      ? countOf(
          admin
            .from("real_estate_kyc_applications")
            .select("id", { count: "exact", head: true })
            .in("status", ["submitted", "under_review"]),
        )
      : Promise.resolve(0),
    worksMarketing
      ? countOf(
          admin
            .from("reviews")
            .select("id", { count: "exact", head: true })
            .eq("status", "pending_review"),
        )
      : Promise.resolve(0),
  ]);

  return staffNotificationItems({
    ordersPending,
    inquiriesNew,
    submissionsPending,
    kycPending,
    reviewsPending,
  });
}

async function loadCustomerItems(userId: string, locale: Locale) {
  const admin = createAdminClient();
  if (!admin) return [];

  const t = createTranslator(locale).t;

  const [awaiting, latest, kyc] = await Promise.all([
    admin
      .from("orders")
      .select("reference")
      .eq("customer_id", userId)
      .eq("status", "pending_payment")
      .order("placed_at", { ascending: false })
      .limit(CUSTOMER_ORDER_ITEMS),
    admin
      .from("orders")
      .select("reference, status")
      .eq("customer_id", userId)
      .in("status", ["paid", "processing", "fulfilled"])
      .order("placed_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("real_estate_kyc_applications")
      .select("status")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  const latestOrder = latest.error ? null : latest.data;

  return customerNotificationItems(
    {
      awaitingPayment: (awaiting.data ?? []).map((row) => row.reference),
      latestUpdate: latestOrder
        ? {
            reference: latestOrder.reference,
            statusLabel: t(`orderStatus.${latestOrder.status}`),
          }
        : null,
      kycNeedsAttention: !kyc.error && kyc.data?.status === "rejected",
    },
    locale,
  );
}
