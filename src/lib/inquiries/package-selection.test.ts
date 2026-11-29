import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A solar package chosen in the contact form is recorded as a package.
 *
 * Electrical Services lists its packages beside its services, but a package is
 * not a `services` row: storing one in `service_id` would attach the enquiry to
 * the wrong entity. The action therefore resolves the value as a package and
 * writes `inquiries.package_id`, which the CRM and the notification email show.
 *
 * The column ships in its own migration, and a deployment can serve this action
 * before that migration is applied. The retry is what keeps a customer's message
 * from being lost to a deployment-ordering fact.
 */
const ACTIONS = readFileSync(
  join(process.cwd(), "src/lib/inquiries/actions.ts"),
  "utf8",
);
const MIGRATION = readFileSync(
  join(
    process.cwd(),
    "supabase/migrations/20260101000088_inquiry_package_selection.sql",
  ),
  "utf8",
);
const TYPES = readFileSync(
  join(process.cwd(), "src/lib/db/database.types.ts"),
  "utf8",
);
const CRM_QUERIES = readFileSync(
  join(process.cwd(), "src/lib/crm/queries.ts"),
  "utf8",
);
const CRM_PAGE = readFileSync(
  join(process.cwd(), "src/app/(static)/admin/(console)/crm/[id]/page.tsx"),
  "utf8",
);
const EMAIL = readFileSync(
  join(process.cwd(), "src/lib/email/send.ts"),
  "utf8",
);

describe("submitInquiry package resolution", () => {
  it("resolves a package only for the department that sells them", () => {
    expect(ACTIONS).toContain("findSolarPackage(serviceSlug)");
    expect(ACTIONS).toContain('departmentSlug === "electrical-services"');
  });

  it("does not resolve a package when the value is a real service", () => {
    expect(ACTIONS).toContain("!serviceId && serviceSlug");
  });

  it("stores the package in its own column, never in service_id", () => {
    expect(ACTIONS).toContain("package_id: packageId");
    expect(ACTIONS).not.toContain("service_id: packageId");
  });

  it("tags a package enquiry as a service inquiry", () => {
    expect(ACTIONS).toContain("const tagged = Boolean(serviceId ?? packageId)");
    expect(ACTIONS).toContain('tagged ? ("service_inquiry" as const)');
  });

  it("still stores the enquiry when the column has not been migrated yet", () => {
    expect(ACTIONS).toContain('insertError.code === "PGRST204"');
    expect(ACTIONS).toContain(
      'await admin.from("inquiries").insert(inquiryRow)',
    );
  });

  it("names the package in the notification email", () => {
    expect(EMAIL).toContain('t("email.inquiry.package")');
    expect(ACTIONS).toContain("package: solarPackage");
  });
});

describe("inquiry package selection schema", () => {
  it("adds a nullable, format-checked column", () => {
    expect(MIGRATION).toContain("add column if not exists package_id text");
    expect(MIGRATION).toContain("inquiries_package_id_format");
    expect(MIGRATION).toContain("package_id is null or package_id ~");
    expect(MIGRATION).toContain("is_nullable = 'YES'");
  });

  it("is typed for the server client", () => {
    expect(TYPES).toContain("package_id: string | null;");
    expect(TYPES).toContain("package_id?: string | null;");
  });
});

describe("CRM shows the package", () => {
  it("selects and maps the column", () => {
    expect(CRM_QUERIES).toContain("package_id");
    expect(CRM_QUERIES).toContain("packageId: data.package_id");
  });

  it("renders the package name, not its id, when the package is known", () => {
    expect(CRM_PAGE).toContain('t("adminCrm.packageLabel")');
    expect(CRM_PAGE).toContain("findSolarPackage(inquiry.packageId)");
  });
});
