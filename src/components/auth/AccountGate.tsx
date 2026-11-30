"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AccountRequired } from "@/components/auth/AccountRequired";
import { useAccountSummary } from "@/lib/hooks/use-account-summary";
import type { Locale } from "@/lib/i18n/locales";

/**
 * Client-side counterpart of the server session check, for pages that must stay
 * statically prerendered.
 *
 * A listing detail page is prerendered from `generateStaticParams`, so reading
 * the session there with `cookies()` would turn the route dynamic at request
 * time — Next then refuses the static params and the page 500s. The session is
 * therefore read from `/api/account/summary` after hydration, the same split the
 * header's account control uses.
 *
 * `useAccountSummary` reports `null` until the answer arrives, so the form is
 * rendered in the server HTML and on the first client render; only a visitor the
 * endpoint reports as signed out sees the sign-in card replace it. The action
 * refuses an anonymous submission either way, so the worst case is a form that
 * is refused rather than a page that cannot render.
 */
export function AccountGate({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const summary = useAccountSummary(locale, pathname);

  if (summary?.signedIn === false) {
    return <AccountRequired locale={locale} next={pathname} />;
  }

  return <>{children}</>;
}
