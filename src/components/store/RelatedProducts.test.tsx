import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/en/electrical-services/store/solar/solar-kit",
}));

vi.mock("@/lib/hooks/use-favorite-ids", () => ({
  useFavoriteIds: () => null,
  requestFavoriteSummary: vi.fn(),
}));

vi.mock("@/lib/hooks/use-account-summary", () => ({
  useAccountSummary: () => null,
}));

vi.mock("@/lib/hooks/use-cart-summary", () => ({
  setCartSummary: vi.fn(),
}));

vi.mock("@/lib/store/cart-actions", () => ({
  addToCartAction: vi.fn(),
}));

import { RelatedProducts } from "@/components/store/RelatedProducts";
import { createTranslator } from "@/lib/i18n/translator";
import type { LocalizedProduct } from "@/lib/store/types";

const t = createTranslator("en").t;

function product(
  slug: string,
  title: string,
  overrides: Partial<LocalizedProduct> = {},
): LocalizedProduct {
  return {
    id: `11111111-1111-4111-8111-${slug.padEnd(12, "0")}`,
    categorySlug: "solar",
    departmentSlug: "electrical-services",
    slug,
    sku: `KC-SOLAR-${slug}`,
    productReference: `KC-SOLAR-${slug}`,
    title,
    shortDescription: "A solar kit.",
    description: "A solar kit.",
    specifications: [],
    priceMinor: 100000,
    currency: "XAF",
    stock: 3,
    availability: "in_stock",
    condition: "new",
    images: [],
    hasFallback: false,
    seo: {},
    ...overrides,
  };
}

const props = {
  categoryName: "Solar",
  categoryHref: "/en/electrical-services/store/solar",
  locale: "en" as const,
  t,
};

describe("RelatedProducts", () => {
  it("renders the other products as cards, not as a list of titles", () => {
    render(
      <RelatedProducts
        {...props}
        products={[product("a", "Solar panel"), product("b", "Solar battery")]}
      />,
    );

    expect(
      screen.getByRole("heading", { name: t("store.product.relatedHeading") }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Solar panel/ })).toHaveAttribute(
      "href",
      "/en/electrical-services/store/solar/a",
    );
    expect(screen.getByRole("link", { name: /Solar battery/ })).toHaveAttribute(
      "href",
      "/en/electrical-services/store/solar/b",
    );
  });

  it("offers a see-all control that names the category", () => {
    render(<RelatedProducts {...props} products={[product("a", "Panel")]} />);

    expect(
      screen.getByRole("link", {
        name: t("store.product.relatedSeeAll", { category: "Solar" }),
      }),
    ).toHaveAttribute("href", "/en/electrical-services/store/solar");
  });

  it("renders nothing when the category holds no other product", () => {
    const { container } = render(<RelatedProducts {...props} products={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
