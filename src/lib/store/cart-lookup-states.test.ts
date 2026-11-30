import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * "Your cart is empty" must mean the cart is empty.
 *
 * A shopper whose database request failed used to be told their cart was empty,
 * which reads as "your items are gone". The lookup now reports `empty` and
 * `unavailable` separately, and both pages render the unavailable notice instead
 * of the empty state. This is the same rule the site applies to every external
 * service: report the absence, never simulate success.
 */

const ROOT = process.cwd();
const read = (relative: string) => readFileSync(join(ROOT, relative), "utf8");

const CART_LIB = "src/lib/store/cart.ts";
const CART_PAGE =
  "src/app/(site)/[locale]/[department]/store/cart/page.tsx";
const CHECKOUT_PAGE =
  "src/app/(site)/[locale]/[department]/store/checkout/page.tsx";

describe("cart lookup states", () => {
  it("treats a missing client or a query error as unavailable, not empty", () => {
    const source = read(CART_LIB);
    expect(source).toContain('{ status: "unavailable" }');
    // The absent-cart case is the only one that may answer "empty", and it is
    // reached only when the query succeeded and returned no row.
    expect(source).toMatch(/if \(cartError\) return \{ status: "unavailable" \};/);
    expect(source).toMatch(/if \(itemsError\) return \{ status: "unavailable" \};/);
    expect(source).toMatch(/if \(!cart\) return \{ status: "empty" \};/);
    expect(source).toMatch(/if \(!supabase\) return \{ status: "unavailable" \};/);
  });

  it("renders the unavailable notice on both pages", () => {
    for (const path of [CART_PAGE, CHECKOUT_PAGE]) {
      const source = read(path);
      expect(source).toContain("getCurrentCartResult()");
      expect(source).toContain('lookup.status === "unavailable"');
      expect(source).toContain('t("store.cart.unavailableHeading")');
    }
  });
});

describe("the unavailable message is translated", () => {
  const messages = (locale: string) =>
    JSON.parse(read(`src/lib/i18n/messages/${locale}.json`)) as {
      store: { cart: Record<string, string> };
    };

  it("exists in both locales and never says the cart is empty", () => {
    for (const locale of ["en", "fr"]) {
      const heading = messages(locale).store.cart.unavailableHeading;
      expect(heading).toBeTruthy();
      expect(heading).not.toMatch(/empty|vide/i);
    }
  });
});
