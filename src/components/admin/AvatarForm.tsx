"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import { Avatar } from "@/components/admin/Avatar";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import {
  removeAvatarAction,
  uploadAvatarAction,
  type ProfileUpdateState,
} from "@/lib/admin/profile-actions";
import { MAX_AVATAR_BYTES, exceedsSizeLimit } from "@/lib/uploads/limits";
import { useImageOptimiser } from "@/lib/uploads/use-image-optimiser";

/**
 * Profile picture controls.
 *
 * A Client Component so the upload can report its own progress and result inline,
 * and so "remove" can be a plain button when no picture exists. The chosen file is
 * downscaled in the browser first, then checked again on the server; the message
 * the user sees on rejection comes from the action's verdict, not from anything
 * the browser decided.
 *
 * The success notice clears itself after `SUCCESS_NOTICE_MS`. It confirms an
 * action that has already visibly happened (the new picture is on screen), so
 * leaving it up permanently turns a confirmation into clutter that is still
 * sitting there on the next visit.
 */
/** How long the "picture updated" confirmation stays on screen. */
const SUCCESS_NOTICE_MS = 7_000;

export function AvatarForm({
  currentUrl,
  name,
  labels,
}: {
  currentUrl: string | null;
  name: string;
  labels: Record<string, string>;
}) {
  const [state, formAction, pending] = useActionState(
    uploadAvatarAction,
    null as ProfileUpdateState | null,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileTooLarge, setFileTooLarge] = useState(false);
  const { optimising, optimise } = useImageOptimiser();

  // Identified by the state object rather than a boolean, so a second upload
  // shows its own notice instead of inheriting the previous one's dismissal.
  const [dismissed, setDismissed] = useState<ProfileUpdateState | null>(null);
  useEffect(() => {
    if (!state?.ok) return;
    const timer = window.setTimeout(
      () => setDismissed(state),
      SUCCESS_NOTICE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [state]);

  return (
    <section aria-labelledby="avatar-heading" className="space-y-4">
      <div>
        <h2 id="avatar-heading" className="text-lg font-semibold text-ink-900">
          {labels.avatarHeading ?? ""}
        </h2>
        <p className="mt-1 text-sm text-body">{labels.avatarIntro ?? ""}</p>
      </div>

      {state && !state.ok ? (
        <Notice tone="error">
          {labels[`errors.${state.error}`] ??
            labels["errors.update_failed"] ??
            ""}
        </Notice>
      ) : null}
      {state?.ok && dismissed !== state ? (
        <Notice tone="success">{labels.avatarUpdated ?? ""}</Notice>
      ) : null}
      {fileTooLarge ? (
        <Notice tone="error">
          {labels["errors.too_large"] ?? labels["errors.upload_failed"] ?? ""}
        </Notice>
      ) : null}

      <div className="flex items-center gap-4">
        <Avatar src={currentUrl} name={name} size="lg" />

        <div className="space-y-2">
          <form action={formAction} className="space-y-2">
            <input
              ref={inputRef}
              type="file"
              name="avatar"
              accept="image/jpeg,image/png,image/webp"
              required
              disabled={optimising}
              aria-busy={optimising}
              onChange={(event) => {
                const input = event.currentTarget;
                const files = Array.from(input.files ?? []);
                setFileTooLarge(false);
                void (async () => {
                  const optimised = await optimise(input, files);
                  if (optimised.length === 0) return;
                  setFileTooLarge(
                    exceedsSizeLimit(optimised[0], MAX_AVATAR_BYTES),
                  );
                })();
              }}
              className="block text-sm text-body file:mr-3 file:rounded-field file:border file:border-border-strong file:bg-surface file:px-3 file:py-1.5 file:text-sm file:font-medium"
              aria-describedby="avatar-limits"
            />
            <p id="avatar-limits" className="text-xs text-muted">
              {labels.avatarChoose ?? ""} ·{" "}
              {Math.round(MAX_AVATAR_BYTES / (1024 * 1024))} MB
            </p>
            <UploadButton
              label={labels.avatarUpload}
              pendingLabel={labels.avatarUploading}
              disabled={optimising}
            />
          </form>

          {currentUrl ? (
            <form action={removeAvatarAction}>
              <Button type="submit" variant="ghost" size="sm">
                {labels.avatarRemove ?? ""}
              </Button>
            </form>
          ) : null}
        </div>
      </div>
      {pending ? <span className="visually-hidden">…</span> : null}
    </section>
  );
}

function UploadButton({
  label,
  pendingLabel,
  disabled,
}: {
  label: string | undefined;
  pendingLabel: string | undefined;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      size="sm"
      disabled={pending || disabled}
      aria-busy={pending}
    >
      {pending ? pendingLabel : label}
    </Button>
  );
}
