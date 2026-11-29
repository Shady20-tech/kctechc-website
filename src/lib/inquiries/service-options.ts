import type { DepartmentSlug } from "@/lib/config/site";
import type { SolarPackage } from "@/lib/content/solar-packages";

/**
 * The choices offered by the contact form's service selector.
 *
 * A service belongs to one department, so the selector must be rebuilt whenever
 * the department changes. The page therefore loads the options for *every*
 * department and passes them to the client, which picks the right list. That is
 * what makes choosing a department in the form filter the services, rather than
 * only a `?department=` link doing it.
 *
 * Electrical Services also sells the SAKO solar packages, so those appear beside
 * its services under their own group. A package id is stored as `package_id` on
 * the inquiry (see `submitInquiry`), never as a `service_id` — they are different
 * entities and a package has no `services` row.
 */
export type ServiceOptionKind = "service" | "package";

export type ServiceOption = {
  /** A service slug, or a bundled solar package id. Both are URL-safe slugs. */
  slug: string;
  label: string;
  kind: ServiceOptionKind;
};

export type ServiceOptionsByDepartment = Record<
  DepartmentSlug,
  readonly ServiceOption[]
>;

/** Build the package half of the Electrical Services selector. */
export function solarPackageOptions(
  packages: readonly SolarPackage[],
  labelFor: (id: string) => string,
): ServiceOption[] {
  return packages.map((pkg) => ({
    slug: pkg.id,
    label: labelFor(pkg.id),
    kind: "package",
  }));
}

/**
 * Whether a value can be pre-selected for a department.
 *
 * Used by the contact page so a stale `?service=` link cannot put a value in the
 * form that the chosen department does not offer.
 */
export function isServiceOption(
  options: readonly ServiceOption[],
  slug: string,
): boolean {
  return options.some((option) => option.slug === slug);
}
