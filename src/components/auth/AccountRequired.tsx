import { LogIn, UserPlus } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import type { Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";

/**
 * The panel shown where a form would be, to a visitor without an account.
 *
 * Enquiries and orders are answered to an account, so the contact, quote and
 * property forms are replaced by this card rather than rendered and then refused.
 * The page keeps its heading, its contact details and its metadata — only the
 * form is withheld — so the surface stays crawlable and a visitor still finds the
 * phone number and address they came for.
 *
 * Both links carry the current path as `next`, which the sign-in route validates,
 * so the visitor lands back on the page whose form they were about to fill.
 *
 * This is a Server Component: it reads no browser state, and the session check
 * that decides whether to render it happens on the page.
 */
export function AccountRequired({
  locale,
  next,
  headingId,
  tone = "default",
}: {
  locale: Locale;
  /** Where to return after signing in — the page that wanted the form. */
  next: string;
  /** The id the surrounding section is labelled by, when it already has one. */
  headingId?: string;
  tone?: "default" | "alt";
}) {
  const t = createTranslator(locale).t;
  const signInHref = `/${locale}/login?next=${encodeURIComponent(next)}`;
  const signUpHref = `/${locale}/sign-up?next=${encodeURIComponent(next)}`;

  return (
    <div
      className={`rounded-card border border-border p-6 shadow-card sm:p-8 ${
        tone === "alt" ? "bg-surface-alt" : "bg-surface"
      }`}
    >
      <h2
        id={headingId}
        className="font-display text-xl font-bold tracking-tight text-ink-900"
      >
        {t("auth.accountRequired.heading")}
      </h2>
      <p className="mt-3 max-w-prose text-base leading-relaxed text-muted">
        {t("auth.accountRequired.body")}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <ButtonLink href={signInHref} variant="primary">
          <LogIn aria-hidden="true" className="h-4 w-4" />
          {t("auth.accountRequired.signIn")}
        </ButtonLink>
        <ButtonLink href={signUpHref} variant="secondary">
          <UserPlus aria-hidden="true" className="h-4 w-4" />
          {t("auth.accountRequired.createAccount")}
        </ButtonLink>
      </div>
      <p className="mt-4 text-sm text-muted">
        {t("auth.accountRequired.returnNote")}
      </p>
    </div>
  );
}
