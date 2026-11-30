"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, ShoppingCart } from "lucide-react";
import { SignInToBuy } from "@/components/store/SignInToBuy";
import { Button } from "@/components/ui/Button";
import { useAccountSummary } from "@/lib/hooks/use-account-summary";
import { setCartSummary } from "@/lib/hooks/use-cart-summary";
import type { Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import { storePathFor } from "@/lib/config/navigation";
import { addToCartAction } from "@/lib/store/cart-actions";
import { cartErrorMessage } from "@/lib/store/cart-error-messages";

/**
 * Add-to-cart and request-info controls for one solar package.
 *
 * The package is a real store product (seeded under the Electrical Services
 * department), so adding it to the cart goes through the same Server Action the
 * store uses: the price is re-read from the database and never taken from the
 * request. The product id is resolved server-side from the package, so this
 * component cannot be used to add an arbitrary product.
 *
 * When no product row exists (a deployment whose catalogue has not been seeded,
 * or one where the row was removed), the control does not pretend to work: it
 * hides the cart button and offers the request-info path instead, which stores an
 * inquiry rather than a phantom order. The SKU travels with the request as well,
 * so a stale product id can never make a real product look unavailable.
 *
 * The confirmation is announced through a live region so a screen-reader user
 * learns the package was added without the layout moving.
 *
 * **The cart button is only rendered for an account.** A cart belongs to one, and
 * the account store reports `null` until `/api/account/summary` answers, so the
 * control renders nothing in that state rather than flashing a button a visitor
 * without an account cannot use. A visitor known to be signed out is offered the
 * sign-in link instead, beside the request-info path, which stays available to
 * everyone because asking about a package is an enquiry rather than a purchase.
 * The action refuses an anonymous caller regardless.
 */
export function PackageCartControls({
  productId,
  packageSlug,
  packageSku,
  locale,
  requestHref,
}: {
  productId: string | null;
  packageSlug: string;
  packageSku: string;
  locale: Locale;
  requestHref: string;
}) {
  const t = createTranslator(locale).t;
  const pathname = usePathname();
  const summary = useAccountSummary(locale, pathname);
  const [pending, startTransition] = useTransition();
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const defaultCartHref = `/${locale}${storePathFor("electrical-services")}/cart`;
  // The action answers with the cart path for the department the product belongs
  // to, which is authoritative; this fallback only covers the pre-add render.
  const [cartHref, setCartHref] = useState(defaultCartHref);

  // The request-information path stays available: asking about a package is an
  // enquiry, and the contact page explains what an enquiry now needs.
  const requestLink = (
    <Link
      href={requestHref}
      className="inline-flex items-center justify-center gap-2 rounded-control border border-ink-900 px-6 py-3 text-base font-semibold text-ink-900 transition-soft hover:bg-ink-900 hover:text-white"
    >
      {t("solarPackages.labels.requestInfo")}
    </Link>
  );

  if (summary && !summary.signedIn) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <SignInToBuy locale={locale} next={pathname} />
        {requestLink}
      </div>
    );
  }

  const signedIn = summary?.signedIn === true;

  return (
    <div className="flex flex-wrap items-center gap-3">
      {signedIn && productId ? (
        <Button
          type="button"
          variant="accent"
          size="lg"
          disabled={pending}
          onClick={() => {
            setError(null);
            startTransition(async () => {
              const result = await addToCartAction({
                productId,
                sku: packageSku,
                quantity: 1,
                locale,
              });
              if (result.ok) {
                setAdded(true);
                setCartHref(result.href);
                // Publish the href too, so the header cart icon points at this
                // department's cart before its own summary fetch resolves.
                setCartSummary({
                  itemCount: result.itemCount,
                  href: result.href,
                });
              } else setError(cartErrorMessage(result.error, t));
            });
          }}
        >
          {added ? (
            <>
              <Check aria-hidden="true" className="h-4 w-4" />
              {t("solarPackages.labels.addedToCart")}
            </>
          ) : (
            <>
              <ShoppingCart aria-hidden="true" className="h-4 w-4" />
              {pending
                ? t("solarPackages.labels.addingToCart")
                : t("solarPackages.labels.addToCart")}
            </>
          )}
        </Button>
      ) : null}

      <Link
        href={requestHref}
        className="inline-flex items-center justify-center gap-2 rounded-control border border-ink-900 px-6 py-3 text-base font-semibold text-ink-900 transition-soft hover:bg-ink-900 hover:text-white"
      >
        {t("solarPackages.labels.requestInfo")}
      </Link>

      {/* Announced to assistive technology without moving focus. */}
      <p
        aria-live="polite"
        className="visually-hidden"
        data-package={packageSlug}
      >
        {added ? t("solarPackages.labels.addedToCart") : ""}
      </p>

      {added ? (
        <Link
          href={cartHref}
          className="text-sm font-semibold text-dept-accent underline underline-offset-4"
        >
          {t("store.cart.checkout")}
        </Link>
      ) : null}

      {error ? (
        <p role="alert" className="w-full text-sm text-red-800">
          {error}
        </p>
      ) : null}
    </div>
  );
}
