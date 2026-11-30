import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * An account is required to buy or to contact the company.
 *
 * Two halves are asserted here, and both matter:
 *
 *  * **The action refuses.** A Server Action is a public endpoint: a posted
 *    request never passes through the page that rendered the button, so a gate
 *    that only exists in the page is not a gate. Each write below is called
 *    directly, with no session, and must answer `unauthenticated` without
 *    touching a database client.
 *  * **The page offers a way in.** Cart and checkout redirect to sign-in; the
 *    contact, quote and listing pages replace their form with a sign-in card.
 *    Those are read from the source because the pages need a live session to
 *    render, and a page that quietly stopped gating would otherwise pass.
 *
 * The listing page is the exception on purpose: it is prerendered, so it gates in
 * the browser through `AccountGate` rather than reading the session server-side.
 */

const currentAccount = vi.fn();
vi.mock("@/lib/auth/guards", () => ({
  currentAccount: () => currentAccount(),
  requireUser: vi.fn(),
}));

const createAdminClient = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => createAdminClient(),
}));

const readCartToken = vi.fn();
const getCartByToken = vi.fn();
vi.mock("@/lib/store/cart", () => ({
  readCartToken: () => readCartToken(),
  getCartByToken: (...args: unknown[]) => getCartByToken(...args),
  getCurrentCart: vi.fn(),
  clearCartToken: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));
vi.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  clientKeyFrom: () => "test",
  submissionKeyFrom: () => "test",
}));
vi.mock("@/lib/security/audit", () => ({
  recordAudit: async () => true,
}));
vi.mock("@/lib/security/bot-verification", () => ({
  verifySubmission: async () => ({ outcome: "skipped" }),
}));
vi.mock("@/lib/email/send", () => ({
  sendInquiryNotification: async () => ({ ok: false, error: "unconfigured" }),
  sendQuoteNotification: async () => ({ ok: false, error: "unconfigured" }),
}));

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  addToCartAction,
  removeCartItemAction,
  updateCartItemAction,
} from "@/lib/store/cart-actions";
import { submitCheckout } from "@/lib/orders/checkout-actions";
import { submitInquiry } from "@/lib/inquiries/actions";
import { submitQuoteRequest } from "@/lib/inquiries/quote-actions";
import { submitListingInquiry } from "@/lib/real-estate/inquiry-actions";

const ROOT = process.cwd();
const read = (relative: string) => readFileSync(join(ROOT, relative), "utf8");

function formData(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

beforeEach(() => {
  currentAccount.mockReset();
  currentAccount.mockResolvedValue(null);
  createAdminClient.mockReset();
  createAdminClient.mockReturnValue({});
  readCartToken.mockReset();
  readCartToken.mockResolvedValue("token");
  getCartByToken.mockReset();
  getCartByToken.mockResolvedValue(null);
});

describe("cart writes require an account", () => {
  it("refuses an anonymous add without reading the catalogue", async () => {
    const result = await addToCartAction({
      productId: "11111111-1111-4111-8111-111111111111",
      quantity: 1,
      locale: "en",
    });

    expect(result).toEqual({ ok: false, error: "unauthenticated" });
    // The guard runs before any database work, so an anonymous request cannot
    // even be used to probe product ids.
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("refuses an anonymous quantity change", async () => {
    const result = await updateCartItemAction({
      itemId: "11111111-1111-4111-8111-111111111111",
      quantity: 2,
      locale: "en",
    });

    expect(result).toEqual({ ok: false, error: "unauthenticated" });
    expect(getCartByToken).not.toHaveBeenCalled();
  });

  it("refuses an anonymous removal", async () => {
    const result = await removeCartItemAction({
      itemId: "11111111-1111-4111-8111-111111111111",
      locale: "en",
    });

    expect(result).toEqual({ ok: false, error: "unauthenticated" });
  });

  it("refuses an anonymous checkout", async () => {
    const result = await submitCheckout(
      { status: "idle" },
      formData({
        fullName: "A Customer",
        email: "customer@example.com",
        locale: "en",
        paymentMethod: "mobile_money_mtn",
        fulfillment: "pickup",
        idempotencyKey: "11111111-1111-4111-8111-111111111111",
        consent: "on",
      }),
    );

    expect(result).toEqual({ status: "unauthenticated" });
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("enquiries require an account", () => {
  it("refuses an anonymous contact message", async () => {
    const result = await submitInquiry(
      { status: "idle" },
      formData({
        fullName: "A Visitor",
        email: "visitor@example.com",
        department: "digital-marketing",
        subject: "A question",
        message: "Hello",
        consent: "on",
        locale: "en",
      }),
    );

    expect(result).toEqual({ status: "unauthenticated" });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("refuses an anonymous quote request", async () => {
    const result = await submitQuoteRequest(
      { status: "idle" },
      formData({
        fullName: "A Visitor",
        email: "visitor@example.com",
        location: "Limbe",
        region: "southwest",
        description: "Please quote",
        consent: "on",
        locale: "en",
      }),
    );

    expect(result).toEqual({ status: "unauthenticated" });
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it("refuses an anonymous property enquiry", async () => {
    const result = await submitListingInquiry(
      { status: "idle" },
      formData({
        listingId: "11111111-1111-4111-8111-111111111111",
        fullName: "A Visitor",
        email: "visitor@example.com",
        message: "Is this still available?",
        consent: "on",
        locale: "en",
      }),
    );

    expect(result).toEqual({ status: "unauthenticated" });
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe("the surfaces offer a way in", () => {
  it("sends a guest from the cart and the checkout to sign in", () => {
    for (const path of [
      "src/app/(site)/[locale]/[department]/store/cart/page.tsx",
      "src/app/(site)/[locale]/[department]/store/checkout/page.tsx",
    ]) {
      const source = read(path);
      // `requireCustomerOrRender`, not `requireUser`: a deployment with no auth
      // backend must render the page's own notice rather than bounce a shopper to
      // a sign-in form that can never succeed.
      expect(source).toContain("await requireCustomerOrRender(");
    }
  });

  it("replaces the contact, quote and listing forms for a guest", () => {
    const contact = read("src/app/(site)/[locale]/contact/page.tsx");
    expect(contact).toContain("currentAccount()");
    expect(contact).toContain("<AccountRequired");

    const quote = read("src/app/(site)/[locale]/[department]/quote/page.tsx");
    expect(quote).toContain("currentAccount()");
    expect(quote).toContain("<AccountRequired");

    // The listing page must not read cookies: it is prerendered from
    // `generateStaticParams`, and `cookies()` would make it dynamic at request
    // time, which Next refuses for a route with static params.
    const listing = read(
      "src/app/(site)/[locale]/real-estate/listings/[slug]/page.tsx",
    );
    expect(listing).toContain("<AccountGate");
    expect(listing).not.toContain("currentAccount()");
    expect(listing).not.toContain("getAuthState()");
  });

  it("offers a sign-in link in place of the cart control", () => {
    for (const path of [
      "src/components/store/AddToCartButton.tsx",
      "src/components/solar/PackageCartControls.tsx",
    ]) {
      const source = read(path);
      expect(source).toContain("useAccountSummary");
      expect(source).toContain("<SignInToBuy");
    }
  });
});
