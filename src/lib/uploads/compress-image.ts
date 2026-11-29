/**
 * Client-side image downscaling for admin uploads.
 *
 * A phone photograph is often 3–8 MB, and sending it unchanged over a 2G/3G
 * connection is what makes a create form sit on "Loading…" for a minute. This
 * helper produces a card-sized JPEG before the file enters the form, so the
 * browser uploads a few hundred kilobytes instead of several megabytes. The
 * server still validates the bytes and the bucket limit; compression is a
 * bandwidth optimisation, not a security boundary.
 *
 * It is deliberately a leaf module: no React, no server imports, no DOM access at
 * import time. A browser without `createImageBitmap` or canvas simply gets the
 * original file back.
 */

export const COMPRESSED_IMAGE_MAX_DIMENSION = 1600;
export const COMPRESSED_IMAGE_QUALITY = 0.82;
/** A file this small is already cheap to send. */
export const COMPRESS_IMAGE_SKIP_BYTES = 300 * 1024;

export function isCompressibleImage(file: File): boolean {
  return (
    file.type === "image/jpeg" ||
    file.type === "image/png" ||
    file.type === "image/webp" ||
    file.type === "image/avif"
  );
}

/** Fit a width/height inside a square, without ever enlarging it. */
export function scaledImageDimensions(
  width: number,
  height: number,
  maxDimension = COMPRESSED_IMAGE_MAX_DIMENSION,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width, height };
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function compressedName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "") || "image";
  return `${base}.jpg`;
}

/**
 * Downscale and re-encode one image, or return it unchanged.
 *
 * A PNG with transparency is flattened onto white because the output is JPEG; a
 * transparent product cut-out would otherwise turn black. `toBlob` is used rather
 * than `toDataURL` so the bytes stay binary and the main thread is not handed a
 * base64 string several times the size of the image.
 */
export async function compressImageFile(file: File): Promise<File> {
  if (!isCompressibleImage(file) || file.size <= COMPRESS_IMAGE_SKIP_BYTES) {
    return file;
  }
  if (
    typeof document === "undefined" ||
    typeof createImageBitmap !== "function"
  ) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = scaledImageDimensions(
      bitmap.width,
      bitmap.height,
    );
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", COMPRESSED_IMAGE_QUALITY);
    });
    if (!blob || blob.size >= file.size) return file;

    return new File([blob], compressedName(file.name), {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  }
}

/** Compress a batch in parallel; each failure independently keeps its original. */
export async function compressImageFiles(
  files: readonly File[],
): Promise<File[]> {
  return Promise.all(files.map((file) => compressImageFile(file)));
}
