import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  push,
  refresh,
  requestFavoriteSummary,
  setFavoriteSaved,
  favoriteIds,
  toggleFavoriteAction,
} = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  requestFavoriteSummary: vi.fn(),
  setFavoriteSaved: vi.fn(),
  favoriteIds: { current: null as ReadonlySet<string> | null },
  toggleFavoriteAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

vi.mock("@/lib/hooks/use-favorite-ids", () => ({
  useFavoriteIds: () => favoriteIds.current,
  requestFavoriteSummary,
  setFavoriteSaved,
}));

vi.mock("@/lib/favorites/actions", () => ({ toggleFavoriteAction }));

import { FavoriteButton } from "@/components/favorites/FavoriteButton";
import { createTranslator } from "@/lib/i18n/translator";

const t = createTranslator("en").t;

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  requestFavoriteSummary.mockReset();
  setFavoriteSaved.mockReset();
  toggleFavoriteAction.mockReset();
  favoriteIds.current = null;
});

describe("FavoriteButton", () => {
  it("fills the heart after a successful toggle", async () => {
    toggleFavoriteAction.mockResolvedValue({ status: "ok", saved: true });
    render(
      <FavoriteButton
        locale="en"
        entityType="product"
        entityId="product-1"
        returnPath="/en/electrical-services/store/solar/solar-kit"
        title="Solar kit"
      />,
    );

    const button = screen.getByRole("button", {
      name: t("favorites.add", { title: "Solar kit" }),
    });
    expect(button).toHaveAttribute("aria-pressed", "false");

    fireEvent.submit(button.closest("form")!);

    await waitFor(() =>
      expect(toggleFavoriteAction).toHaveBeenCalledWith("product", "product-1"),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: t("favorites.remove", { title: "Solar kit" }),
        }),
      ).toHaveAttribute("aria-pressed", "true"),
    );
    // The id is committed to the shared store before the route is refreshed, so
    // the filled heart survives the re-render that would otherwise fall back to
    // the summary fetched before the write.
    expect(setFavoriteSaved).toHaveBeenCalledWith("product", "product-1", true);
    expect(setFavoriteSaved.mock.invocationCallOrder[0]).toBeLessThan(
      refresh.mock.invocationCallOrder[0]!,
    );
    expect(requestFavoriteSummary).toHaveBeenCalledWith(true);
    expect(refresh).toHaveBeenCalled();
  });

  it("keeps the heart filled from the store after a re-render", () => {
    // What a remount after `router.refresh()` sees: the server default is false,
    // but the store already holds the id written by the toggle.
    favoriteIds.current = new Set(["insight-1"]);
    render(
      <FavoriteButton
        locale="en"
        entityType="insight"
        entityId="insight-1"
        defaultSaved={false}
        returnPath="/en/insights/article"
        title="Article"
      />,
    );

    expect(
      screen.getByRole("button", {
        name: t("favorites.remove", { title: "Article" }),
      }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector(".lucide-heart")).toHaveClass(
      "text-yellow-400",
    );
  });

  it("removes the id from the store when the heart is emptied", async () => {
    toggleFavoriteAction.mockResolvedValue({ status: "ok", saved: false });
    favoriteIds.current = new Set(["insight-1"]);
    render(
      <FavoriteButton
        locale="en"
        entityType="insight"
        entityId="insight-1"
        returnPath="/en/insights/article"
        title="Article"
      />,
    );

    fireEvent.submit(
      screen
        .getByRole("button", {
          name: t("favorites.remove", { title: "Article" }),
        })
        .closest("form")!,
    );

    await waitFor(() =>
      expect(setFavoriteSaved).toHaveBeenCalledWith(
        "insight",
        "insight-1",
        false,
      ),
    );
  });

  it("renders the saved heart in yellow and the unsaved heart in white", () => {
    const { rerender } = render(
      <FavoriteButton
        locale="en"
        entityType="product"
        entityId="product-1"
        returnPath="/en/store"
        title="Solar kit"
      />,
    );

    expect(document.querySelector(".lucide-heart")).toHaveClass("text-white");
    expect(document.querySelector(".lucide-heart")).not.toHaveClass(
      "text-yellow-400",
    );

    rerender(
      <FavoriteButton
        locale="en"
        entityType="product"
        entityId="product-1"
        defaultSaved
        returnPath="/en/store"
        title="Solar kit"
      />,
    );

    expect(document.querySelector(".lucide-heart")).toHaveClass(
      "text-yellow-400",
    );
    expect(document.querySelector(".lucide-heart")).toHaveClass(
      "fill-yellow-400",
    );
  });

  it("uses the saved state supplied by the server", () => {
    render(
      <FavoriteButton
        locale="en"
        entityType="listing"
        entityId="listing-1"
        defaultSaved
        returnPath="/en/real-estate/listings/listing-1"
        title="Villa"
      />,
    );
    expect(
      screen.getByRole("button", {
        name: t("favorites.remove", { title: "Villa" }),
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("uses the browser summary when no server default is supplied", () => {
    favoriteIds.current = new Set(["product-1"]);
    render(
      <FavoriteButton
        locale="en"
        entityType="product"
        entityId="product-1"
        returnPath="/en/electrical-services/store/solar/solar-kit"
        title="Solar kit"
      />,
    );
    expect(
      screen.getByRole("button", {
        name: t("favorites.remove", { title: "Solar kit" }),
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("sends a signed-out visitor to sign in with the current page", async () => {
    toggleFavoriteAction.mockResolvedValue({ status: "unauthenticated" });
    render(
      <FavoriteButton
        locale="en"
        entityType="insight"
        entityId="insight-1"
        returnPath="/en/insights/article"
        title="Article"
      />,
    );

    fireEvent.submit(
      screen
        .getByRole("button", {
          name: t("favorites.add", { title: "Article" }),
        })
        .closest("form")!,
    );

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        "/login?next=%2Fen%2Finsights%2Farticle",
      ),
    );
  });

  it("rolls back and announces a failure", async () => {
    toggleFavoriteAction.mockResolvedValue({ status: "error" });
    render(
      <FavoriteButton
        locale="en"
        entityType="product"
        entityId="product-1"
        returnPath="/en/electrical-services/store/solar/solar-kit"
        title="Solar kit"
      />,
    );

    fireEvent.submit(
      screen
        .getByRole("button", {
          name: t("favorites.add", { title: "Solar kit" }),
        })
        .closest("form")!,
    );

    // Visible, not only announced: a heart that quietly empties again looks like
    // a broken control, so the refusal has to say something on screen.
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        t("favorites.errors.error"),
      ),
    );
    expect(screen.getByRole("status")).not.toHaveClass("visually-hidden");
    expect(
      screen.getByRole("button", {
        name: t("favorites.add", { title: "Solar kit" }),
      }),
    ).toHaveAttribute("aria-pressed", "false");
  });
});
