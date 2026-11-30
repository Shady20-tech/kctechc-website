import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The purchase controls when there is no account.
 *
 * A cart belongs to an account, so the add-to-cart control is rendered **only**
 * for an account. The account store reports `null` until
 * `/api/account/summary` answers, and that distinction is the point of these
 * assertions:
 *
 *   - the unknown state renders nothing, because the public pages are prerendered
 *     without a session and a button in that markup would be shown to every
 *     visitor, including one who cannot use it;
 *   - the signed-out state offers a sign-in link on a product page, and nothing at
 *     all on a card (`signedOutFallback="none"`);
 *   - the signed-in state renders the button.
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
    render(
      <SignInToBuy
        locale="en"
        next="/en/contact?department=digital-marketing"
      />,
    );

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
    const { AddToCartButton } =
      await import("@/components/store/AddToCartButton");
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

  it("renders nothing while the session is still unknown", async () => {
    // The prerendered HTML is anonymous. A button here would be seen by every
    // visitor before the account store answers — including one who cannot buy.
    const { AddToCartButton } =
      await import("@/components/store/AddToCartButton");
    render(
      <AddToCartButton
        productId="11111111-1111-4111-8111-111111111111"
        locale="en"
      />,
    );

    expect(screen.queryByRole("button", { name: /add to cart/i })).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in to buy" })).toBeNull();
  });

  it("renders the control for a signed-in visitor", async () => {
    summary.mockReturnValue({ signedIn: true });
    const { AddToCartButton } =
      await import("@/components/store/AddToCartButton");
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

  it("renders nothing at all for a signed-out visitor on a card", async () => {
    summary.mockReturnValue({ signedIn: false });
    const { AddToCartButton } =
      await import("@/components/store/AddToCartButton");
    render(
      <AddToCartButton
        productId="11111111-1111-4111-8111-111111111111"
        locale="en"
        size="sm"
        fullWidth
        signedOutFallback="none"
      />,
    );

    expect(screen.queryByRole("button", { name: /add to cart/i })).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in to buy" })).toBeNull();
    expect(document.body.textContent).toBe("");
  });
});

describe("PackageCartControls", () => {
  it("offers no cart button while the session is still unknown", async () => {
    const { PackageCartControls } =
      await import("@/components/solar/PackageCartControls");
    render(
      <PackageCartControls
        productId="11111111-1111-4111-8111-111111111111"
        packageSlug="solar-home-3kw"
        packageSku="KC-SOLAR-3KW"
        locale="en"
        requestHref="/en/contact?department=electrical-services&package=solar-home-3kw"
      />,
    );

    expect(screen.queryByRole("button", { name: /add to cart/i })).toBeNull();
    // Asking about a package is an enquiry, so that route stays open.
    expect(screen.getByRole("link", { name: "Request info" })).toBeTruthy();
  });

  it("offers the cart button once the visitor is signed in", async () => {
    summary.mockReturnValue({ signedIn: true });
    const { PackageCartControls } =
      await import("@/components/solar/PackageCartControls");
    render(
      <PackageCartControls
        productId="11111111-1111-4111-8111-111111111111"
        packageSlug="solar-home-3kw"
        packageSku="KC-SOLAR-3KW"
        locale="en"
        requestHref="/en/contact?department=electrical-services&package=solar-home-3kw"
      />,
    );

    expect(
      screen.getByRole("button", { name: /add to cart/i }),
    ).toBeInTheDocument();
  });

  it("keeps the request-information path beside the sign-in link", async () => {
    summary.mockReturnValue({ signedIn: false });
    const { PackageCartControls } =
      await import("@/components/solar/PackageCartControls");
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
    // No cart button for a visitor without an account, on the package page too.
    expect(screen.queryByRole("button", { name: /add to cart/i })).toBeNull();
    // Asking about a package is still a route forward for a visitor who has not
    // signed up yet; the contact page explains what an enquiry needs.
    expect(screen.getByRole("link", { name: "Request info" })).toHaveAttribute(
      "href",
      "/en/contact?department=electrical-services&package=solar-home-3kw",
    );
  });
});
