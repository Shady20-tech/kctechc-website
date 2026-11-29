import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { CustomerSignOutForm } from "@/components/auth/CustomerSignOutForm";
import { FavoritesCollections } from "@/components/favorites/FavoritesCollections";
import { SectionBand } from "@/components/layout/PageShell";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ui/Breadcrumbs";
import { PageIntro } from "@/components/ui/PageIntro";
import { getAuthState } from "@/lib/auth/session";
import { loadFavoriteCollections } from "@/lib/favorites/loaders";
import { isLocale, type Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import { qualifyListings } from "@/lib/real-estate/listings";
import { buildMetadata } from "@/lib/seo/metadata";

/**
 * The signed-in customer's saved properties, products and articles.
 *
 * One page rather than one per department: the heart means the same thing
 * everywhere, so "where did the thing I saved go" should have one answer. The
 * three tables are read with the session client and their own-row policies, and
 * the entity loaders are the public ones, so a saved item that has since been
 * unpublished drops out instead of exposing a draft through its saved id.
 *
 * `noindex` because the page is per-customer and renders empty to a crawler.
 * The redirect is for the experience — a signed-out visitor is sent to sign in
 * with this page as the return target, rather than shown an empty list that looks
 * like data loss. The security is the policy, not the guard.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = createTranslator(locale).t;

  return buildMetadata({
    locale,
    pathWithoutLocale: "/favorites",
    title: t("favorites.metaTitle"),
    description: t("favorites.metaDescription"),
    noindex: true,
  });
}

export default async function FavoritesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const resolved: Locale = locale;
  const t = createTranslator(resolved).t;
  const returnTo = encodeURIComponent(`/${resolved}/favorites`);

  const state = await getAuthState();
  if (state.status === "unconfigured") {
    redirect(`/login?reason=unconfigured&next=${returnTo}`);
  }
  if (state.status !== "authenticated") {
    redirect(`/login?next=${returnTo}`);
  }

  const {
    listings: savedListings,
    products,
    insights,
  } = await loadFavoriteCollections(resolved);
  const listings = qualifyListings(savedListings, resolved).map(
    (entry) => entry.record,
  );
  const breadcrumbs: BreadcrumbItem[] = [
    { name: t("nav.home"), href: `/${resolved}` },
    { name: t("favorites.heading"), href: `/${resolved}/favorites` },
  ];

  return (
    <SectionBand labelledBy="favorites-heading">
      <Breadcrumbs
        items={breadcrumbs}
        ariaLabel={t("a11y.breadcrumb")}
        className="mb-8"
      />
      <PageIntro
        eyebrow={t("favorites.eyebrow")}
        heading={t("favorites.heading")}
        intro={t("favorites.intro")}
        back={{
          href: `/${resolved}/account`,
          label: t("common.backTo", { destination: t("account.heading") }),
        }}
      />
      <div className="mt-4">
        <CustomerSignOutForm locale={resolved} label={t("actions.signOut")} />
      </div>
      <h2 id="favorites-heading" className="visually-hidden">
        {t("favorites.heading")}
      </h2>

      <div className="mt-10">
        <FavoritesCollections
          listings={listings}
          products={products}
          insights={insights}
          locale={resolved}
        />
      </div>
    </SectionBand>
  );
}
