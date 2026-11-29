import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A cart and its order belong to the department store they were placed in.
 *
 * The defect this pins: every cart action revalidated `STORE_PATH` — the Digital
 * Marketing store — and checkout redirected to that store's order page, whatever
 * the product was. Adding a solar package therefore left the Electrical Services
 * cart stale and handed the customer a Digital Marketing confirmation URL.
 *
 * These are source assertions because the behaviour lives inside Server Actions
 * that need a live Supabase project and a browser cookie. They pin the property
 * that failed: the department is resolved from the data, not assumed.
 */
const CART_ACTIONS = readFileSync(
  join(process.cwd(), "src/lib/store/cart-actions.ts"),
  "utf8",
);
const CHECKOUT_ACTIONS = readFileSync(
  join(process.cwd(), "src/lib/orders/checkout-actions.ts"),
  "utf8",
);
const ADD_TO_CART_BUTTON = readFileSync(
  join(process.cwd(), "src/components/store/AddToCartButton.tsx"),
  "utf8",
);
const PACKAGE_CART_CONTROLS = readFileSync(
  join(process.cwd(), "src/components/solar/PackageCartControls.tsx"),
  "utf8",
);

describe("cart actions resolve the department from the product", () => {
  it("reads the product's department through its category", () => {
    expect(CART_ACTIONS).toContain(
      "product_categories ( slug, departments ( slug ) )",
    );
  });

  it("revalidates the cart of the product's department", () => {
    expect(CART_ACTIONS).toContain("storePathFor(departmentSlug)");
    expect(CART_ACTIONS).not.toContain("STORE_PATH");
  });

  it("returns the department cart path so the header link can follow", () => {
    expect(CART_ACTIONS).toContain("href: cartPathFor(locale, departmentSlug)");
    expect(CART_ACTIONS).toContain("itemCount: number; href: string");
  });

  it("revalidates the cart a mutation actually changed", () => {
    // Update and remove read the department from the cart's own first line,
    // because neither action sees a product row.
    expect(CART_ACTIONS).toContain("cart.lines[0]?.departmentSlug");
    expect(CART_ACTIONS).toContain("storePathFor(cartDepartment(cart))");
  });
});

describe("add-to-cart tolerates a stale product id", () => {
  it("accepts a stable identifier as well as the id", () => {
    expect(CART_ACTIONS).toContain("sku?: string");
    expect(CART_ACTIONS).toContain("productSlug?: string");
  });

  it("tries the id, then the SKU, then the slug", () => {
    const id = CART_ACTIONS.indexOf('lookup("id", input.productId)');
    const sku = CART_ACTIONS.indexOf('lookup("sku", input.sku)');
    const slug = CART_ACTIONS.indexOf('lookup("slug", input.productSlug)');

    expect(id).toBeGreaterThan(-1);
    expect(sku).toBeGreaterThan(id);
    expect(slug).toBeGreaterThan(sku);
  });

  it("sends the fallback identifier from both cart controls", () => {
    expect(ADD_TO_CART_BUTTON).toContain("productSlug,");
    expect(PACKAGE_CART_CONTROLS).toContain("sku: packageSku");
  });

  it("publishes the returned href to the header badge", () => {
    expect(ADD_TO_CART_BUTTON).toContain("href: result.href");
    expect(PACKAGE_CART_CONTROLS).toContain("href: result.href");
    expect(PACKAGE_CART_CONTROLS).toContain("setCartHref(result.href)");
  });
});

describe("checkout returns the customer to their own department store", () => {
  it("derives the store path from the cart", () => {
    expect(CHECKOUT_ACTIONS).toContain("cart.lines[0]?.departmentSlug");
    expect(CHECKOUT_ACTIONS).toContain("storePathFor(");
  });

  it("redirects to that store's order page", () => {
    expect(CHECKOUT_ACTIONS).toContain(
      "const orderPath = `/${input.locale}${storePath}/orders/",
    );
    expect(CHECKOUT_ACTIONS).not.toContain("STORE_PATH");
  });

  it("revalidates that store's cart and order list", () => {
    expect(CHECKOUT_ACTIONS).toContain(
      "revalidatePath(`/${input.locale}${storePath}/cart`)",
    );
    expect(CHECKOUT_ACTIONS).toContain(
      "revalidatePath(`/${input.locale}${storePath}/orders`)",
    );
  });
});
