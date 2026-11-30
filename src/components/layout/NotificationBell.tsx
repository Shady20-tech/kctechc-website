"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import type { Locale } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import type { NotificationItem } from "@/lib/notifications/types";

/**
 * The dashboard notification bell.
 *
 * The items are resolved on the server by the layout that renders the bell
 * (`loadNotifications`), so opening a dashboard never waits on a second request
 * and the count is in the first paint. Only the panel's open state is client-side.
 *
 * It is a disclosure, not a dialog: the panel lists links to the queues that hold
 * the work, and the badge counts *records* — "3" beside "Orders awaiting
 * confirmation" is three orders, which is the number of things to do.
 *
 * Rendered twice in each shell (mobile bar and desktop bar), so the panel id comes
 * from `useId` rather than a constant: two elements with the same id would make
 * `aria-controls` ambiguous and the document invalid.
 */
export function NotificationBell({
  locale,
  items,
  total,
  tone = "ink",
}: {
  locale: Locale;
  items: readonly NotificationItem[];
  total: number;
  /** `ink` for a dark bar, `light` for a surface-coloured one. */
  tone?: "ink" | "light";
}) {
  const t = createTranslator(locale).t;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const buttonTone =
    tone === "ink"
      ? "text-white/80 hover:bg-white/10 hover:text-white"
      : "border border-border text-ink-700 hover:bg-surface-alt";
  const badgeTone =
    tone === "ink" ? "bg-teal-300 text-ink-950" : "bg-teal-700 text-white";

  const label =
    total > 0
      ? t("notifications.labelWithCount", { count: total })
      : t("notifications.label");

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={label}
        onClick={() => setOpen((value) => !value)}
        className={`relative inline-flex h-11 w-11 items-center justify-center rounded-control transition-soft ${buttonTone}`}
      >
        <Bell aria-hidden="true" className="h-5 w-5" />
        {total > 0 ? (
          <span
            aria-hidden="true"
            className={`absolute -right-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold leading-5 ${badgeTone}`}
          >
            {total > 9 ? "9+" : total}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id={panelId}
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-1rem)] rounded-card border border-border bg-surface p-2 shadow-raised"
        >
          <p className="px-2 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            {t("notifications.title")}
          </p>

          {items.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted">
              {t("notifications.empty")}
            </p>
          ) : (
            <ul className="space-y-1">
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="block rounded-control px-2 py-2 transition-soft hover:bg-surface-alt"
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-ink-900">
                        {t(`notifications.kinds.${item.kind}.title`)}
                      </span>
                      {item.count > 1 ? (
                        <span className="shrink-0 rounded-full bg-surface-sunken px-2 text-xs font-semibold tabular-nums text-ink-700">
                          {item.count}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {t(`notifications.kinds.${item.kind}.body`, {
                        count: item.count,
                      })}
                    </span>
                    {item.detail ? (
                      <span className="mt-0.5 block font-mono text-[11px] text-muted">
                        {item.detail}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
