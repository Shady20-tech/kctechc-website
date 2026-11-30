"use client";

import { useState, useTransition } from "react";
import { Check, ShoppingCart } from "lucide-react";
import { usePathname } from "next/navigation";
import { SignInToBuy } from "@/components/store/SignInToBuy";
import { Button } from "@/components/ui/Button";
import { useAccountSummary } from "@/lib/hooks/use-account-summary";
import { setCartSummary } from "@/lib/hooks/use-cart-summary";
import type { Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import { addToCartAction } from "@/lib/store/cart-actions";
import { cartErrorMessage } from "@/lib/store/cart-error-messages";

/**
 * Add-to-cart control.
 *
 * A Client Component because the interaction is local: the button shows a
 * pending state and then a confirmation without navigating. The action itself
 * runs on the server, so the price is never taken from this component.
 *
 * The confirmation is announced through a live region rather than only changing
 * the button's appearance, so a screen-reader user learns the item was added.
 *
 * A cart belongs to an account, so a visitor the account store reports as signed
 * out is offered a sign-in link instead. That is a courtesy, not the control: the
 * action refuses an anonymous caller whatever this renders, and the store reports
 * `null` until `/api/account/summary` answers, so the server markup is the plain
 * button and no signed-in visitor sees a sign-in prompt flash.
 */
export function AddToCartButton({
  productId,
  productSlug,
  locale,
  disabled = false,
  disabledReason,
}: {
  productId: string;
  /**
   * The stable public slug. The action falls back to it when the baked product
   * id no longer resolves, so a reseeded catalogue cannot turn a visible product
   * into "unavailable".
   */
  productSlug?: string;
  locale: Locale;
  disabled?: boolean;
  disabledReason?: string;
}) {
  // Derived from the locale rather than received: a function cannot cross the
  // Server/Client boundary, and the translator is pure and isomorphic.
  const t = createTranslator(locale).t;
  const pathname = usePathname();
  const summary = useAccountSummary(locale, pathname);
  const [pending, startTransition] = useTransition();
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (summary?.signedIn === false) {
    return <SignInToBuy locale={locale} next={pathname} />;
  }

  if (disabled) {
    return (
      <p className="text-sm text-muted">
        {disabledReason ?? t("store.product.notPurchasable")}
      </p>
    );
  }

  return (
    <div>
      <Button
        type="button"
        variant="primary"
        size="lg"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await addToCartAction({
              productId,
              productSlug,
              quantity: 1,
              locale,
            });
            if (result.ok) {
              setAdded(true);
              // Update the header badge and its link immediately; the header was
              // rendered before this item was added and no navigation follows,
              // so without the href it would keep pointing at the default store
              // while the cart now lives under this product's department.
              setCartSummary({
                itemCount: result.itemCount,
                href: result.href,
              });
            } else {
              setError(cartErrorMessage(result.error, t));
            }
          });
        }}
      >
        {added ? (
          <>
            <Check aria-hidden="true" className="mr-2 h-4 w-4" />
            {t("store.product.addedToCart")}
          </>
        ) : (
          <>
            <ShoppingCart aria-hidden="true" className="mr-2 h-4 w-4" />
            {pending
              ? t("store.product.addingToCart")
              : t("store.product.addToCart")}
          </>
        )}
      </Button>

      {/* Announced to assistive technology without moving focus. */}
      <p aria-live="polite" className="visually-hidden">
        {added ? t("store.product.addedToCart") : ""}
      </p>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
    </div>
  );
}
