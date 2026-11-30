import { ButtonLink } from "@/components/ui/Button";
import type { Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";

/**
 * The control shown in place of "Add to cart" to a visitor without an account.
 *
 * A cart belongs to an account, so a signed-out visitor gets a sign-in link that
 * returns them to the page they were on rather than a button whose only possible
 * answer is `unauthenticated`. The link carries the current path as `next`, which
 * the sign-in route validates before redirecting.
 *
 * This is presentational and has no `"use client"` directive, so both the store
 * button and the package control can render it without a second client boundary.
 */
export function SignInToBuy({
  locale,
  next,
  className,
}: {
  locale: Locale;
  /** Where to return after signing in — the page that offered the purchase. */
  next: string;
  className?: string;
}) {
  const t = createTranslator(locale).t;
  const href = `/${locale}/login?next=${encodeURIComponent(next)}`;

  return (
    <div className={className}>
      <ButtonLink href={href} variant="primary" size="lg">
        {t("store.product.signInToBuy")}
      </ButtonLink>
      <p className="mt-2 text-sm text-muted">{t("store.product.signInHint")}</p>
    </div>
  );
}
