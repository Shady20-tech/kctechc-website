import { describe, expect, it } from "vitest";

import { resolvePostAuthPath } from "@/lib/auth/post-auth";

describe("resolvePostAuthPath", () => {
  it("sends a social customer straight to the localized account hub", () => {
    expect(resolvePostAuthPath("fr", { role: "customer" })).toBe("/fr/account");
  });

  it("sends staff to the non-localized console", () => {
    expect(resolvePostAuthPath("fr", { role: "super_admin" })).toBe("/admin");
  });

  it("treats a missing profile as a customer rather than an onboarding gate", () => {
    expect(resolvePostAuthPath("en", null)).toBe("/en/account");
  });

  it("falls back to the customer landing for an unknown role", () => {
    expect(resolvePostAuthPath("en", { role: "not-a-role" })).toBe(
      "/en/account",
    );
  });
});

describe("social sign-in no longer gates on onboarding", () => {
  it("does not send any callback branch to the retired onboarding form", async () => {
    const { readFileSync } = await import("node:fs");
    const callback = readFileSync("src/app/auth/callback/route.ts", "utf8");
    expect(callback).not.toContain("/account/onboarding");
    expect(callback).toContain('select("role")');
  });

  it("keeps the old onboarding URL as a redirect to the account hub", async () => {
    const { readFileSync } = await import("node:fs");
    const page = readFileSync(
      "src/app/(site)/[locale]/account/onboarding/page.tsx",
      "utf8",
    );
    expect(page).not.toContain("OAuthOnboardingForm");
    expect(page).toContain("redirect(accountPath)");
  });
});
