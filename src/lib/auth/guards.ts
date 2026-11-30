import "server-only";

import { redirect } from "next/navigation";
import { getAuthState, type Profile } from "./session";
import { isAdminRole, type AppRole } from "./roles";

/**
 * Server-side authorization guards.
 *
 * Every protected route calls one of these. UI-level hiding is not a control:
 * RLS policies in Postgres are the real boundary, and these guards ensure a
 * request never reaches a query it is not entitled to run.
 */

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

/** Redirect anonymous visitors to sign-in, preserving where they were headed. */
export async function requireUser(returnTo: string): Promise<Profile> {
  const state = await getAuthState();

  if (state.status === "unconfigured") {
    redirect("/login?reason=unconfigured");
  }
  if (state.status !== "authenticated" || !state.profile) {
    redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  }
  if (!state.profile.isActive) {
    redirect("/admin/unauthorized?reason=inactive");
  }
  return state.profile;
}

/**
 * Page guard for a customer surface that needs an account but must still render
 * when the auth backend is not configured.
 *
 * `requireUser` sends an unconfigured deployment to `/login?reason=unconfigured`,
 * which is right for the console — a staff member needs to know their credentials
 * cannot work — and wrong for a shop. On a deployment without Supabase the cart
 * and checkout would bounce a shopper to a sign-in form that can never succeed;
 * they now render the page, whose loader reports the catalogue as unavailable.
 *
 * `null` therefore means "proceed without an account", not "authenticated".
 */
export async function requireCustomerOrRender(
  returnTo: string,
): Promise<Profile | null> {
  const state = await getAuthState();
  if (state.status === "unconfigured") return null;
  if (state.status !== "authenticated" || !state.profile) {
    redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  }
  if (!state.profile.isActive) {
    redirect("/admin/unauthorized?reason=inactive");
  }
  return state.profile;
}

/** Require any admin-capable role. */
export async function requireAdmin(returnTo: string): Promise<Profile> {
  const profile = await requireUser(returnTo);
  if (!isAdminRole(profile.role)) {
    redirect("/admin/unauthorized?reason=role");
  }
  return profile;
}

/** Require one of an explicit set of roles. */
export async function requireRole(
  allowed: readonly AppRole[],
  returnTo: string,
): Promise<Profile> {
  const profile = await requireUser(returnTo);
  if (!allowed.includes(profile.role)) {
    redirect("/admin/unauthorized?reason=role");
  }
  return profile;
}

/**
 * The signed-in account, or null.
 *
 * The non-redirecting counterpart of `requireUser`, for the two places a redirect
 * is the wrong answer: a Server Action that must return `unauthenticated` so the
 * form can offer a sign-in link, and a page that must stay indexable while its
 * form is replaced by that link. `getAuthState` is cached, so a page and the
 * action it posts to share one lookup per request.
 *
 * This is a convenience, never the boundary: cart rows are scoped by RLS and
 * order functions authorize with `auth.uid()`, so an action that forgot to call
 * this would still not be able to act as somebody else.
 */
export async function currentAccount(): Promise<{
  id: string;
  email: string | null;
  fullName: string | null;
} | null> {
  const state = await getAuthState();
  if (state.status !== "authenticated" || !state.profile) return null;
  return {
    id: state.profile.id,
    email: state.profile.email,
    fullName: state.profile.fullName,
  };
}

/**
 * Non-redirecting check for API routes and Server Actions, where a redirect
 * would be the wrong response shape.
 */
export async function assertRole(
  allowed: readonly AppRole[],
): Promise<Profile> {
  const state = await getAuthState();
  if (state.status !== "authenticated" || !state.profile) {
    throw new AuthorizationError("Authentication required");
  }
  if (!allowed.includes(state.profile.role)) {
    throw new AuthorizationError("Insufficient role");
  }
  return state.profile;
}
