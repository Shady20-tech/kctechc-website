import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/lib/i18n/messages/en.json";
import fr from "@/lib/i18n/messages/fr.json";

const ROOT = process.cwd();

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

/**
 * An enquiry against a listing that has been withdrawn is a permanent failure
 * for that page, not a retryable one.
 *
 * The action used to answer `error`, which the form rendered as "please check the
 * highlighted fields and try again" — advice that cannot work for a property that
 * is no longer for sale, and the same mistake `cartErrorMessage` exists to avoid.
 * The listing lookup cannot be exercised without a database, so the contract is
 * pinned from the source: the action returns its own state, the form renders it,
 * and both locales can say it.
 */
describe("property enquiry against an unavailable listing", () => {
  const action = read("src/lib/real-estate/inquiry-actions.ts");
  const form = read("src/components/real-estate/ListingInquiryForm.tsx");
  const types = read("src/lib/validation/listing-inquiry.ts");

  it("reports the listing as unavailable rather than as a generic error", () => {
    expect(action).toContain('return { status: "listing_unavailable" }');
    expect(types).toContain('{ status: "listing_unavailable" }');
  });

  it("renders a dedicated notice for it", () => {
    expect(form).toContain('state.status === "listing_unavailable"');
    expect(form).toContain("labels.listingUnavailableTitle");
    expect(form).toContain("labels.listingUnavailableBody");
  });

  it("can say it in both locales", () => {
    for (const dictionary of [en, fr]) {
      const inquiry = dictionary.realEstate.inquiry;
      expect(inquiry.unavailableHeading.length).toBeGreaterThan(0);
      expect(inquiry.unavailableBody.length).toBeGreaterThan(0);
      // The copy must not promise a retry that cannot help.
      expect(inquiry.unavailableBody.toLowerCase()).not.toContain("try again");
    }
  });
});
