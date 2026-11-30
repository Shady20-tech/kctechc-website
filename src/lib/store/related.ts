import type { LocalizedProduct } from "@/lib/store/types";

/** How many other products the product page shows before the "see all" link. */
export const RELATED_PRODUCT_LIMIT = 6;

/**
 * The other products to show under a product page.
 *
 * Same-category items come first, because they are the closest alternative, and
 * the rest of the department's catalogue tops the row up when the category is
 * thin. A catalogue in which every product has its own category — the solar
 * packages are one example — would otherwise show nothing at all, and "other
 * products from this department" is still a true, useful answer.
 *
 * The current product is excluded by id, so a page never links to itself, and the
 * result is capped at `limit`. Pure, so the ordering is testable without a
 * database.
 */
export function pickRelatedProducts({
  othersInCategory,
  catalogue = [],
  excludeId,
  limit = RELATED_PRODUCT_LIMIT,
}: {
  othersInCategory: readonly LocalizedProduct[];
  catalogue?: readonly LocalizedProduct[];
  excludeId: string;
  limit?: number;
}): LocalizedProduct[] {
  const seen = new Set<string>([excludeId]);
  const picked: LocalizedProduct[] = [];

  for (const entry of [...othersInCategory, ...catalogue]) {
    if (picked.length >= limit) break;
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    picked.push(entry);
  }

  return picked;
}
