-- =============================================================================
-- Inquiry: the solar package a contact-form enquiry is about.
--
-- The contact form's service selector lists Electrical Services' solar packages
-- beside its services, because a package is what many visitors to that
-- department want to ask about. A package is *not* a `services` row — the nine
-- packages are bundled brochure data with their own catalogue products — so the
-- chosen package cannot be stored in `service_id` without attaching the enquiry
-- to the wrong entity.
--
-- This adds a dedicated nullable column instead. It is nullable because every
-- existing enquiry has no package, and because a package is optional even on a
-- new one. The check mirrors the package id format used by
-- `src/lib/content/solar-packages.ts` (`starter-500`, `home-3-2kva`, …), so a
-- hand-written value cannot be stored as a package id.
--
-- Additive only: no table, policy, function or grant changes, so it is safe to
-- apply ahead of the code that writes the column. The inquiry action also retries
-- without it when the column is missing, so a deployment that runs the code
-- before this migration still stores the enquiry.
-- =============================================================================

alter table public.inquiries
  add column if not exists package_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'inquiries_package_id_format'
  ) then
    alter table public.inquiries
      add constraint inquiries_package_id_format check (
        package_id is null or package_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      );
  end if;
end
$$;

comment on column public.inquiries.package_id is
  'The bundled solar package a contact-form enquiry is about, when the visitor picked one from the Electrical Services selector. Null for every other enquiry. Not a foreign key: packages are brochure data, not catalogue rows.';

-- -----------------------------------------------------------------------------
-- Self-check: the column, its constraint and the nullable default.
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'inquiries'
      and column_name = 'package_id'
      and is_nullable = 'YES'
  ) then
    raise exception 'VALIDATION FAIL: inquiries.package_id is missing or not nullable';
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'inquiries_package_id_format'
  ) then
    raise exception 'VALIDATION FAIL: inquiries_package_id_format is missing';
  end if;

  raise notice 'PASS  inquiries.package_id is present, nullable and format-checked';
end
$$;
