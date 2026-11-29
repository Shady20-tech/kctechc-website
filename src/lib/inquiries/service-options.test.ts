import { describe, expect, it } from "vitest";

import { SOLAR_PACKAGES } from "@/lib/content/solar-packages";
import {
  isServiceOption,
  solarPackageOptions,
  type ServiceOption,
} from "./service-options";

/**
 * The contact form's selector data.
 *
 * Electrical Services offers its services and its solar packages in one
 * dropdown, because both are what visitors contact that department about. A
 * package is not a `services` row, so it is tagged `kind: "package"` and the
 * action stores it in `inquiries.package_id` instead of `service_id`.
 */
describe("solarPackageOptions", () => {
  it("turns every bundled package into a package option", () => {
    const options = solarPackageOptions(SOLAR_PACKAGES, (id) => `label:${id}`);

    expect(options).toHaveLength(SOLAR_PACKAGES.length);
    for (const [index, pkg] of SOLAR_PACKAGES.entries()) {
      expect(options[index]).toEqual({
        slug: pkg.id,
        label: `label:${pkg.id}`,
        kind: "package",
      });
    }
  });

  it("keeps the package id as the submitted value", () => {
    const options = solarPackageOptions(SOLAR_PACKAGES, (id) => id);

    // The value is what `findSolarPackage` resolves on the server, so it must be
    // the bundled id and not a SKU, a product id or a localized slug.
    expect(options.map((option) => option.slug)).toContain("home-3kva");
    expect(options.map((option) => option.slug)).not.toContain(
      "KC-SOLAR-HOME-3KVA",
    );
  });
});

describe("isServiceOption", () => {
  const options: ServiceOption[] = [
    {
      slug: "solar-energy-systems",
      label: "Solar energy systems",
      kind: "service",
    },
    { slug: "starter-500", label: "Starter 500", kind: "package" },
  ];

  it("accepts a value the department offers", () => {
    expect(isServiceOption(options, "starter-500")).toBe(true);
  });

  it("rejects a value from another department or a stale link", () => {
    expect(isServiceOption(options, "paid-advertising")).toBe(false);
    expect(isServiceOption(options, "")).toBe(false);
    expect(isServiceOption([], "starter-500")).toBe(false);
  });
});
