import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { renderDashboardFavorites } from "@/components/account/DashboardPageBodies";
import { isLocale, type Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import { isDashboardKind } from "@/lib/real-estate/dashboard";
import { buildMetadata } from "@/lib/seo/metadata";

/**
 * The signed-in customer's saved items inside their dashboard shell.
 *
 * The dashboard sidebar used to point at the public real-estate favourites page,
 * which only listed properties and left the shell entirely. This route reads the
 * same three collections as `/favorites` and renders them beside the dashboard
 * navigation, so a product saved from a card is one click from checkout.
 *
 * `force-dynamic` because every read is scoped to the session cookie; `noindex`
 * because the page is private and renders empty to a crawler.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; dashboard: string }>;
}): Promise<Metadata> {
  const { locale, dashboard } = await params;
  if (!isLocale(locale) || !isDashboardKind(dashboard)) return {};
  const t = createTranslator(locale).t;
  return buildMetadata({
    locale,
    pathWithoutLocale: `/account/${dashboard}/favorites`,
    title: t("favorites.metaTitle"),
    description: t("favorites.metaDescription"),
    noindex: true,
  });
}

export default async function DashboardFavoritesPage({
  params,
}: {
  params: Promise<{ locale: string; dashboard: string }>;
}) {
  const { locale, dashboard } = await params;
  if (!isLocale(locale) || !isDashboardKind(dashboard)) notFound();

  return renderDashboardFavorites(dashboard, locale as Locale);
}
