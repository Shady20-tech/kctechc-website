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

// The card carries an add-to-cart island, which asks the account store whether
// there is a session. Mocked so the suite does not depend on a network answer.
const account = vi.fn<() => { signedIn: boolean } | null>(() => null);
vi.mock("@/lib/hooks/use-account-summary", () => ({
  useAccountSummary: () => account(),
}));

vi.mock("@/lib/hooks/use-cart-summary", () => ({
  setCartSummary: vi.fn(),
}));

vi.mock("@/lib/store/cart-actions", () => ({
  addToCartAction: vi.fn(),
}));

import { ProductCard } from "@/components/store/ProductCard";
import { createTranslator } from "@/lib/i18n/translator";
import type { LocalizedProduct } from "@/lib/store/types";

const t = createTranslator("en").t;

function product(overrides: Partial<LocalizedProduct> = {}): LocalizedProduct {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    categorySlug: "solar",
    departmentSlug: "electrical-services",
    slug: "solar-kit",
    sku: "KC-SOLAR-1",
    productReference: "KC-SOLAR-1",
    title: "Solar kit",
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

describe("ProductCard", () => {
  it("renders one product link and an independent save button", () => {
    render(
      <ul>
        <li>
          <ProductCard product={product()} locale="en" t={t} />
        </li>
      </ul>,
    );

    expect(screen.getByRole("link", { name: /Solar kit/ })).toHaveAttribute(
      "href",
      "/en/electrical-services/store/solar/solar-kit",
    );
    expect(
      screen.getByRole("button", {
        name: t("favorites.add", { title: "Solar kit" }),
      }),
    ).toBeInTheDocument();
  });

  it("carries add to cart on the card for a signed-in visitor", () => {
    account.mockReturnValue({ signedIn: true });
    render(
      <ul>
        <li>
          <ProductCard product={product()} locale="en" t={t} />
        </li>
      </ul>,
    );

    expect(
      screen.getByRole("button", { name: /add to cart/i }),
    ).toBeInTheDocument();
    account.mockReturnValue(null);
  });

  it("shows no purchase control at all to a visitor without an account", () => {
    // Neither the button nor the sign-in prompt: a card is one of many and has no
    // room for the explanation, and the store must not offer a purchase control
    // to someone who cannot complete one.
    account.mockReturnValue({ signedIn: false });
    render(
      <ul>
        <li>
          <ProductCard product={product()} locale="en" t={t} />
        </li>
      </ul>,
    );

    expect(screen.queryByRole("button", { name: /add to cart/i })).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in to buy" })).toBeNull();
    account.mockReturnValue(null);
  });

  it("shows no purchase control while the session is still unknown", () => {
    render(
      <ul>
        <li>
          <ProductCard product={product()} locale="en" t={t} />
        </li>
      </ul>,
    );

    expect(screen.queryByRole("button", { name: /add to cart/i })).toBeNull();
  });

  it("omits the purchase control for a product that cannot be bought", () => {
    account.mockReturnValue({ signedIn: true });
    render(
      <ul>
        <li>
          <ProductCard
            product={product({ stock: 0, availability: "out_of_stock" })}
            locale="en"
            t={t}
          />
        </li>
      </ul>,
    );

    expect(screen.queryByRole("button", { name: /add to cart/i })).toBeNull();
    account.mockReturnValue(null);
  });

  it("shows the saved heart when the caller supplies a favourite state", () => {
    render(
      <ul>
        <li>
          <ProductCard product={product()} locale="en" t={t} isFavorite />
        </li>
      </ul>,
    );
    expect(
      screen.getByRole("button", {
        name: t("favorites.remove", { title: "Solar kit" }),
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
