import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useImageOptimiser } from "./use-image-optimiser";

function fakeDataTransfer() {
  class FakeDataTransfer {
    files: File[] = [];
    items = {
      add: (file: File) => {
        this.files.push(file);
      },
    };
  }
  vi.stubGlobal("DataTransfer", FakeDataTransfer);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useImageOptimiser", () => {
  it("rewrites the file input with the files the form should post", async () => {
    fakeDataTransfer();
    const input = { files: null } as unknown as HTMLInputElement;
    const file = new File(["photo"], "photo.jpg", { type: "image/jpeg" });

    const { result } = renderHook(() => useImageOptimiser());
    let optimised: File[] = [];
    await act(async () => {
      optimised = await result.current.optimise(input, [file]);
    });

    expect(optimised).toEqual([file]);
    expect(input.files).toHaveLength(1);
    expect(input.files?.[0]?.name).toBe("photo.jpg");
  });

  it("returns an empty selection when no file was chosen", async () => {
    const { result } = renderHook(() => useImageOptimiser());
    let optimised: File[] = [];
    await act(async () => {
      optimised = await result.current.optimise(null, []);
    });
    expect(optimised).toEqual([]);
  });
});
