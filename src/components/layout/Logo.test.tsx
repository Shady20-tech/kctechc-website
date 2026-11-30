import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Logo } from "@/components/layout/Logo";
import { SITE } from "@/lib/config/site";

/**
 * Corporate lockup.
 *
 * The lockup is on every page, so a broken accessible name reaches the whole
 * site. The invariant worth pinning is the one Lighthouse enforces: the accessible
 * name must contain every visible run of text inside the link, or a speech-input
 * user cannot refer to the control by what they can see.
 *
 * The name is deliberately derived from the content rather than an `aria-label`.
 * The wordmark is hidden below `sm` (the bar has no room for it beside the
 * language switcher, cart and menu trigger), so the name at phone widths comes
 * from an `sr-only` span carrying the legal name. An explicit label could not
 * cover both states, and deriving the name from the content is what keeps every
 * visible variant a substring of it.
 */

/**
 * The visible text runs inside the lockup, as the accessibility rules see them.
 * Leaf spans only: a wrapper's `textContent` is the concatenation of its children,
 * and the mobile and desktop title variants never appear together, so a container
 * would assert against a string no user ever sees.
 */
function visibleText(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll("span"))
    .filter((node) => node.querySelector("span") === null)
    .map((node) => node.textContent?.trim() ?? "")
    .filter((text) => text.length > 0);
}

describe("Logo", () => {
  it("has no aria-label, so the name comes from the content", () => {
    render(<Logo locale="en" />);
    // This is the fix, not an accident. An `aria-label` here reintroduces the
    // label-content-name-mismatch failure, because it cannot contain both
    // breakpoint variants at once.
    expect(screen.getByRole("link")).not.toHaveAttribute("aria-label");
  });

  it("contains every visible string in the computed name", () => {
    const { container } = render(<Logo locale="en" />);
    const name = screen.getByRole("link").textContent ?? "";

    for (const text of visibleText(container)) {
      expect(name).toContain(text);
    }
  });

  it("states the legal name, the short name and the locale", () => {
    render(<Logo locale="en" />);
    const link = screen.getByRole("link");

    expect(link).toHaveTextContent(SITE.legalName);
    expect(link).toHaveTextContent(SITE.shortName);
    expect(link).toHaveTextContent("EN");
  });

  it("keeps the accessible name at phone widths, where the wordmark is hidden", () => {
    // Below `sm` the lockup is the monogram alone — the wordmark used to paint
    // over the language link at 320-430px. The name must survive the visual
    // removal, so the sr-only span carries it and is itself hidden from
    // assistive technology from `sm` up, where the visible name takes over.
    const { container } = render(<Logo locale="en" />);
    const srOnly = Array.from(container.querySelectorAll("span")).find((node) =>
      node.className.includes("sr-only"),
    );
    expect(srOnly, "the phone-width accessible name is missing").toBeTruthy();
    expect(srOnly).toHaveTextContent(SITE.legalName);
    expect(srOnly?.className).toContain("sm:hidden");

    const wordmark = Array.from(container.querySelectorAll("span")).find(
      (node) => node.className.includes("sm:flex"),
    );
    expect(wordmark?.className, "the wordmark must not render below sm").toContain(
      "hidden",
    );
  });

  it("omits the subtitle when showMotto is false", () => {
    // The footer sets this: the lockup sits above the motto already, so a
    // repeated `KC TECHNOLOGY · EN` line would be noise.
    const { container } = render(<Logo locale="en" showMotto={false} />);

    expect(container.textContent).not.toContain("· EN");
    expect(screen.getByRole("link")).not.toHaveTextContent("·");
  });

  it("still satisfies the name invariant with the subtitle hidden", () => {
    const { container } = render(<Logo locale="fr" showMotto={false} />);
    const name = screen.getByRole("link").textContent ?? "";
    for (const text of visibleText(container)) {
      expect(name).toContain(text);
    }
  });

  it("keeps the brand mark out of the accessibility tree", () => {
    render(<Logo locale="en" />);
    // alt="" plus aria-hidden on the wrapper: the lockup announces once, as text.
    const image = document.querySelector("img");
    expect(image).toHaveAttribute("alt", "");
    expect(image?.closest("span")).toHaveAttribute("aria-hidden", "true");
  });
});
