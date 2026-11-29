import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function source(relative: string) {
  return readFileSync(path.join(ROOT, relative), "utf8");
}

const OPTIMISED_UPLOAD_FORMS = [
  "src/components/admin/ImageUploadField.tsx",
  "src/components/admin/ProductMediaForm.tsx",
  "src/components/admin/ProjectMediaForm.tsx",
  "src/components/admin/ListingMediaForm.tsx",
  "src/components/admin/InsightGalleryForm.tsx",
  "src/components/admin/CoverUploadForm.tsx",
  "src/components/account/DashboardMediaPanel.tsx",
  "src/components/admin/AvatarForm.tsx",
];

const CREATE_FORMS = [
  "src/components/admin/ProductForm.tsx",
  "src/components/admin/ProjectForm.tsx",
  "src/components/admin/ListingForm.tsx",
  "src/components/admin/InsightForm.tsx",
  "src/components/account/DashboardListingForm.tsx",
];

describe("upload optimisation coverage", () => {
  it.each(OPTIMISED_UPLOAD_FORMS)("%s sends optimised files", (file) => {
    const text = source(file);
    expect(text).toContain("useImageOptimiser");
    expect(text).toContain("await optimise(");
  });

  it.each(CREATE_FORMS)("%s uses the shared image field", (file) => {
    expect(source(file)).toContain("ImageUploadField");
  });
});
