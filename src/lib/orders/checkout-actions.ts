"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { storePathFor } from "@/lib/config/redirects";
import { currentAccount } from "@/lib/auth/guards";
import { checkRateLimit, submissionKeyFrom } from "@/lib/security/rate-limit";
import { recordAudit } from "@/lib/security/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getCartByToken,
  readCartToken,
  clearCartToken,
} from "@/lib/store/cart";
import {
  checkoutSchema,
  toCheckoutFieldErrors,
  type CheckoutState,
} from "@/lib/validation/checkout";
import { formatPrice } from "@/lib/store/types";
import {
  sendOrderConfirmation,
  sendOrderNotificationToAdmin,
} from "@/lib/email/send";
import { createTranslator } from "@/lib/i18n/translator";
import type { Locale } from "@/lib/i18n/locales";
import { rememberOrderToken } from "./tokens";
import { buildPlaceOrderArgs } from "./place-order-args";
import {
  CHECKOUT_QUEUE_SETTINGS,
  acquireCheckoutSlot,
  releaseCheckoutSlot,
  type CheckoutQueueAdmitRow,
  type CheckoutQueuePorts,
  type CheckoutQueueStatusRow,
} from "./checkout-queue";

/**
 * Checkout Server Action.
 *
 * The site takes no payment. An order is placed, stored, and then emailed to the
 * business, who contact the customer to confirm it and finalise payment. The
 * order of operations is deliberate:
 *
 *   1. **Validate** the form. No money or stock value is in the payload.
 *   2. **Rate limit**, so checkout cannot be used to hammer the database or the
 *      mail provider.
 *   3. **Wait for a checkout slot.** The store may be hit by more simultaneous
 *      checkouts than the connection pool can run, so a small, database-counted
 *      number of orders proceed at a time and the rest wait here rather than in
 *      the database. See `./checkout-queue`.
 *   4. **Place the order** through the `place_order` database function, which
 *      re-reads every price from the catalogue, takes stock conditionally (so two
 *      concurrent checkouts cannot oversell), computes the totals, and converts
 *      the cart — all in one transaction. The chosen method is recorded as the
 *      customer's *intent*, not as a charge. The slot is released as soon as the
 *      order exists, before the emails, so a slow mail provider never holds it.
 *   5. **Notify**: confirm receipt to the customer, and send the order to the
 *      business so a human can act on it.
 *
 * A mail failure does not undo the order: the order is stored, and the customer's
 * confirmation page still shows it. The failure is logged so an operator knows to
 * watch the inbox.
 */

const RATE_LIMIT = { limit: 10, windowSeconds: 600 } as const;

/**
 * Delivery fee.
 *
 * The brief supplies no delivery price list, so this is a flat zero rather than
 * invented per-zone pricing. It is server-side logic, not a client value, so a
 * caller cannot choose a cheaper zone. When the business provides a real
 * schedule this constant is the single place to change.
 */
const DELIVERY_FEE_MINOR = 0;

/** The service-role client, narrowed from what `createAdminClient` returns. */
type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

/**
 * The queue's database calls.
 *
 * Every read reports failure as `null` instead of throwing, so the queue helper can
 * fail open and the action can report it once. That is not defensive padding: a
 * Vercel deploy ships this code without applying `supabase/migrations/`, so there
 * is a real window in which the queue functions do not exist yet, and checkout
 * must keep working through it. The same rule covers a pool too busy to answer the
 * admission call — the order should be attempted, not refused.
 */
function checkoutQueuePorts(
  admin: AdminClient,
  cartId: string,
  customerId: string,
): CheckoutQueuePorts {
  const settings = CHECKOUT_QUEUE_SETTINGS;

  return {
    async admit() {
      const { data, error } = await admin.rpc("checkout_queue_admit", {
        p_cart_id: cartId,
        p_customer_id: customerId,
        p_concurrency: settings.concurrency,
        p_max_waiting: settings.maxWaiting,
        p_stale_seconds: settings.staleSeconds,
      });

      if (error) return null;

      return (data as CheckoutQueueAdmitRow[] | null)?.[0] ?? null;
    },

    async status(ticket) {
      const { data, error } = await admin.rpc("checkout_queue_status", {
        p_ticket: ticket,
        p_concurrency: settings.concurrency,
        p_stale_seconds: settings.staleSeconds,
      });

      if (error) return null;

      return (data as CheckoutQueueStatusRow[] | null)?.[0] ?? null;
    },

    async leave(ticket) {
      const { error } = await admin.rpc("checkout_queue_leave", {
        p_ticket: ticket,
        p_concurrency: settings.concurrency,
      });

      if (error) {
        // The ticket expires on its own; the checkout itself is unaffected.
        console.warn(
          `[checkout] could not release checkout slot ${ticket}: ${error.message}`,
        );
      }
    },

    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

export async function submitCheckout(
  _previous: CheckoutState,
  formData: FormData,
): Promise<CheckoutState> {
  // An order belongs to an account. The checkout page already redirects an
  // anonymous visitor, but the action is a public endpoint and is checked here
  // too — a posted request never passes through the page that rendered the form.
  const account = await currentAccount();
  if (!account) return { status: "unauthenticated" };

  const parsed = checkoutSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    phone: formData.get("phone") ?? "",
    locale: formData.get("locale") ?? "en",
    fulfillment: formData.get("fulfillment") ?? "delivery",
    paymentMethod: formData.get("paymentMethod"),
    deliveryAddressLine1: formData.get("deliveryAddressLine1") ?? undefined,
    deliveryAddressLine2: formData.get("deliveryAddressLine2") ?? undefined,
    deliveryCity: formData.get("deliveryCity") ?? undefined,
    deliveryRegion: formData.get("deliveryRegion") ?? undefined,
    deliveryNotes: formData.get("deliveryNotes") ?? undefined,
    idempotencyKey: formData.get("idempotencyKey"),
    consent: formData.get("consent") === "on",
  });

  if (!parsed.success) {
    return {
      status: "invalid",
      errors: toCheckoutFieldErrors(parsed.error.issues),
    };
  }

  const input = parsed.data;
  const requestHeaders = await headers();

  // The cart comes from the token cookie, never from the request body. That is
  // what makes the line items and their prices trustworthy. It is read before
  // the rate limit because the token is also what keeps one visitor's retries
  // from spending another visitor's budget when the proxy sends no client IP.
  const token = await readCartToken();

  const rate = checkRateLimit(
    submissionKeyFrom(requestHeaders, "checkout", token),
    RATE_LIMIT,
  );
  if (!rate.allowed) return { status: "rate_limited" };

  const admin = createAdminClient();
  if (!admin) return { status: "unconfigured" };

  if (!token) return { status: "empty_cart" };

  const cart = await getCartByToken(token);
  if (!cart || cart.lines.length === 0) return { status: "empty_cart" };

  const customerId = account.id;

  const deliveryMinor = input.fulfillment === "pickup" ? 0 : DELIVERY_FEE_MINOR;

  // Admission control. A burst of simultaneous checkouts would otherwise open one
  // database transaction each, and the connection pool is far smaller than a
  // burst; see `./checkout-queue` for why the waiting happens here.
  const queuePorts = checkoutQueuePorts(admin, cart.id, customerId);
  const admission = await acquireCheckoutSlot(queuePorts);

  if (admission.kind === "busy") {
    // Nothing was placed, the cart cookie is untouched and the form's
    // idempotency key is unchanged, so sending the order again cannot create a
    // second order.
    return { status: "busy", retryAfterSeconds: admission.retryAfterSeconds };
  }

  if (admission.degraded) {
    // The queue could not be read — a deployment that has not applied migration
    // 90, or a pool too busy to answer. The order proceeds, unbounded, which is
    // the pre-queue behaviour rather than a refused sale.
    console.warn(
      "[checkout] admission queue unavailable; placing the order without it",
    );
  }

  // Every optional argument is sent as an explicit `null` rather than `undefined`
  // by this builder: supabase-js drops `undefined` keys from the request body,
  // and PostgREST resolves an RPC by the exact set of named arguments it
  // receives, so an omitted key makes it look for a different overload.
  //
  // The cast is needed because the generated types describe a function argument
  // as its base type (`string`), not as nullable. PostgreSQL function arguments
  // accept null regardless, and `place_order` is written to receive it.
  let placed: { data: unknown; error: { message: string } | null } | null = null;
  try {
    placed = (await admin.rpc(
      "place_order",
      buildPlaceOrderArgs({
        input,
        cartId: cart.id,
        customerId,
        deliveryMinor,
      }) as never,
    )) as unknown as { data: unknown; error: { message: string } | null };
  } finally {
    // The slot is given back the moment the order exists — not after the two
    // emails below, which take far longer than the order and must not hold the
    // queue. `finally` also covers a thrown network error.
    await releaseCheckoutSlot(queuePorts, admission.ticket);
  }

  if (!placed) return { status: "error" };
  const { data: orderData, error: orderError } = placed;

  if (orderError || !orderData) {
    // The database raises specific messages for the two conditions a customer can
    // act on, so they are surfaced rather than collapsed into a generic error.
    const message = orderError?.message ?? "";
    if (message.includes("Insufficient stock")) {
      const slug = message.split("Insufficient stock for ")[1] ?? "";
      return { status: "out_of_stock", item: slug.trim() };
    }
    if (
      message.includes("no longer purchasable") ||
      message.includes("Cart is empty") ||
      message.includes("not available for checkout")
    ) {
      return { status: "empty_cart" };
    }
    return { status: "error" };
  }

  // `place_order` returns the order row as JSON.
  const order = orderData as unknown as {
    id: string;
    reference: string;
    total_minor: number;
    currency: string;
    access_token: string;
  };

  // The cart is spent. Clearing the cookie stops the customer's next visit
  // showing a basket that is already an order.
  await clearCartToken();
  // Remember the order token so a guest can return to their order history
  // without an account.
  await rememberOrderToken(order.reference, order.access_token);

  await recordAudit({
    actorId: customerId,
    action: "payment_state_changed",
    entityType: "order",
    entityId: order.reference,
    metadata: {
      outcome: "order_placed",
      method: input.paymentMethod,
      fulfillment: input.fulfillment,
      locale: input.locale,
    },
  });

  const totalFormatted = formatPrice(order.total_minor, order.currency, input.locale);
  const t = createTranslator(input.locale).t;

  // Confirm receipt to the customer. The email says the order is awaiting
  // confirmation, not that it is paid — nothing is charged on this site.
  const confirmation = await sendOrderConfirmation({
    reference: order.reference,
    email: input.email,
    fullName: input.fullName,
    totalFormatted,
    locale: input.locale,
  });
  if (!confirmation.ok) {
    console.error(
      `[email] order ${order.reference} confirmation not sent: ${confirmation.error}`,
    );
  }

  // The signal that an order needs a human. The customer's delivery details come
  // from the validated input; the line items and total come from the cart and the
  // order the database just computed — never from the request.
  const addressLines =
    input.fulfillment === "delivery"
      ? [
          input.deliveryAddressLine1,
          input.deliveryAddressLine2,
          input.deliveryCity,
          input.deliveryRegion,
        ].filter((line): line is string => Boolean(line && line.trim()))
      : [];

  const adminNotice = await sendOrderNotificationToAdmin({
    reference: order.reference,
    fullName: input.fullName,
    email: input.email,
    phone: input.phone ?? null,
    paymentMethodLabel: t(`paymentMethod.${input.paymentMethod}`),
    fulfillmentLabel: t(
      input.fulfillment === "pickup"
        ? "checkout.fulfillmentPickup"
        : "checkout.fulfillmentDelivery",
    ),
    addressLines,
    deliveryNote: input.deliveryNotes ?? null,
    items: cart.lines.map((line) => ({
      title: line.title,
      quantity: line.quantity,
      lineTotalFormatted: formatPrice(
        line.unitPriceMinor * line.quantity,
        order.currency,
        input.locale,
      ),
    })),
    totalFormatted,
    currency: order.currency,
    locale: input.locale as Locale,
    siteLocale: input.locale as Locale,
    placedAtFormatted: new Intl.DateTimeFormat(
      input.locale === "fr" ? "fr-CM" : "en-GB",
      { dateStyle: "long", timeStyle: "short" },
    ).format(new Date()),
  });
  if (!adminNotice.ok) {
    console.error(
      `[email] order ${order.reference} admin notification not sent: ${adminNotice.error}`,
    );
  }

  // The order belongs to the storefront of the department it was placed in, so
  // both the revalidated paths and the confirmation URL name that department.
  // A solar package ordered from Electrical Services must land on the Electrical
  // Services order page, not on the Digital Marketing one.
  const storePath = storePathFor(
    cart.lines[0]?.departmentSlug ?? "digital-marketing",
  );
  revalidatePath(`/${input.locale}${storePath}/cart`);
  revalidatePath(`/${input.locale}${storePath}/orders`);

  // Hand the browser to the confirmation page from the server.
  //
  // Placing the order clears the cart cookie, which makes the checkout route
  // re-render into its empty-cart branch before a client-side effect on the form
  // could navigate. The form is unmounted by that re-render, so `redirect` here —
  // which Next.js turns into the action's response — is the reliable hop.
  const orderPath = `/${input.locale}${storePath}/orders/${encodeURIComponent(order.reference)}`;
  redirect(orderPath);
}
