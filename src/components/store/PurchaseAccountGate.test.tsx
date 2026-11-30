import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The purchase controls when there is no account.
 *
 * A cart belongs to an account, so a visitor without one must be offered a way
 * in rather than a button whose only possible answer is `unauthenticated`. The
 * account store reports `null` until `/api/account/summary` answers, and that
 * distinction is the point of these assertions:
 *
 *   - the signed-out state replaces the control with a sign-in link that returns
 *     to the page the visitor was on;
 *   - the unknown state (server render and first client render) still renders
 *     the real control, so a signed-in visitor never sees a sign-in prompt flash.
 */

const pathname = vi.fn(() => "/en/digital-marketing/store/laptops/thinkpad-x1");
vi.mock("next/navigation", () => ({
  usePathname: () => pathname(),
}));

const summary = vi.fn<() => { signedIn: boolean } | null>(() => null);
vi.mock("@/lib/hooks/use-account-summary", () => ({
  useAccountSummary: () => summary(),
}));

const addToCart = vi.fn();
vi.mock("@/lib/store/cart-actions", () => ({
  addToCartAction: (...args: unknown[]) => addToCart(...args),
}));

vi.mock("@/lib/hooks/use-cart-summary", () => ({
  setCartSummary: vi.fn(),
}));

beforeEach(() => {
  summary.mockReturnValue(null);
  pathname.mockReturnValue("/en/digital-marketing/store/laptops/thinkpad-x1");
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("SignInToBuy", () => {
  it("links to sign-in with the current page as the return path", async () => {
    const { SignInToBuy } = await import("@/components/store/SignInToBuy");
    render(<SignInToBuy locale="en" next="/en/contact?department=digital-marketing" />);

    const link = screen.getByRole("link", { name: "Sign in to buy" });
    expect(link).toHaveAttribute(
      "href",
      "/en/login?next=%2Fen%2Fcontact%3Fdepartment%3Ddigital-marketing",
    );
    expect(screen.getByText(/account is required/i)).toBeInTheDocument();
  });

  it("translates the label for the French site", async () => {
    const { SignInToBuy } = await import("@/components/store/SignInToBuy");
    render(<SignInToBuy locale="fr" next="/fr" />);

    expect(
      screen.getByRole("link", { name: "Connectez-vous pour acheter" }),
    ).toHaveAttribute("href", "/fr/login?next=%2Ffr");
  });
});

describe("AddToCartButton", () => {
  it("offers sign-in instead of a cart button once the visitor is known to be signed out", async () => {
    summary.mockReturnValue({ signedIn: false });
    const { AddToCartButton } = await import(
      "@/components/store/AddToCartButton"
    );
    render(
      <AddToCartButton
        productId="11111111-1111-4111-8111-111111111111"
        locale="en"
      />,
    );

    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: "Sign in to buy" }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: /add to cart/i })).toBeNull();
    // Nothing is posted: the visitor cannot reach the action from this state.
    expect(addToCart).not.toHaveBeenCalled();
  });

  it("renders the real control while the session is still unknown", async () => {
    const { AddToCartButton } = await import(
      "@/components/store/AddToCartButton"
    );
    render(
      <AddToCartButton
        productId="11111111-1111-4111-8111-111111111111"
        locale="en"
      />,
    );

    expect(
      screen.getByRole("button", { name: /add to cart/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Sign in to buy" })).toBeNull();
  });
});

describe("PackageCartControls", () => {
  it("keeps the request-information path beside the sign-in link", async () => {
    summary.mockReturnValue({ signedIn: false });
    const { PackageCartControls } = await import(
      "@/components/solar/PackageCartControls"
    );
    render(
      <PackageCartControls
        productId="11111111-1111-4111-8111-111111111111"
        packageSlug="solar-home-3kw"
        packageSku="KC-SOLAR-3KW"
        locale="en"
        requestHref="/en/contact?department=electrical-services&package=solar-home-3kw"
      />,
    );

    await waitFor(() =>
      expect(
        screen.getByRole("link", { name: "Sign in to buy" }),
      ).toBeInTheDocument(),
    );
    // Asking about a package is still a route forward for a visitor who has not
    // signed up yet; the contact page explains what an enquiry needs.
    expect(
      screen.getByRole("link", { name: "Request info" }),
    ).toHaveAttribute(
      "href",
      "/en/contact?department=electrical-services&package=solar-home-3kw",
    );
  });
});
