import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEPARTMENTS, type DepartmentSlug } from "@/lib/config/site";
import {
  DEPARTMENTS_WITH_STORE,
  departmentHasStore,
} from "@/lib/content/defaults";
import { NAV_PATHS, buildPrimaryNav } from "@/lib/config/navigation";
import { storePathFor } from "@/lib/config/redirects";
import { createTranslator } from "@/lib/i18n/translator";

/**
 * The store section serves the two departments that sell products.
 *
 * Digital Marketing and Electrical Services both hold a stocked catalogue, so
 * both have a storefront, a nav entry and a sitemap entry. Real Estate's
 * inventory is property listings, which have their own browse surface, so a store
 * there would be an empty shop — and the store routes must 404 rather than render
 * a catalogue that can never have anything in it.
 *
 * The predicate is asserted in both directions here because the failure modes are
 * opposite and equally quiet: a department left out of the list has a storefront
 * nobody can reach, and a department wrongly included advertises an empty shop.
 */

const ROOT = process.cwd();
const read = (relative: string) => readFileSync(join(ROOT, relative), "utf8");

const STORE_ROUTES = [
  "src/app/(site)/[locale]/[department]/store/page.tsx",
  "src/app/(site)/[locale]/[department]/store/[category]/page.tsx",
  "src/app/(site)/[locale]/[department]/store/[category]/[slug]/page.tsx",
  "src/app/(site)/[locale]/[department]/store/cart/page.tsx",
  "src/app/(site)/[locale]/[department]/store/checkout/page.tsx",
  "src/app/(site)/[locale]/[department]/store/orders/page.tsx",
  "src/app/(site)/[locale]/[department]/store/orders/[reference]/page.tsx",
];

describe("departmentHasStore", () => {
  it("opens a storefront for the departments that sell products", () => {
    expect(departmentHasStore("digital-marketing")).toBe(true);
    expect(departmentHasStore("electrical-services")).toBe(true);
  });

  it("does not give real estate a storefront", () => {
    // Real Estate sells nothing from a catalogue: its inventory is listings.
    expect(departmentHasStore("real-estate")).toBe(false);
  });

  it("only names departments that exist", () => {
    const known = new Set<DepartmentSlug>(DEPARTMENTS.map((d) => d.slug));
    for (const slug of DEPARTMENTS_WITH_STORE) {
      expect(known.has(slug)).toBe(true);
    }
  });
});

describe("store routes are scoped to departments with a catalogue", () => {
  it("guards every store route with the same predicate", () => {
    for (const path of STORE_ROUTES) {
      expect(read(path)).toContain("departmentHasStore(");
    }
  });

  it("prerenders only the storefronts that exist", () => {
    for (const path of [
      STORE_ROUTES[0]!,
      STORE_ROUTES[1]!,
      STORE_ROUTES[2]!,
    ]) {
      const source = read(path);
      // A `DEPARTMENTS.map` here would prerender `/en/real-estate/store`, which
      // the page then 404s — a static route that can only ever 404.
      expect(source).not.toMatch(
        /return DEPARTMENTS\.map\(\(department\) => \(\{ department: department\.slug \}\)\);/,
      );
      expect(source).toContain("departmentHasStore(department.slug)");
    }
  });
});

describe("the storefronts are advertised", () => {
  it("lists both store paths in NAV_PATHS, which the sitemap reads", () => {
    for (const slug of DEPARTMENTS_WITH_STORE) {
      expect(NAV_PATHS).toContain(storePathFor(slug));
    }
    expect(NAV_PATHS).not.toContain(storePathFor("real-estate"));
  });

  it("offers both storefronts in the primary nav", () => {
    const t = createTranslator("en").t;
    const store = buildPrimaryNav("en", t).find(
      (entry) => entry.kind === "menu" && entry.label === "Store",
    );
    if (store?.kind !== "menu") throw new Error("store menu missing");

    expect(store.items).toHaveLength(DEPARTMENTS_WITH_STORE.length);
    expect(store.items.map((item) => item.href)).toEqual([
      "/en/digital-marketing/store",
      "/en/electrical-services/store",
    ]);
  });

  it("links each department page at its own storefront", () => {
    const source = read("src/app/(site)/[locale]/[department]/page.tsx");
    expect(source).toContain("departmentHasStore(definition.slug)");
    expect(source).toContain("/store`");
  });
});
