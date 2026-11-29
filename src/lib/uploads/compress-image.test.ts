import { describe, expect, it } from "vitest";

import {
  COMPRESS_IMAGE_SKIP_BYTES,
  compressImageFile,
  isCompressibleImage,
  scaledImageDimensions,
} from "./compress-image";

function file(name: string, bytes: number, type: string) {
  return new File([new Uint8Array(bytes)], name, { type });
}

describe("compressImageFile", () => {
  it("returns a small image unchanged", async () => {
    const original = file("small.jpg", 10, "image/jpeg");
    await expect(compressImageFile(original)).resolves.toBe(original);
  });

  it("returns a type the server does not decode unchanged", async () => {
    const original = file(
      "animation.gif",
      COMPRESS_IMAGE_SKIP_BYTES + 1,
      "image/gif",
    );
    await expect(compressImageFile(original)).resolves.toBe(original);
  });

  it("falls back to the original when the browser cannot decode it", async () => {
    const original = file(
      "photo.jpg",
      COMPRESS_IMAGE_SKIP_BYTES + 1,
      "image/jpeg",
    );
    await expect(compressImageFile(original)).resolves.toBe(original);
  });

  it("recognises the formats the uploader accepts", () => {
    for (const type of [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif",
    ]) {
      expect(isCompressibleImage(file("photo", 1, type))).toBe(true);
    }
    expect(isCompressibleImage(file("animation", 1, "image/gif"))).toBe(false);
    expect(isCompressibleImage(file("document", 1, "application/pdf"))).toBe(
      false,
    );
  });
});

describe("scaledImageDimensions", () => {
  it("never enlarges a small image", () => {
    expect(scaledImageDimensions(800, 600)).toEqual({
      width: 800,
      height: 600,
    });
  });

  it("fits a landscape image inside the maximum", () => {
    expect(scaledImageDimensions(4000, 3000)).toEqual({
      width: 1600,
      height: 1200,
    });
  });

  it("fits a portrait image inside the maximum", () => {
    expect(scaledImageDimensions(3000, 4000)).toEqual({
      width: 1200,
      height: 1600,
    });
  });
});
