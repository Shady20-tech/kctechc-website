import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { SOLAR_PACKAGES } from "@/lib/content/solar-packages";

/**
 * The solar package catalogue has two surfaces that must stay in step.
 *
 * The brochure pages are bundled data, and "Add to cart" needs a real product row
 * per package. When one of those rows disappears the page keeps advertising the
 * package and silently loses its cart control — which is what happened in
 * production to Home 3KVA. Migration 89 restores any missing row and refuses a
 * console delete/unpublish so it cannot happen again.
 *
 * This pins the migration against the bundled data: a package added to
 * `solar-packages.ts` without a seed row here would fail, and so would a repair
 * migration that lost one of the nine.
 */
const MIGRATION = readFileSync(
  join(
    process.cwd(),
    "supabase/migrations/20260101000089_restore_solar_package_products.sql",
  ),
  "utf8",
);

describe("restore-solar-package-products migration", () => {
  it("seeds every bundled package SKU", () => {
    for (const pkg of SOLAR_PACKAGES) {
      expect(MIGRATION, `${pkg.sku} is not seeded`).toContain(`'${pkg.sku}'`);
    }
  });

  it("seeds every bundled package slug", () => {
    for (const pkg of SOLAR_PACKAGES) {
      expect(MIGRATION, `${pkg.id} is not seeded`).toContain(`('${pkg.id}',`);
    }
  });

  it("only inserts a package that is actually missing", () => {
    expect(MIGRATION).toContain(
      "where not exists (\n  select 1 from public.products existing where existing.sku = p.sku\n)",
    );
  });

  it("gives a restored product its image before publishing it", () => {
    const media = MIGRATION.indexOf("insert into public.product_media");
    const publish = MIGRATION.indexOf(
      "set publish_state = 'published', published_at = now()",
    );

    expect(media).toBeGreaterThan(-1);
    expect(publish).toBeGreaterThan(media);
    expect(MIGRATION).toContain("and pr.publish_state = 'draft'");
  });

  it("fills an empty French placeholder without overwriting a translation", () => {
    expect(MIGRATION).toContain("where public.content_translations.value = ''");
    expect(MIGRATION).toContain(
      "and public.content_translations.state = 'pending'",
    );
    expect(MIGRATION).not.toMatch(
      /on conflict \([^)]*\) do update\s+set value = excluded.value\s+where true/,
    );
  });

  it("refuses a console delete or unpublish of a package product", () => {
    expect(MIGRATION).toContain(
      "create or replace function public.protect_published_package_product()",
    );
    expect(MIGRATION).toContain(
      "old.sku not like 'KC-SOLAR-%' or auth.uid() is null",
    );
    expect(MIGRATION).toContain("before delete on public.products");
    expect(MIGRATION).toContain(
      "before update of publish_state on public.products",
    );
    expect(MIGRATION).toContain(
      "revoke all on function public.protect_published_package_product() from public, anon, authenticated",
    );
  });

  it("asserts the whole catalogue is present, published and illustrated", () => {
    for (const pkg of SOLAR_PACKAGES) {
      // The self-check lists every SKU independently of the seed values, so a
      // typo in the seed block fails the migration instead of shipping.
      expect(MIGRATION.split(`('${pkg.sku}')`).length - 1).toBeGreaterThan(0);
    }
    expect(MIGRATION).toContain("solar package products missing");
    expect(MIGRATION).toContain("solar package products not published");
    expect(MIGRATION).toContain("solar package products without media");
  });
});
