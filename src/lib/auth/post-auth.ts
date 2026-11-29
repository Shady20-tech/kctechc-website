import { postSignInPathFor } from "@/lib/auth/redirects";
import { DEFAULT_ROLE, isAppRole } from "@/lib/auth/roles";
import type { Locale } from "@/lib/i18n/locales";

/**
 * The profile fact that decides where a freshly authenticated account goes.
 *
 * Kept as a plain shape rather than the full `Profile` so the callback route
 * (which reads the column directly) and the ID-token completion action (which
 * uses `getAuthState`) can share one rule without importing each other's types.
 */
export type PostAuthProfile = {
  role: string | null;
} | null;

/**
 * Where an authenticated account lands when it did not ask for a specific page.
 *
 * Every sign-in path lands on the same role-based destination: staff go to the
 * console, everyone else to the account hub. Social sign-in deliberately does not
 * collect a role or residency answer first — a new account is a customer, and the
 * account hub offers the membership application for anyone who later needs a
 * landlord or agent capability.
 *
 * Pure so `/auth/callback` (email links and Facebook) and
 * `completeOAuthSignInAction` (Google Identity Services) cannot drift.
 */
export function resolvePostAuthPath(
  locale: Locale,
  profile: PostAuthProfile,
): string {
  const role =
    profile?.role && isAppRole(profile.role) ? profile.role : DEFAULT_ROLE;
  return postSignInPathFor(role, locale);
}
