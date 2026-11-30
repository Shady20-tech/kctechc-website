import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SectionBand } from "@/components/layout/PageShell";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { ButtonLink } from "@/components/ui/Button";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ui/Breadcrumbs";
import { PageIntro } from "@/components/ui/PageIntro";
import { storePathFor } from "@/lib/config/navigation";
import { DEPARTMENTS, type DepartmentSlug } from "@/lib/config/site";
import { isLocale, type Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import { buildMetadata } from "@/lib/seo/metadata";
import { requireCustomerOrRender } from "@/lib/auth/guards";
import { getCurrentCartResult } from "@/lib/store/cart";
import { departmentScopeProps } from "@/lib/theme/department-scope";
import { departmentHasStore } from "@/lib/content/defaults";

/**
 * Checkout page.
 *
 * The cart is resolved on the server from the token cookie, so the line items and
 * amounts handed to the form are the recorded ones rather than anything the
 * browser could have supplied. The form itself posts no prices — every total is
 * recomputed in `place_order` from the catalogue.
 *
 * `force-dynamic` because the content depends on a cookie: a cached checkout page
 * would show one visitor another visitor's basket.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; department: string }>;
}): Promise<Metadata> {
  const { locale, department } = await params;
  if (!isLocale(locale)) return {};
  if (!DEPARTMENTS.some((entry) => entry.slug === department)) return {};
  if (!departmentHasStore(department as DepartmentSlug)) return {};
  const t = createTranslator(locale).t;
  return buildMetadata({
    locale,
    pathWithoutLocale: `${storePathFor(department)}/checkout`,
    title: t("checkout.metaTitle"),
    description: t("checkout.metaDescription"),
    // A checkout is per-visitor and must never be indexed.
    noindex: true,
  });
}

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ locale: string; department: string }>;
}) {
  const { locale, department } = await params;
  if (!isLocale(locale)) notFound();
  if (!DEPARTMENTS.some((entry) => entry.slug === department)) notFound();
  if (!departmentHasStore(department as DepartmentSlug)) notFound();

  const resolved: Locale = locale;
  const t = createTranslator(resolved).t;
  const storePath = storePathFor(department);

  // An order belongs to an account: the delivery details, the confirmation email
  // and the order history all hang off one. `submitCheckout` refuses an anonymous
  // caller as well; this redirect is what turns that refusal into a sign-in page
  // with a return path instead of a form that cannot be submitted.
  // Same rule as the cart: a signed-out shopper signs in, an unconfigured
  // deployment renders the page's own notice rather than a dead-end form.
  await requireCustomerOrRender(`/${resolved}${storePath}/checkout`);

  // Same distinction as the cart page: a failed read must not be reported as an
  // empty cart, because that tells the customer their order has vanished.
  const lookup = await getCurrentCartResult();
  const cart = lookup.status === "ok" ? lookup.cart : null;

  const breadcrumbs: BreadcrumbItem[] = [
    { name: t("nav.home"), href: `/${resolved}` },
    { name: t("nav.store"), href: `/${resolved}${storePath}` },
    {
      name: t("store.cart.heading"),
      href: `/${resolved}${storePath}/cart`,
    },
    {
      name: t("checkout.heading"),
      href: `/${resolved}${storePath}/checkout`,
    },
  ];

  return (
    <SectionBand
      labelledBy="checkout-heading"
      {...departmentScopeProps(
        department as (typeof DEPARTMENTS)[number]["slug"],
      )}
    >
      <Breadcrumbs
        items={breadcrumbs}
        ariaLabel={t("a11y.breadcrumb")}
        className="mb-8"
      />
      <PageIntro
        heading={t("checkout.heading")}
        intro={t("checkout.intro")}
        back={{
          href: `/${resolved}${storePath}/cart`,
          label: t("common.backTo", { destination: t("store.cart.heading") }),
        }}
      />
      <h2 id="checkout-heading" className="visually-hidden">
        {t("checkout.heading")}
      </h2>

      {lookup.status === "unavailable" ? (
        <div className="mt-10 max-w-2xl">
          <h3 className="text-xl font-semibold text-ink-900">
            {t("store.cart.unavailableHeading")}
          </h3>
          <p className="mt-3 text-base text-body">
            {t("store.cart.errorUnconfigured")}
          </p>
          <p className="mt-6 flex flex-wrap gap-3">
            <ButtonLink href={`/${resolved}/contact`} variant="primary">
              {t("nav.contact")}
            </ButtonLink>
            <ButtonLink
              href={`/${resolved}${storePath}/cart`}
              variant="secondary"
            >
              {t("store.cart.heading")}
            </ButtonLink>
          </p>
        </div>
      ) : !cart || cart.lines.length === 0 ? (
        <div className="mt-10 max-w-2xl">
          <h3 className="text-xl font-semibold text-ink-900">
            {t("checkout.emptyHeading")}
          </h3>
          <p className="mt-3 text-base text-body">{t("checkout.emptyBody")}</p>
          <p className="mt-6">
            <ButtonLink href={`/${resolved}${storePath}`} variant="secondary">
              {t("checkout.emptyCta")}
            </ButtonLink>
          </p>
        </div>
      ) : (
        <div className="mt-10 max-w-3xl">
          <CheckoutForm
            locale={resolved}
            currency={cart.currency}
            subtotalMinor={cart.lines.reduce(
              // The price that will be charged is the catalogue price, not the
              // one recorded when the item was added. Displaying the recorded
              // price would show the customer an amount different from what
              // `place_order` computes, which is the worst possible surprise at
              // checkout. `currentPriceMinor` is that catalogue price.
              (total, line) =>
                total +
                (line.currentPriceMinor ?? line.unitPriceMinor) * line.quantity,
              0,
            )}
            items={cart.lines.map((line) => ({
              id: line.id,
              productId: line.productId,
              title: line.title,
              slug: line.slug,
              quantity: line.quantity,
              unitPriceMinor: line.currentPriceMinor ?? line.unitPriceMinor,
            }))}
          />
        </div>
      )}
    </SectionBand>
  );
}
