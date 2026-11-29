"use client";

import { useState } from "react";

import { compressImageFiles } from "./compress-image";

/**
 * Browser-side image optimisation shared by every admin and customer upload form.
 *
 * The hook owns two things a form would otherwise repeat: the "optimising" flag
 * that disables submit while the browser is re-encoding, and the replacement of
 * the input's `FileList` with the compressed files. The second is the important
 * one — previews can show anything, but the form posts the input's real files.
 *
 * `DataTransfer` is the only browser API that can rebuild a file input's
 * selection. Where it is missing the optimised files are still returned for
 * preview, but the form posts the originals; the server validates either way.
 */
export function useImageOptimiser() {
  const [optimising, setOptimising] = useState(false);

  async function optimise(
    input: HTMLInputElement | null,
    files: readonly File[],
  ): Promise<File[]> {
    if (files.length === 0) return [];

    setOptimising(true);
    try {
      const optimised = await compressImageFiles(files);
      if (input && typeof DataTransfer !== "undefined") {
        try {
          const transfer = new DataTransfer();
          for (const file of optimised) transfer.items.add(file);
          input.files = transfer.files;
        } catch {
          // A locked-down browser can refuse a reconstructed FileList. The
          // original selection remains and the server still checks the bytes.
        }
      }
      return optimised;
    } finally {
      setOptimising(false);
    }
  }

  return { optimising, optimise };
}
