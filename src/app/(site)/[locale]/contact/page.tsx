import { Mail, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccountRequired } from "@/components/auth/AccountRequired";
import { ContactForm } from "@/components/inquiries/ContactForm";
import { SectionBand } from "@/components/layout/PageShell";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { type BreadcrumbItem } from "@/components/ui/Breadcrumbs";
import { PageHero } from "@/components/ui/PageHero";
import {
  corporatePageHero,
  DEPARTMENTS,
  DEPARTMENT_EMAILS,
  isDepartmentSlug,
  REAL_ESTATE_AGENT_PHONES,
  type DepartmentSlug,
} from "@/lib/config/site";
import { currentAccount } from "@/lib/auth/guards";
import { getSiteContent } from "@/lib/config/site-content";
import { departmentHasServices } from "@/lib/content/defaults";
import { findSolarPackage, SOLAR_PACKAGES } from "@/lib/content/solar-packages";
import { loadServices } from "@/lib/content/loaders";
import {
  isServiceOption,
  solarPackageOptions,
  type ServiceOption,
  type ServiceOptionsByDepartment,
} from "@/lib/inquiries/service-options";
import { isLocale, LOCALES, type Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import { buildMetadata } from "@/lib/seo/metadata";
import { formatPrice } from "@/lib/store/types";
import {
  breadcrumbJsonLd,
  organizationJsonLd,
} from "@/lib/seo/structured-data";

/**
 * Contact page.
 *
 * The form posts to a server action that validates, rate-limits and stores the
 * inquiry before returning a receipt. Real contact details are always shown
 * alongside it, so the page remains useful even if the inquiry system is
 * unconfigured in a given environment.
 *
 * `?department=` pre-selects the relevant department when a visitor arrives from
 * a department page, so the routing they already chose is not asked for twice.
 */
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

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
    pathWithoutLocale: "/contact",
    title: t("contact.metaTitle"),
    description: t("contact.metaDescription"),
  });
}

export default async function ContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    department?: string;
    service?: string;
    package?: string;
  }>;
}) {
  const { locale } = await params;
  const { department, service, package: packageId } = await searchParams;
  if (!isLocale(locale)) notFound();

  const resolved: Locale = locale;
  const t = createTranslator(resolved).t;
  const hero = corporatePageHero("contact");
  const site = await getSiteContent();

  const defaultDepartment: DepartmentSlug | undefined =
    department && isDepartmentSlug(department) ? department : undefined;

  // Service options come from the published catalogue of *every* department, so
  // changing the department in the form can filter the selector without a page
  // load. A department with no services (Real Estate) offers an empty list.
  //
  // Electrical Services also lists its SAKO solar packages beside its services:
  // they are what many visitors contact that department about, and a package is
  // a distinct entity from a service, so it is submitted as `service` and
  // resolved as a package by the action.
  const serviceOptionsByDepartment = Object.fromEntries(
    await Promise.all(
      DEPARTMENTS.map(async (entry) => {
        if (!departmentHasServices(entry.slug)) {
          return [entry.slug, []] as const;
        }
        const services = await loadServices(entry.slug, resolved);
        const options: ServiceOption[] = services.map((service) => ({
          slug: service.slug,
          label: service.title,
          kind: "service",
        }));
        if (entry.slug === "electrical-services") {
          options.push(
            ...solarPackageOptions(SOLAR_PACKAGES, (id) =>
              t(`solarPackages.items.${id}.name`),
            ),
          );
        }
        return [entry.slug, options] as const;
      }),
    ),
  ) as ServiceOptionsByDepartment;

  // A `?package=` link from a solar package card pre-fills the subject and
  // message so the visitor only has to add their details. The package is
  // resolved from bundled data and its name and price are rendered through the
  // same keys the card uses, so the prefill cannot disagree with the offer. An
  // unknown id is ignored rather than put in the form.
  const requestedPackage = packageId ? findSolarPackage(packageId) : undefined;

  const optionsForDepartment = defaultDepartment
    ? serviceOptionsByDepartment[defaultDepartment]
    : [];

  // Only a value the selected department actually offers can be pre-selected,
  // so a stale or hand-edited link cannot put a value in the form that the
  // server would then ignore.
  const defaultService =
    service && isServiceOption(optionsForDepartment, service)
      ? service
      : requestedPackage &&
          defaultDepartment === "electrical-services" &&
          isServiceOption(optionsForDepartment, requestedPackage.id)
        ? requestedPackage.id
        : undefined;

  const defaultSubject = requestedPackage
    ? t("solarPackages.labels.requestSubject", {
        name: t(`solarPackages.items.${requestedPackage.id}.name`),
      })
    : undefined;
  const defaultMessage = requestedPackage
    ? t("solarPackages.labels.requestBody", {
        name: t(`solarPackages.items.${requestedPackage.id}.name`),
        price: formatPrice(requestedPackage.priceMinor, "XAF", resolved),
      })
    : undefined;

  const departmentLabels = Object.fromEntries(
    DEPARTMENTS.map((entry) => [entry.slug, t(entry.labelKey)]),
  ) as Record<DepartmentSlug, string>;

  const breadcrumbs: BreadcrumbItem[] = [
    { name: t("nav.home"), href: `/${resolved}` },
    { name: t("nav.contact"), href: `/${resolved}/contact` },
  ];

  // An enquiry is answered to an account, so a visitor without one sees a
  // sign-in prompt where the form would be. The rest of the page — the address,
  // the phones, the department inboxes — is unchanged, so a visitor who only
  // wanted a phone number still finds it, and the page stays indexable.
  //
  // The return path keeps the query the visitor arrived with, so a `?package=`
  // prefill is still applied after they sign in.
  const account = await currentAccount();
  const returnQuery = new URLSearchParams();
  if (department) returnQuery.set("department", department);
  if (service) returnQuery.set("service", service);
  if (packageId) returnQuery.set("package", packageId);
  const queryString = returnQuery.toString();
  const returnPath = `/${resolved}/contact${queryString ? `?${queryString}` : ""}`;

  const validationMessages: Record<string, string> = {
    required: t("validation.required"),
    invalidEmail: t("validation.invalidEmail"),
    tooShort: t("validation.tooShort"),
    tooLong: t("validation.tooLong"),
    invalidPhone: t("validation.invalidPhone"),
    invalidDepartment: t("validation.invalidDepartment"),
    invalidService: t("validation.invalidService"),
    consentRequired: t("validation.consentRequired"),
    spamDetected: t("validation.spamDetected"),
  };

  return (
    <>
      <JsonLdScript data={organizationJsonLd(resolved)} />
      <JsonLdScript
        data={breadcrumbJsonLd([
          { name: t("nav.home"), path: `/${resolved}` },
          { name: t("nav.contact"), path: `/${resolved}/contact` },
        ])}
      />

      <PageHero
        eyebrow={t("contact.eyebrow")}
        heading={t("contact.heading")}
        intro={t("contact.intro")}
        breadcrumbs={breadcrumbs}
        breadcrumbLabel={t("a11y.breadcrumb")}
        image={hero?.image}
        credit={hero?.credit}
        meta={[
          {
            term: t("footer.phoneLabel"),
            detail: site.contact.phones.join(" · "),
          },
          {
            term: t("footer.emailLabel"),
            detail: site.contact.email,
          },
          {
            term: t("contact.officeHoursHeading"),
            detail: t("contact.heroHours"),
          },
        ]}
      />

      <SectionBand labelledBy="contact-form-heading">
        <div className="grid gap-10 lg:grid-cols-3">
          <div className="lg:col-span-2">
            {account ? (
              <ContactForm
                locale={resolved}
                defaultName={account.fullName ?? undefined}
                defaultEmail={account.email ?? undefined}
                defaultDepartment={defaultDepartment}
                defaultService={defaultService}
                defaultSubject={defaultSubject}
                defaultMessage={defaultMessage}
                serviceOptionsByDepartment={serviceOptionsByDepartment}
                departmentLabels={departmentLabels}
                validationMessages={validationMessages}
                labels={{
                  heading: t("contact.formHeading"),
                  intro: t("contact.formIntro"),
                  nameLabel: t("contact.nameLabel"),
                  namePlaceholder: t("contact.namePlaceholder"),
                  emailLabel: t("contact.emailLabel"),
                  emailPlaceholder: t("contact.emailPlaceholder"),
                  phoneLabel: t("contact.phoneLabel"),
                  phoneHint: t("contact.phoneHint"),
                  phonePlaceholder: t("contact.phonePlaceholder"),
                  departmentLabel: t("contact.departmentLabel"),
                  departmentHint: t("contact.departmentHint"),
                  departmentGeneral: t("contact.departmentGeneral"),
                  serviceLabel: t("contact.serviceLabel"),
                  serviceHint: t("contact.serviceHint"),
                  serviceHintNoDepartment: t("contact.serviceHintNoDepartment"),
                  serviceHintNoOptions: t("contact.serviceHintNoOptions"),
                  serviceGeneral: t("contact.serviceGeneral"),
                  serviceGroupServices: t("contact.serviceGroupServices"),
                  serviceGroupPackages: t("contact.serviceGroupPackages"),
                  subjectLabel: t("contact.subjectLabel"),
                  subjectPlaceholder: t("contact.subjectPlaceholder"),
                  messageLabel: t("contact.messageLabel"),
                  messagePlaceholder: t("contact.messagePlaceholder"),
                  consentLabel: t("contact.consentLabel"),
                  submit: t("contact.submit"),
                  submitting: t("contact.submitting"),
                  successTitle: t("contact.successTitle"),
                  successBody: t("contact.successBody"),
                  errorTitle: t("contact.errorTitle"),
                  errorBody: t("contact.errorBody"),
                  rateLimitedTitle: t("contact.rateLimitedTitle"),
                  rateLimitedBody: t("contact.rateLimitedBody"),
                  unavailableTitle: t("contact.unavailableTitle"),
                  unavailableBody: t("contact.unavailableBody"),
                  errorSummaryHeading: t("contact.errorSummaryHeading"),
                  referenceLabel: t("contact.referenceLabel"),
                }}
              />
            ) : (
              <AccountRequired
                locale={resolved}
                next={returnPath}
                headingId="contact-form-heading"
              />
            )}
          </div>

          <div className="space-y-6">
            <section
              aria-labelledby="contact-details-heading"
              className="rounded-card border border-border bg-surface-alt p-6"
            >
              <h2
                id="contact-details-heading"
                className="text-base font-semibold text-ink-900"
              >
                {t("contact.detailsHeading")}
              </h2>
              <dl className="mt-4 space-y-4 text-sm">
                <div className="flex gap-2">
                  <dt className="visually-hidden">{t("footer.phoneLabel")}</dt>
                  <Phone
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted"
                  />
                  <dd className="flex flex-col">
                    {site.contact.phones.map((phone) => (
                      <a
                        key={phone}
                        href={`tel:${phone.replace(/[^+\d]/g, "")}`}
                        className="inline-flex min-h-6 items-center text-ink-700 underline underline-offset-4"
                      >
                        {phone}
                      </a>
                    ))}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="visually-hidden">{t("footer.emailLabel")}</dt>
                  <Mail
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted"
                  />
                  <dd className="flex flex-col">
                    {site.contact.emails.map((email) => (
                      <a
                        key={email}
                        href={`mailto:${email}`}
                        className="inline-flex min-h-6 items-center text-ink-700 underline underline-offset-4"
                      >
                        {email}
                      </a>
                    ))}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="visually-hidden">
                    {t("footer.addressLabel")}
                  </dt>
                  <MapPin
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-muted"
                  />
                  <dd className="text-body">
                    <address className="not-italic">
                      {site.contact.address.street}
                      <br />
                      {site.contact.address.city}
                      <br />
                      {site.contact.address.region}
                      <br />
                      {site.contact.address.country}
                    </address>
                  </dd>
                </div>
              </dl>
            </section>

            <section
              aria-labelledby="contact-departments-heading"
              className="rounded-card border border-border bg-surface-alt p-6"
            >
              <h2
                id="contact-departments-heading"
                className="text-base font-semibold text-ink-900"
              >
                {t("contact.departmentsHeading")}
              </h2>
              <p className="mt-2 text-sm text-body">
                {t("contact.departmentsBody")}
              </p>
              <ul className="mt-4 space-y-3 text-sm">
                {DEPARTMENTS.map((department) => (
                  <li key={department.slug} className="flex flex-col">
                    <span className="text-muted">{t(department.labelKey)}</span>
                    <a
                      href={`mailto:${DEPARTMENT_EMAILS[department.slug]}`}
                      className="inline-flex min-h-6 items-center text-ink-700 underline underline-offset-4"
                    >
                      {DEPARTMENT_EMAILS[department.slug]}
                    </a>
                    {department.slug === "real-estate" ? (
                      <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-body">
                        {REAL_ESTATE_AGENT_PHONES.map((phone) => (
                          <a
                            key={phone.tel}
                            href={`tel:${phone.tel}`}
                            className="inline-flex min-h-6 items-center underline underline-offset-4"
                          >
                            {phone.label}
                          </a>
                        ))}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>

            <section
              aria-labelledby="contact-hours-heading"
              className="rounded-card border border-border bg-surface-alt p-6"
            >
              <h2
                id="contact-hours-heading"
                className="text-base font-semibold text-ink-900"
              >
                {t("contact.officeHoursHeading")}
              </h2>
              <p className="mt-2 text-sm text-body">
                {t("contact.officeHoursBody")}
              </p>
            </section>

            <section
              aria-labelledby="contact-office-heading"
              className="rounded-card border border-border bg-surface-alt p-6"
            >
              <h2
                id="contact-office-heading"
                className="text-base font-semibold text-ink-900"
              >
                {t("contact.mapHeading")}
              </h2>
              <p className="mt-2 text-sm text-body">{t("contact.mapNote")}</p>
            </section>
          </div>
        </div>
      </SectionBand>
    </>
  );
}
