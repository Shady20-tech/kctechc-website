import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Profile picture form.
 *
 * The success notice confirms something that has already visibly happened (the
 * new picture is on screen), so it clears itself after seven seconds. The timer is
 * the behaviour worth pinning: a notice that never goes away is still sitting
 * there on the next visit, and one that clears too early is gone before the
 * reader has finished.
 */

const { uploadAvatarAction, removeAvatarAction } = vi.hoisted(() => ({
  uploadAvatarAction: vi.fn(),
  removeAvatarAction: vi.fn(),
}));

vi.mock("@/lib/admin/profile-actions", () => ({
  uploadAvatarAction,
  removeAvatarAction,
}));

vi.mock("@/lib/uploads/use-image-optimiser", () => ({
  useImageOptimiser: () => ({
    optimising: false,
    optimise: async (_input: unknown, files: File[]) => files,
  }),
}));

import { AvatarForm } from "@/components/admin/AvatarForm";

const labels = {
  avatarHeading: "Profile picture",
  avatarIntro: "Upload a picture.",
  avatarUpdated: "Profile picture updated.",
  avatarUpload: "Upload",
  avatarUploading: "Uploading…",
  avatarRemove: "Remove",
  avatarChoose: "JPEG, PNG or WebP",
  "errors.too_large": "That picture is too large.",
  "errors.upload_failed": "The upload failed.",
};

beforeEach(() => {
  uploadAvatarAction.mockReset();
  removeAvatarAction.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

async function submitUpload(): Promise<void> {
  fireEvent.submit(
    screen.getByRole("button", { name: "Upload" }).closest("form")!,
  );
  // The action is a promise; let React commit the state it resolves to.
  await act(async () => {
    await Promise.resolve();
  });
}

describe("AvatarForm", () => {
  it("shows the success notice and clears it after seven seconds", async () => {
    vi.useFakeTimers();
    uploadAvatarAction.mockResolvedValue({ ok: true });

    render(<AvatarForm currentUrl={null} name="Ama" labels={labels} />);
    await submitUpload();

    expect(screen.getByText("Profile picture updated.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(6_900);
    });
    expect(screen.getByText("Profile picture updated.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.queryByText("Profile picture updated.")).toBeNull();
  });

  it("keeps a refusal on screen", async () => {
    vi.useFakeTimers();
    uploadAvatarAction.mockResolvedValue({ ok: false, error: "too_large" });

    render(<AvatarForm currentUrl={null} name="Ama" labels={labels} />);
    await submitUpload();

    expect(screen.getByText("That picture is too large.")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    // Only the confirmation is transient; a refusal is something to act on.
    expect(screen.getByText("That picture is too large.")).toBeInTheDocument();
  });

  it("offers the remove control only when a picture exists", () => {
    const { unmount } = render(
      <AvatarForm currentUrl={null} name="Ama" labels={labels} />,
    );
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    unmount();

    render(
      <AvatarForm
        currentUrl="https://example.test/avatar.jpg"
        name="Ama"
        labels={labels}
      />,
    );
    expect(screen.getByRole("button", { name: "Remove" })).toBeInTheDocument();
  });
});
