import { InsightCard } from "@/components/content/InsightCard";
import { ListingGrid } from "@/components/real-estate/ListingCard";
import { ProductGrid } from "@/components/store/ProductCard";
import { ButtonLink } from "@/components/ui/Button";
import type { LocalizedInsight } from "@/lib/content/types";
import type { Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import type { PropertyListingRecord } from "@/lib/real-estate/types";
import type { LocalizedProduct } from "@/lib/store/types";

/**
 * The saved-item collections shared by the public favourites page and the
 * customer dashboard's favourites route.
 *
 * Keeping the rendering here means the heart's destination has one shape no
 * matter which shell reaches it: a product saved from the storefront and the same
 * product saved from the dashboard render the same card, the same remove control
 * and the same empty state.
 */
export function FavoritesCollections({
  listings,
  products,
  insights,
  locale,
}: {
  listings: PropertyListingRecord[];
  products: LocalizedProduct[];
  insights: LocalizedInsight[];
  locale: Locale;
}) {
  const t = createTranslator(locale).t;
  const total = listings.length + products.length + insights.length;

  if (total === 0) {
    return (
      <div className="max-w-2xl">
        <p className="text-base text-body">{t("favorites.emptyBody")}</p>
        <p className="mt-6">
          <ButtonLink href={`/${locale}/services`} variant="secondary">
            {t("favorites.emptyCta")}
          </ButtonLink>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-14">
      {listings.length > 0 ? (
        <section aria-labelledby="favorites-properties-heading">
          <h2
            id="favorites-properties-heading"
            className="text-xl font-semibold text-ink-900 sm:text-2xl"
          >
            {t("favorites.propertiesHeading")}
          </h2>
          <div className="mt-6">
            <ListingGrid
              listings={listings}
              locale={locale}
              t={t}
              favoriteIds={new Set(listings.map((listing) => listing.id))}
            />
          </div>
        </section>
      ) : null}

      {products.length > 0 ? (
        <section aria-labelledby="favorites-products-heading">
          <h2
            id="favorites-products-heading"
            className="text-xl font-semibold text-ink-900 sm:text-2xl"
          >
            {t("favorites.productsHeading")}
          </h2>
          <div className="mt-6">
            <ProductGrid
              products={products}
              locale={locale}
              t={t}
              favoriteProductIds={
                new Set(products.map((product) => product.id))
              }
            />
          </div>
        </section>
      ) : null}

      {insights.length > 0 ? (
        <section aria-labelledby="favorites-articles-heading">
          <h2
            id="favorites-articles-heading"
            className="text-xl font-semibold text-ink-900 sm:text-2xl"
          >
            {t("favorites.articlesHeading")}
          </h2>
          <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {insights.map((article) => (
              <li key={article.slug} className="h-full">
                <InsightCard
                  article={article}
                  locale={locale}
                  t={t}
                  isFavorite
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
