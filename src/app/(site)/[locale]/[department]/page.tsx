import { ArrowRight } from "lucide-react";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ServiceCard } from "@/components/content/ServiceCard";
import { BrandStrip } from "@/components/content/BrandStrip";
import { ProductShowcase } from "@/components/content/ProductShowcase";
import { WorkShowcase } from "@/components/content/WorkShowcase";
import { RememberDepartment } from "@/components/layout/LastDepartment";
import { SectionBand } from "@/components/layout/PageShell";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ui/Breadcrumbs";
import { ContactPrompt, CtaBand } from "@/components/ui/Cta";
import { DepartmentIcon } from "@/components/ui/DepartmentIcon";
import { HeroMedia } from "@/components/ui/HeroMedia";
import { BRAND_COLORS, DEPARTMENTS, DEPARTMENT_EMAILS } from "@/lib/config/site";
import { departmentCopyPrefix } from "@/lib/content/department-copy";
import {
  departmentHasServices,
  departmentHasStore,
} from "@/lib/content/defaults";
import { loadServices } from "@/lib/content/loaders";
import { isLocale, LOCALES, type Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import { buildMetadata } from "@/lib/seo/metadata";
import { breadcrumbJsonLd } from "@/lib/seo/structured-data";
import { themeColorFor } from "@/lib/theme/department-theme";
import { departmentScopeProps } from "@/lib/theme/department-scope";

/**
 * Department entry page.
 *
 * Sets `data-department` on its wrapper, which switches `--dept-accent` for the
 * whole subtree — so the hero, breadcrumb, CTA buttons and contact prompt below
 * all adopt the department's colour without any of them knowing which
 * department they are in.
 *
 * The hero uses the department accent on a dark ink band, which is what makes
 * each department feel like its own destination while staying visibly part of
 * one corporate family.
 *
 * Where the department has published services, this page also acts as the
 * department home: the service catalogue, the process, the commitments and the
 * FAQ render here, so `/[locale]/digital-marketing` is a complete destination
 * rather than a signpost to one. Departments whose content is a later phase keep
 * the original entry experience unchanged.
 */
export function generateStaticParams() {
  return LOCALES.flatMap((locale) =>
    DEPARTMENTS.map((department) => ({
      locale,
      department: department.slug,
    })),
  );
}

/**
 * Department-aware mobile browser chrome.
 *
 * The root viewport pins the corporate ink. A department page overrides it with
 * its own dark band so the browser chrome matches the page it is showing. The
 * colour is the same token the theme paints the hero band with, so the two cannot
 * drift.
 */
export async function generateViewport({
  params,
}: {
  params: Promise<{ locale: string; department: string }>;
}): Promise<Viewport> {
  const { department } = await params;
  const definition = DEPARTMENTS.find((entry) => entry.slug === department);
  return {
    themeColor: definition
      ? themeColorFor(definition.slug)
      : BRAND_COLORS.ink,
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; department: string }>;
}): Promise<Metadata> {
  const { locale, department } = await params;
  if (!isLocale(locale)) return {};
  const definition = DEPARTMENTS.find((entry) => entry.slug === department);
  if (!definition) return {};
  const t = createTranslator(locale).t;

  // A department with real content advertises its own title and description
  // rather than the one-line department blurb. The copy namespace is derived
  // from the slug, so this route renders whichever department it is serving
  // rather than one department's wording under another's URL.
  const copy = departmentCopyPrefix(definition.slug);
  const hasContent = copy !== null && departmentHasServices(definition.slug);

  return buildMetadata({
    locale,
    pathWithoutLocale: `/${department}`,
    title: hasContent ? t(`${copy}.metaTitle`) : t(definition.labelKey),
    description: hasContent
      ? t(`${copy}.metaDescription`)
      : t(definition.descriptionKey),
  });
}

export default async function DepartmentPage({
  params,
}: {
  params: Promise<{ locale: string; department: string }>;
}) {
  const { locale, department } = await params;
  if (!isLocale(locale)) notFound();

  const definition = DEPARTMENTS.find((entry) => entry.slug === department);
  if (!definition) notFound();

  const resolved: Locale = locale;
  const t = createTranslator(resolved).t;
  const label = t(definition.labelKey);
  const copy = departmentCopyPrefix(definition.slug);
  const hasContent = copy !== null && departmentHasServices(definition.slug);

  const breadcrumbs: BreadcrumbItem[] = [
    { name: t("nav.home"), href: `/${resolved}` },
    { name: label, href: `/${resolved}/${definition.slug}` },
  ];

  const siblings = DEPARTMENTS.filter(
    (entry) => entry.slug !== definition.slug,
  );

  const services = hasContent
    ? await loadServices(definition.slug, resolved)
    : [];

  // Only Electrical Services carries the equipment showcase, the brand strip and
  // the completed-work gallery above the shared sections. The shared eyebrows are
  // numbered from the top of the page, and the base numbers already count one
  // leading section, so three extra sections shift them by two (not three):
  // services is base 02 and must render as 04. Deriving the offset from the same
  // predicate that renders the extras keeps the sequence contiguous per
  // department (ES 04-06, DM 02-04) instead of hard-coding a number per block.
  const sharedSectionOffset = definition.slug === "electrical-services" ? 2 : 0;
  const sectionNumber = (n: number) =>
    String(n + sharedSectionOffset).padStart(2, "0");

  const processSteps = [
    { title: t(`${copy}.processStep1Title`), body: t(`${copy}.processStep1Body`) },
    { title: t(`${copy}.processStep2Title`), body: t(`${copy}.processStep2Body`) },
    { title: t(`${copy}.processStep3Title`), body: t(`${copy}.processStep3Body`) },
    { title: t(`${copy}.processStep4Title`), body: t(`${copy}.processStep4Body`) },
  ];

  const commitments = [
    { title: t(`${copy}.why1Title`), body: t(`${copy}.why1Body`) },
    { title: t(`${copy}.why2Title`), body: t(`${copy}.why2Body`) },
    { title: t(`${copy}.why3Title`), body: t(`${copy}.why3Body`) },
    { title: t(`${copy}.why4Title`), body: t(`${copy}.why4Body`) },
  ];

  const faqs = [
    { question: t(`${copy}.faq1Question`), answer: t(`${copy}.faq1Answer`) },
    { question: t(`${copy}.faq2Question`), answer: t(`${copy}.faq2Answer`) },
    { question: t(`${copy}.faq3Question`), answer: t(`${copy}.faq3Answer`) },
    { question: t(`${copy}.faq4Question`), answer: t(`${copy}.faq4Answer`) },
  ];

  return (
    <div {...departmentScopeProps(definition.slug)}>
      <RememberDepartment slug={definition.slug} />

      <JsonLdScript
        data={breadcrumbJsonLd([
          { name: t("nav.home"), path: `/${resolved}` },
          { name: label, path: `/${resolved}/${definition.slug}` },
        ])}
      />

      <section className="on-ink relative overflow-hidden bg-ink-950">
        <HeroMedia src={definition.heroImage} />
        <div aria-hidden="true" className="absolute inset-0 bg-grid" />
        <div aria-hidden="true" className="absolute inset-0 dept-glow" />
        <div className="relative container-page py-16 sm:py-20">
          <Breadcrumbs
            items={breadcrumbs}
            ariaLabel={t("a11y.breadcrumb")}
            tone="light"
            className="mb-8"
          />
          <div className="flex items-start gap-5">
            <span
              aria-hidden="true"
              className="hidden h-16 w-16 shrink-0 items-center justify-center rounded-card bg-white/5 text-dept-accent sm:flex"
            >
              <DepartmentIcon slug={definition.icon} className="h-8 w-8" />
            </span>
            <div className="max-w-3xl">
              <p className="mono-label text-dept-accent">
                {t("nav.departments")}
              </p>
              <h1 className="display-tight mt-4 font-display text-4xl font-bold text-electric-300 sm:text-5xl">
                {hasContent ? t(`${copy}.heroHeading`) : label}
              </h1>
              <span aria-hidden="true" className="heading-rule" />
              <p className="mt-5 text-base leading-relaxed text-ink-200 sm:text-lg">
                {hasContent ? t(`${copy}.heroIntro`) : t(definition.descriptionKey)}
              </p>
              {hasContent ? (
                <div className="mt-8 flex flex-wrap gap-3">
                  {/* The hero sits on an ink band, so the accent resolves to its
                      bright value (`#6fa8f5` / `#f0a94a`), where white text is
                      only ~2:1. The label is therefore ink-950 on the bright
                      accent — the `accentOnInk` pairing from the design system —
                      not white on the accent. */}
                  <Link
                    href={`/${resolved}/${definition.slug}/services`}
                    className="inline-flex items-center gap-2 rounded-pill bg-dept-accent-bright px-5 py-3 text-sm font-semibold text-ink-950 transition-soft hover:opacity-90"
                  >
                    {t(`${copy}.heroPrimaryCta`)}
                    <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                  <Link
                    href={`/${resolved}/${definition.slug}/projects`}
                    className="inline-flex items-center rounded-pill border border-white/20 px-5 py-3 text-sm font-semibold text-white transition-soft hover:border-white/40"
                  >
                    {t("projects.heroCta")}
                  </Link>
                  {definition.slug === "electrical-services" ? (
                    <Link
                      href={`/${resolved}/${definition.slug}/packages`}
                      className="inline-flex items-center rounded-pill border border-white/20 px-5 py-3 text-sm font-semibold text-white transition-soft hover:border-white/40"
                    >
                      {t("nav.packages")}
                    </Link>
                  ) : null}
                  {/* The department's own storefront. Digital Marketing and
                      Electrical Services both sell products, so the shop is one
                      click from the department it belongs to rather than only
                      from the primary nav. */}
                  {departmentHasStore(definition.slug) ? (
                    <Link
                      href={`/${resolved}/${definition.slug}/store`}
                      className="inline-flex items-center rounded-pill border border-white/20 px-5 py-3 text-sm font-semibold text-white transition-soft hover:border-white/40"
                    >
                      {t("nav.store")}
                    </Link>
                  ) : null}
                  <Link
                    href={`/${resolved}/contact?department=${definition.slug}`}
                    className="inline-flex items-center rounded-pill border border-white/20 px-5 py-3 text-sm font-semibold text-white transition-soft hover:border-white/40"
                  >
                    {t(`${copy}.heroSecondaryCta`)}
                  </Link>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Product showcase. Only the Electrical Services department supplies
          power equipment, so this renders for that department alone rather than
          for every department that has services. The landing page uses the
          staggered grid; the homepage uses the drifting strip for the same six
          products, so the two surfaces feel related without repeating one
          animation. */}
      {definition.slug === "electrical-services" ? (
        <ProductShowcase
          t={t}
          variant="grid"
          eyebrow={`01 — ${t("electricalProducts.eyebrow")}`}
          heading={t("electricalProducts.heading")}
          intro={t("electricalProducts.intro")}
          note={t("electricalProducts.note")}
          headingId="electrical-equipment-heading"
        />
      ) : null}

      {/* Brands the department supplies. Only Electrical Services names
          manufacturers, so this renders for that department alone. Kept
          immediately after the equipment showcase: the brands are what the
          equipment above is sourced from. */}
      {definition.slug === "electrical-services" ? (
        <SectionBand tone="alt" labelledBy="electrical-brands-heading">
          <BrandStrip
            t={t}
            eyebrow={`02 — ${t("electricalProducts.brands.eyebrow")}`}
            heading={t("electricalProducts.brands.heading")}
            intro={t("electricalProducts.brands.intro")}
            headingId="electrical-brands-heading"
          />
        </SectionBand>
      ) : null}

      {/* Completed work. Follows the brands because it is the evidence for the
          equipment and the suppliers just named: what was supplied, then what was
          installed with it. The grid treatment here matches the equipment grid
          above, while the homepage uses the drifting strip. */}
      {definition.slug === "electrical-services" ? (
        <WorkShowcase
          t={t}
          variant="grid"
          eyebrow={`03 — ${t("electricalProducts.work.eyebrow")}`}
          heading={t("electricalProducts.work.heading")}
          intro={t("electricalProducts.work.intro")}
          note={t("electricalProducts.work.note")}
          headingId="electrical-work-heading"
        />
      ) : null}

      {hasContent ? (
        <>
          <SectionBand labelledBy="department-services-heading">
            <p className="mono-label text-dept-accent">
              {sectionNumber(2)} — {t(`${copy}.servicesHeading`)}
            </p>
            <h2
              id="department-services-heading"
              className="display-tight mt-3 font-display text-3xl font-bold text-ink-900"
            >
              {t(`${copy}.servicesHeading`)}
            </h2>
            <span aria-hidden="true" className="heading-rule" />
            <p className="mt-4 max-w-2xl text-base text-body">
              {t(`${copy}.servicesIntro`)}
            </p>
            <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {services.map((service, index) => (
                <ServiceCard
                  key={service.slug}
                  href={`/${resolved}/${definition.slug}/services/${service.slug}`}
                  title={service.title}
                  summary={service.summary}
                  index={index}
                  linkLabel={t("actions.learnMore")}
                />
              ))}
            </ul>
            <p className="mt-6 text-sm text-muted">{t(`${copy}.servicesNote`)}</p>
          </SectionBand>

          <SectionBand tone="alt" labelledBy="department-process-heading">
            <p className="mono-label text-dept-accent">
              {sectionNumber(3)} — {t(`${copy}.processHeading`)}
            </p>
            <h2
              id="department-process-heading"
              className="display-tight mt-3 font-display text-3xl font-bold text-ink-900"
            >
              {t(`${copy}.processHeading`)}
            </h2>
            <span aria-hidden="true" className="heading-rule" />
            <p className="mt-4 max-w-2xl text-base text-body">
              {t(`${copy}.processIntro`)}
            </p>
            <ol
              aria-label={t("a11y.processList")}
              className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
            >
              {processSteps.map((step, index) => (
                <li
                  key={step.title}
                  className="rounded-card border border-border bg-surface p-6"
                >
                  <span
                    aria-hidden="true"
                    className="font-mono text-xs font-semibold text-dept-accent"
                  >
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3 className="mt-2 text-base font-semibold text-ink-900">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm text-body">{step.body}</p>
                </li>
              ))}
            </ol>
          </SectionBand>

          <SectionBand labelledBy="department-why-heading">
            <div className="grid gap-12 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <p className="mono-label text-dept-accent">
                  {sectionNumber(4)} — {t(`${copy}.whyHeading`)}
                </p>
                <h2
                  id="department-why-heading"
                  className="display-tight mt-3 font-display text-3xl font-bold text-ink-900"
                >
                  {t(`${copy}.whyHeading`)}
                </h2>
            <span aria-hidden="true" className="heading-rule" />
                <p className="mt-4 max-w-2xl text-base text-body">
                  {t(`${copy}.whyIntro`)}
                </p>
                <ul className="mt-8 grid gap-6 sm:grid-cols-2">
                  {commitments.map((item) => (
                    <li
                      key={item.title}
                      className="rounded-card border border-border bg-surface-alt p-6"
                    >
                      <h3 className="text-base font-semibold text-ink-900">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm text-body">{item.body}</p>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-6">
                <ContactPrompt
                  locale={resolved}
                  t={t}
                  heading={t("contact.heading")}
                  body={t("contact.intro")}
                  departmentEmail={DEPARTMENT_EMAILS[definition.slug]}
                />

                <nav
                  aria-labelledby="other-departments-heading"
                  className="rounded-card border border-border bg-surface-alt p-6"
                >
                  <h2
                    id="other-departments-heading"
                    className="mono-label text-muted"
                  >
                    {t("nav.departments")}
                  </h2>
                  <ul className="mt-4 space-y-3">
                    {siblings.map((sibling) => (
                      <li key={sibling.slug}>
                        <Link
                          href={`/${resolved}/${sibling.slug}`}
                          className="group inline-flex items-center gap-3 text-sm font-medium text-ink-900 transition-soft hover:text-dept-accent"
                        >
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: sibling.accent }}
                          />
                          {t(sibling.labelKey)}
                          <ArrowRight
                            aria-hidden="true"
                            className="h-3.5 w-3.5 opacity-0 transition-soft group-hover:translate-x-1 group-hover:opacity-100"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              </div>
            </div>
          </SectionBand>

          <SectionBand tone="alt" labelledBy="department-faq-heading">
            <h2
              id="department-faq-heading"
              className="text-xl font-semibold text-ink-900"
            >
              {t(`${copy}.faqHeading`)}
            </h2>
            <span aria-hidden="true" className="heading-rule" />
            <p className="mt-3 max-w-2xl text-sm text-muted">
              {t(`${copy}.faqIntro`)}
            </p>
            <dl aria-label={t("a11y.faqList")} className="mt-6 space-y-6">
              {faqs.map((faq) => (
                <div
                  key={faq.question}
                  className="rounded-card border border-border bg-surface p-5"
                >
                  <dt className="text-base font-semibold text-ink-900">
                    {faq.question}
                  </dt>
                  <dd className="mt-2 text-sm leading-relaxed text-body">
                    {faq.answer}
                  </dd>
                </div>
              ))}
            </dl>
          </SectionBand>

          <div className="container-page section">
            <CtaBand
              locale={resolved}
              t={t}
              heading={t(`${copy}.ctaHeading`)}
              body={t(`${copy}.ctaBody`)}
              accent
            />
          </div>
        </>
      ) : (
        <SectionBand labelledBy="department-summary-heading">
          <div className="grid gap-12 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <p className="mono-label text-dept-accent">
                01 — {t("home.statementHeading")}
              </p>
              <h2
                id="department-summary-heading"
                className="display-tight mt-3 font-display text-3xl font-bold text-ink-900"
              >
                {t("home.statementHeading")}
              </h2>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-body">
                {t(definition.summaryKey)}
              </p>

              <div className="mt-10">
                <CtaBand
                  locale={resolved}
                  t={t}
                  heading={t("about.ctaHeading")}
                  body={t("about.ctaBody")}
                  accent
                />
              </div>
            </div>

            <div className="space-y-6">
              <ContactPrompt
                locale={resolved}
                t={t}
                heading={t("contact.heading")}
                body={t("contact.intro")}
                departmentEmail={DEPARTMENT_EMAILS[definition.slug]}
              />

              <nav
                aria-labelledby="other-departments-heading"
                className="rounded-card border border-border bg-surface-alt p-6"
              >
                <h2
                  id="other-departments-heading"
                  className="mono-label text-muted"
                >
                  {t("nav.departments")}
                </h2>
                <ul className="mt-4 space-y-3">
                  {siblings.map((sibling) => (
                    <li key={sibling.slug}>
                      <Link
                        href={`/${resolved}/${sibling.slug}`}
                        className="group inline-flex items-center gap-3 text-sm font-medium text-ink-900 transition-soft hover:text-dept-accent"
                      >
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: sibling.accent }}
                        />
                        {t(sibling.labelKey)}
                        <ArrowRight
                          aria-hidden="true"
                          className="h-3.5 w-3.5 opacity-0 transition-soft group-hover:translate-x-1 group-hover:opacity-100"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>
          </div>
        </SectionBand>
      )}
    </div>
  );
}
