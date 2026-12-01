import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Guards the three migrations that reconcile the two clients sharing this
 * database, plus the zero-row guard in the listing actions.
 *
 * Both clients write the same rows: the website console and the KC Reals mobile
 * app. A policy or trigger added for one of them is a change for both, and a
 * policy that refuses a write does not raise — it filters the row out and the
 * statement succeeds with zero rows. The behavioural proof lives in
 * `supabase/migrations/2026120100000{1,2,3}_*.sql` (verified against PostgreSQL
 * 18: 22 assertions, including the reproduced defect); these assertions are the
 * database-free complement that pins the *shape* so a later edit cannot quietly
 * remove it.
 *
 * The migrations and the action source are read as text, as the repo's other
 * mirror tests do.
 */

function migration(name: string): string {
  return readFileSync(
    join(process.cwd(), "supabase", "migrations", name),
    "utf8",
  );
}

const RESTORE = migration(
  "20261201000001_restore_admin_listing_write_policies.sql",
);
const KYC = migration("20261201000002_kyc_evidence_before_approval.sql");
const AUDIT = migration("20261201000003_audit_listing_review_decisions.sql");

const ADMIN_ACTIONS = readFileSync(
  join(process.cwd(), "src", "lib", "real-estate", "admin-actions.ts"),
  "utf8",
);

/** The body of an exported async function, up to the next export. */
function actionBody(source: string, name: string): string {
  const start = source.indexOf(`export async function ${name}(`);
  expect(start, `${name} is not defined`).toBeGreaterThan(-1);
  const next = source.indexOf("export async function", start + 1);
  return source.slice(start, next === -1 ? undefined : next);
}

describe("shared-client migrations", () => {
  it("applies after both clients' existing migration sets", () => {
    const versions = ["20261201000001", "20261201000002", "20261201000003"];
    const latestMobile = "20261123000004";
    const latestWebsite = "20260101000090";
    for (const version of versions) {
      expect(
        version > latestMobile,
        `${version} must sort after ${latestMobile}`,
      ).toBe(true);
      expect(
        version > latestWebsite,
        `${version} must sort after ${latestWebsite}`,
      ).toBe(true);
    }
  });
});

describe("restore administrator listing write policies", () => {
  const tables = [
    "property_listings",
    "listing_media",
    "listing_private_details",
    "listing_slugs",
    "public_listing_locations",
  ];

  it("recreates one `for all` administrator policy per table", () => {
    for (const table of tables) {
      expect(RESTORE).toContain(`create policy "${table}_write_admin"`);
      expect(RESTORE).toContain("on public." + table + " for all");
    }
  });

  it("scopes every administrator policy with the role predicate", () => {
    expect(
      RESTORE.match(/using \(public\.is_real_estate_admin\(\)\)/g),
    ).toHaveLength(tables.length);
    expect(
      RESTORE.match(/with check \(public\.is_real_estate_admin\(\)\)/g),
    ).toHaveLength(tables.length);
  });

  it("drops the narrowed policies instead of leaving them to widen the union", () => {
    // RLS policies are permissive and OR'd together, so a leftover narrowed
    // policy is harmless but a leftover *broad* one would defeat the revert.
    expect(RESTORE).toContain(
      'drop policy if exists "property_listings_update_admin_own"',
    );
    expect(RESTORE).toContain(
      'drop policy if exists "listing_media_write_admin_own"',
    );
    expect(RESTORE).not.toContain(
      'create policy "property_listings_update_admin_own"',
    );
    expect(RESTORE).not.toMatch(/create policy "[a-z_]*_admin_own"/);
  });

  it("asserts the five policies exist at the end of the migration", () => {
    expect(RESTORE).toContain(
      "raise exception 'Administrator write policy missing on: %'",
    );
    expect(RESTORE).toContain("p.cmd = 'ALL'");
  });
});

describe("KYC evidence before approval", () => {
  it("accepts the three primary identity documents and requires a face video", () => {
    expect(KYC).toContain(
      "d.kind in ('id_front', 'passport', 'drivers_license')",
    );
    expect(KYC).toContain("d.kind = 'face_video'");
  });

  it("gates approval only, so submission and drafts are untouched", () => {
    expect(KYC).toContain("new.status = 'approved'");
    expect(KYC).toContain("old.status is distinct from 'approved'");
    expect(KYC).toContain(
      "before update of status on public.real_estate_kyc_applications",
    );
  });

  it("classifies the new function for the default-deny EXECUTE surface", () => {
    expect(KYC).toContain(
      "revoke all on function public.require_kyc_evidence_before_approval()\n  from public, anon, authenticated;",
    );
  });
});

describe("audit listing review decisions", () => {
  it("fires on a decision and names the reviewer", () => {
    expect(AUDIT).toContain(
      "after update of status on public.listing_submissions",
    );
    expect(AUDIT).toContain(
      "new.status in ('approved', 'rejected', 'changes_requested')",
    );
    expect(AUDIT).toContain("coalesce(auth.uid(), new.reviewed_by)");
  });

  it("emits an action name that satisfies the audit_logs format constraint", () => {
    // `audit_logs_action_format` is `^[a-z][a-z0-9_]*$`, so a dotted name would
    // be rejected at insert time — on the review path, where nothing else fails.
    const action = "listing_review_" + "approved";
    expect(action).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(AUDIT).toContain("'listing_review_' || new.status::text");
  });

  it("casts the entity id, which is text on audit_logs", () => {
    expect(AUDIT).toContain("new.id::text");
  });

  it("does not undo a decision when the audit write fails", () => {
    expect(AUDIT).toContain("exception\n      when others then null;");
  });
});

describe("listing actions report a refused write instead of a save", () => {
  it("updateListingAction detects a zero-row update", () => {
    const body = actionBody(ADMIN_ACTIONS, "updateListingAction");
    expect(body).toContain('.select("id")');
    expect(body).toContain('error: "not_found"');
  });

  it("setListingStatusAction detects a zero-row update", () => {
    const body = actionBody(ADMIN_ACTIONS, "setListingStatusAction");
    expect(body).toContain('.select("id")');
    expect(body).toContain('error: "not_found"');
  });

  it("both dictionaries define the message the new code renders", () => {
    for (const locale of ["en", "fr"]) {
      const messages = JSON.parse(
        readFileSync(
          join(
            process.cwd(),
            "src",
            "lib",
            "i18n",
            "messages",
            `${locale}.json`,
          ),
          "utf8",
        ),
      ) as { realEstate: { admin: { errors: Record<string, string> } } };
      expect(
        messages.realEstate.admin.errors.not_found,
        `${locale} is missing not_found`,
      ).toBeTruthy();
    }
  });
});
