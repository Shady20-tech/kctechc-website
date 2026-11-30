import Link from "next/link";
import { AddToCartButton } from "./AddToCartButton";
import { ProductImageFrame } from "./ProductImageFrame";
import { FavoriteButton } from "@/components/favorites/FavoriteButton";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { storePathFor } from "@/lib/config/navigation";
import type { Locale } from "@/lib/i18n/locales";
import type { Translator } from "@/lib/i18n/translator";
import { primaryImage } from "@/lib/store/types";
import {
  availabilityLabelKey,
  formatPrice,
  isPurchasable,
  type LocalizedProduct,
  type ProductAvailability,
} from "@/lib/store/types";

/**
 * Product card, used by the store and category indexes.
 *
 * The whole card is one link, and the image is decorative within it: the product
 * name is the accessible link text, so a screen reader announces the product
 * rather than "image, image". The image keeps its own `alt` because it is
 * meaningful content in the card's visual design.
 *
 * The add-to-cart control is the card's one interactive sibling, placed after the
 * link for the same reason the save button is: nesting a button in an anchor is
 * invalid markup and the click would navigate instead of adding. It renders only
 * for a product that can actually be bought, and only for a visitor with an
 * account.
 */

/** Availability badge tone. Colour reinforces the label, never replaces it. */
const AVAILABILITY_TONE: Record<ProductAvailability, BadgeTone> = {
  in_stock: "success",
  out_of_stock: "danger",
  preorder: "warning",
  backorder: "warning",
  discontinued: "neutral",
};

export function AvailabilityBadge({
  availability,
  t,
}: {
  availability: ProductAvailability;
  t: Translator["t"];
}) {
  return (
    <Badge tone={AVAILABILITY_TONE[availability]}>
      {t(availabilityLabelKey(availability))}
    </Badge>
  );
}

export function ProductCard({
  product,
  locale,
  t,
  isFavorite,
}: {
  product: LocalizedProduct;
  locale: Locale;
  t: Translator["t"];
  isFavorite?: boolean;
}) {
  const image = primaryImage(product.images);
  // The department store, not the Digital Marketing one: a product's detail route
  // is `/{locale}/{department}/store/{category}/{slug}`, so a hardcoded store
  // path sent an Electrical Services product to a Digital Marketing URL that
  // 404s. The department travels with the record for exactly this reason.
  const href = `/${locale}${storePathFor(product.departmentSlug)}/${product.categorySlug}/${product.slug}`;

  return (
    <article className="group relative flex h-full flex-col overflow-hidden card-lift rounded-card border border-border bg-surface shadow-card transition-soft hover:border-border-strong">
      <div className="absolute right-2.5 top-2.5 z-10">
        <FavoriteButton
          locale={locale}
          entityType="product"
          entityId={product.id}
          defaultSaved={isFavorite ?? false}
          returnPath={href}
          title={product.title}
        />
      </div>
      <Link
        href={href}
        className="flex flex-1 flex-col focus-visible:outline-none"
      >
        <div className="overflow-hidden border-b border-border bg-surface-sunken">
          <ProductImageFrame
            image={image}
            sku={product.sku}
            locale={locale}
            sizes="(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 100vw"
            className="aspect-square w-full object-cover transition-soft group-hover:scale-[1.02]"
          />
        </div>

        <div className="flex flex-1 flex-col p-6">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-base font-semibold text-ink-900 transition-soft group-hover:text-dept-accent">
              {product.title}
            </h3>
            <AvailabilityBadge availability={product.availability} t={t} />
          </div>

          <p className="mt-2 line-clamp-2 text-sm text-body">
            {product.shortDescription}
          </p>

          <p className="mt-4 font-display text-lg font-bold text-ink-900">
            {formatPrice(product.priceMinor, product.currency, locale)}
          </p>

          {/* A product whose details fell back to English says so on the card, so
              the notice is visible before the visitor opens the page. */}
          {product.hasFallback ? (
            <p className="mt-2 text-xs text-muted">
              {t("store.translationNotice")}
            </p>
          ) : null}
        </div>
      </Link>

      {/* Add to cart, on the card rather than only on the product page.
          Outside the `<Link>` because a button inside a link is invalid and the
          click would navigate. The control renders nothing at all for a visitor
          without an account (`signedOutFallback="none"`): a card has no room for
          the sign-in explanation, and the store must not offer a purchase control
          to someone who cannot complete one. The wrapper is the control's own
          element, so an absent button leaves no padding behind. */}
      {isPurchasable(product.availability) && product.stock > 0 ? (
        <AddToCartButton
          productId={product.id}
          productSlug={product.slug}
          locale={locale}
          size="sm"
          fullWidth
          signedOutFallback="none"
          className="px-6 pb-6"
        />
      ) : null}
    </article>
  );
}

/**
 * Product grid.
 *
 * A plain list: the cards are peers with no inherent order, so a `<ul>` of
 * `<li>` is the honest structure and it gives assistive technology the item
 * count for free.
 */
export function ProductGrid({
  products,
  locale,
  t,
  favoriteProductIds,
}: {
  products: readonly LocalizedProduct[];
  locale: Locale;
  t: Translator["t"];
  favoriteProductIds?: ReadonlySet<string>;
}) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((product) => (
        <li key={product.id} className="h-full">
          <ProductCard
            product={product}
            locale={locale}
            t={t}
            isFavorite={favoriteProductIds?.has(product.id)}
          />
        </li>
      ))}
    </ul>
  );
}
