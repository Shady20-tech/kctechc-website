"use server";

import { revalidatePath } from "next/cache";
import { isLocale, type Locale } from "@/lib/i18n/locales";
import { storePathFor } from "@/lib/config/redirects";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  addItemToCart,
  ensureCart,
  getCartByToken,
  readCartToken,
  removeItemFromCart,
  setItemQuantity,
  writeCartToken,
} from "@/lib/store/cart";
import { cartPathFor } from "@/lib/store/product-path";
import { currentAccount } from "@/lib/auth/guards";

/**
 * Cart Server Actions.
 *
 * Every action re-reads the price and stock from the database rather than
 * trusting the request. A price posted from the browser is not evidence of
 * anything: a visitor could set it to one franc. The only values taken from the
 * client are identifiers and the quantity, and all are validated.
 *
 * Actions return a discriminated result instead of throwing, so the form can show
 * a message next to the button rather than triggering the error boundary.
 *
 * A cart belongs to an account, not to a browser. Every write here refuses an
 * anonymous caller with `unauthenticated`, and the cart and checkout pages
 * redirect a visitor who is not signed in. The gate is repeated in the action
 * rather than trusted from the page: a Server Action is a public endpoint, and a
 * posted request never passes through the page that rendered the button.
 */

export type CartActionResult =
  | { ok: true; itemCount: number; href: string }
  | { ok: false; error: string };

function clampQuantity(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return 1;
  return Math.max(1, Math.min(Math.trunc(parsed), 999));
}

/** Resolve the acting cart, creating one when the visitor has none yet. */
async function resolveCart(locale: Locale) {
  const cart = await ensureCart(locale);
  if (!cart) return null;
  // Persist the token when a new cart was created; the action context permits
  // the cookie write that a Server Component cannot perform.
  if (cart.token !== (await readCartToken())) {
    await writeCartToken(cart.token);
  }
  return cart;
}

/** The department a cart lives under, from its first line. */
function cartDepartment(cart: { lines: { departmentSlug: string }[] }): string {
  return cart.lines[0]?.departmentSlug ?? "digital-marketing";
}

/**
 * Find a purchasable product by id, then by SKU, then by slug.
 *
 * The id is a build-time value baked into the page that rendered the button, and
 * a reseed or a re-created product changes it while the product itself still
 * exists. The SKU and the slug are stable, so they are the fallback that keeps an
 * "Add to cart" button working instead of answering `unavailable` for a product
 * the visitor is looking at.
 */
const CART_PRODUCT_SELECT =
  "id, price_minor, currency, stock, publish_state, availability, product_categories ( slug, departments ( slug ) )";

type CartProduct = {
  id: string;
  price_minor: number;
  currency: string;
  stock: number;
  availability: string;
  product_categories: {
    slug: string;
    departments: { slug: string } | null;
  } | null;
};

async function findPurchasableProduct(
  supabase: NonNullable<ReturnType<typeof createAdminClient>>,
  input: { productId?: string; sku?: string; productSlug?: string },
): Promise<CartProduct | null> {
  const lookup = async (column: "id" | "sku" | "slug", value: string) => {
    const { data } = await supabase
      .from("products")
      .select(CART_PRODUCT_SELECT)
      .eq(column, value)
      .eq("publish_state", "published")
      .maybeSingle();
    return (data as CartProduct | null) ?? null;
  };

  if (input.productId) {
    const product = await lookup("id", input.productId);
    if (product) return product;
  }
  if (input.sku) {
    const product = await lookup("sku", input.sku);
    if (product) return product;
  }
  if (input.productSlug) {
    return lookup("slug", input.productSlug);
  }
  return null;
}

export async function addToCartAction(input: {
  productId?: string;
  sku?: string;
  productSlug?: string;
  quantity?: number;
  locale: string;
}): Promise<CartActionResult> {
  const locale: Locale = isLocale(input.locale) ? input.locale : "en";

  if (!(await currentAccount())) return { ok: false, error: "unauthenticated" };

  if (!input.productId && !input.sku && !input.productSlug) {
    return { ok: false, error: "invalid_product" };
  }

  const supabase = createAdminClient();
  if (!supabase) return { ok: false, error: "unconfigured" };

  // The price and currency come from the database, never from the request.
  const product = await findPurchasableProduct(supabase, input);
  if (!product) return { ok: false, error: "unavailable" };

  if (product.stock <= 0 || product.availability === "discontinued") {
    return { ok: false, error: "out_of_stock" };
  }

  const cart = await resolveCart(locale);
  if (!cart) return { ok: false, error: "unconfigured" };

  const quantity = clampQuantity(input.quantity ?? 1);
  const result = await addItemToCart({
    cartId: cart.id,
    productId: product.id,
    quantity,
    unitPriceMinor: product.price_minor,
    currency: product.currency,
  });

  if (!result.ok) return { ok: false, error: "write_failed" };

  const updated = await getCartByToken(cart.token);

  // A cart belongs to the storefront of the product it holds, so the
  // revalidation and the returned link both name that department. Revalidating
  // only the default store would leave an Electrical Services cart serving the
  // page it rendered before the item was added.
  const departmentSlug =
    product.product_categories?.departments?.slug ?? "digital-marketing";
  revalidatePath(`/${locale}${storePathFor(departmentSlug)}/cart`);

  return {
    ok: true,
    itemCount: updated?.itemCount ?? quantity,
    href: cartPathFor(locale, departmentSlug),
  };
}

export async function updateCartItemAction(input: {
  itemId: string;
  quantity: number;
  locale: string;
}): Promise<CartActionResult> {
  const locale: Locale = isLocale(input.locale) ? input.locale : "en";
  if (!(await currentAccount())) return { ok: false, error: "unauthenticated" };

  const token = await readCartToken();
  if (!token) return { ok: false, error: "no_cart" };

  const cart = await getCartByToken(token);
  if (!cart) return { ok: false, error: "no_cart" };

  const quantity = Math.max(
    0,
    Math.min(Math.trunc(Number(input.quantity) || 0), 999),
  );
  const result = await setItemQuantity({
    cartId: cart.id,
    itemId: input.itemId,
    quantity,
  });

  if (!result.ok) return { ok: false, error: "write_failed" };

  const updated = await getCartByToken(cart.token);
  revalidatePath(`/${locale}${storePathFor(cartDepartment(cart))}/cart`);
  return {
    ok: true,
    itemCount: updated?.itemCount ?? 0,
    href: cartPathFor(locale, cartDepartment(cart)),
  };
}

export async function removeCartItemAction(input: {
  itemId: string;
  locale: string;
}): Promise<CartActionResult> {
  const locale: Locale = isLocale(input.locale) ? input.locale : "en";
  if (!(await currentAccount())) return { ok: false, error: "unauthenticated" };

  const token = await readCartToken();
  if (!token) return { ok: false, error: "no_cart" };

  const cart = await getCartByToken(token);
  if (!cart) return { ok: false, error: "no_cart" };

  const result = await removeItemFromCart({
    cartId: cart.id,
    itemId: input.itemId,
  });

  if (!result.ok) return { ok: false, error: "write_failed" };

  const updated = await getCartByToken(cart.token);
  revalidatePath(`/${locale}${storePathFor(cartDepartment(cart))}/cart`);
  return {
    ok: true,
    itemCount: updated?.itemCount ?? 0,
    href: cartPathFor(locale, cartDepartment(cart)),
  };
}
