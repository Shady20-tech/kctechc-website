import { describe, expect, it } from "vitest";

import {
  RELATED_PRODUCT_LIMIT,
  pickRelatedProducts,
} from "@/lib/store/related";
import type { LocalizedProduct } from "@/lib/store/types";

function product(id: string, categorySlug = "solar"): LocalizedProduct {
  return {
    id,
    categorySlug,
    departmentSlug: "electrical-services",
    slug: id,
    sku: id,
    productReference: id,
    title: id,
    shortDescription: "",
    description: "",
    specifications: [],
    priceMinor: 1000,
    currency: "XAF",
    stock: 1,
    availability: "in_stock",
    condition: "new",
    images: [],
    hasFallback: false,
    seo: {},
  };
}

describe("pickRelatedProducts", () => {
  it("never includes the product being viewed", () => {
    const picked = pickRelatedProducts({
      othersInCategory: [product("a"), product("b")],
      catalogue: [product("self"), product("c", "batteries")],
      excludeId: "self",
    });

    expect(picked.map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  });

  it("puts same-category items before the rest of the department", () => {
    const picked = pickRelatedProducts({
      othersInCategory: [product("a"), product("b")],
      catalogue: [product("a"), product("x", "inverters"), product("b")],
      excludeId: "self",
    });

    // `catalogue` repeats the category matches; the dedupe keeps one of each.
    expect(picked.map((entry) => entry.id)).toEqual(["a", "b", "x"]);
  });

  it("caps the row at the limit", () => {
    const many = Array.from({ length: 10 }, (_, index) => product(`p${index}`));
    const picked = pickRelatedProducts({
      othersInCategory: many,
      excludeId: "self",
    });

    expect(picked).toHaveLength(RELATED_PRODUCT_LIMIT);
  });

  it("returns nothing when the catalogue holds only this product", () => {
    expect(
      pickRelatedProducts({
        othersInCategory: [],
        catalogue: [product("self")],
        excludeId: "self",
      }),
    ).toEqual([]);
  });
});
