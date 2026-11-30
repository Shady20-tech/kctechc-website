import { ProductGrid } from "@/components/store/ProductCard";
import { ButtonLink } from "@/components/ui/Button";
import type { Locale } from "@/lib/i18n/locales";
import type { Translator } from "@/lib/i18n/translator";
import type { LocalizedProduct } from "@/lib/store/types";

/**
 * The other products in the same category, under a product page.
 *
 * Rendered as the same cards the category listing uses rather than as a list of
 * titles: a related item is an alternative the visitor may prefer, so it has to be
 * openable, savable and addable from here. The heading and the "see all" link are
 * the page's own, because this block knows the category name but not the URL
 * scheme, which belongs to the route.
 */
export function RelatedProducts({
  products,
  categoryName,
  categoryHref,
  locale,
  t,
}: {
  products: readonly LocalizedProduct[];
  categoryName: string;
  categoryHref: string;
  locale: Locale;
  t: Translator["t"];
}) {
  if (products.length === 0) return null;

  return (
    <>
      <h2
        id="product-related-heading"
        className="text-xl font-semibold text-ink-900 sm:text-2xl"
      >
        {t("store.product.relatedHeading")}
      </h2>
      <div className="mt-6">
        <ProductGrid products={[...products]} locale={locale} t={t} />
      </div>
      <p className="mt-8">
        <ButtonLink href={categoryHref} variant="secondary">
          {t("store.product.relatedSeeAll", { category: categoryName })}
        </ButtonLink>
      </p>
    </>
  );
}
