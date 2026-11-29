import { notFound, redirect } from "next/navigation";

import { getAuthState } from "@/lib/auth/session";
import { isLocale, type Locale } from "@/lib/i18n/locales";

/**
 * Retired OAuth completion step.
 *
 * Social sign-in no longer asks for a role or residency declaration: the account
 * is provisioned as a customer and lands on the account hub, where membership
 * cards let the person apply for a landlord or agent capability when they need
 * one. This route stays as a redirect so old links and bookmarks do not show a
 * form whose answers no longer decide anything.
 */
export const dynamic = "force-dynamic";

export default async function OnboardingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const resolved: Locale = locale;
  const accountPath = `/${resolved}/account`;
  const returnTo = encodeURIComponent(accountPath);

  const state = await getAuthState();
  if (state.status === "unconfigured") {
    redirect(`/${resolved}/login?reason=unconfigured&next=${returnTo}`);
  }
  if (state.status !== "authenticated") {
    redirect(`/${resolved}/login?next=${returnTo}`);
  }

  redirect(accountPath);
}
