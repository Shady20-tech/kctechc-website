-- =============================================================================
-- Restore the real-estate administrator's listing write policies.
--
-- `20261123000004_admins_edit_own_listings_only.sql` (mobile client) replaced
-- the single `for all` administrator policy on `property_listings` and four
-- related tables with an update limited to rows the caller owns, manages or
-- created.
--
-- The mobile app does not need that restriction: its administrator edit path
-- calls the `team-save-listing` Edge Function, which applies the identical
-- owner/managed_by/created_by test itself with the service role. Landlord and
-- agent writes use the owner/agent policies, which this file does not touch.
--
-- The website console does need the wider policy. It loads any listing an
-- administrator may read (`property_listings_select_admin` was left in place),
-- renders the form, and posts an UPDATE that then matched no row. An UPDATE
-- filtered out by RLS is not an error - it succeeds with zero rows - so the
-- console reported "saved" while nothing changed. `set_listing_private_details`
-- is `security invoker`, so the coordinates write beside it raised 42501
-- instead. The restriction also applied to `super_admin` and `department_staff`,
-- because `is_real_estate_admin()` includes both.
--
-- Policies only: no row is read, written or deleted. Idempotent, so re-running
-- it (for example after applying it by hand from the SQL editor) is harmless.
-- =============================================================================

-- property_listings -----------------------------------------------------------
drop policy if exists "property_listings_insert_admin" on public.property_listings;
drop policy if exists "property_listings_update_admin_own" on public.property_listings;
drop policy if exists "property_listings_delete_admin" on public.property_listings;
drop policy if exists "property_listings_write_admin" on public.property_listings;

create policy "property_listings_write_admin"
  on public.property_listings for all
  to authenticated
  using (public.is_real_estate_admin())
  with check (public.is_real_estate_admin());

-- listing_media ---------------------------------------------------------------
drop policy if exists "listing_media_write_admin_own" on public.listing_media;
drop policy if exists "listing_media_write_admin" on public.listing_media;

create policy "listing_media_write_admin"
  on public.listing_media for all
  to authenticated
  using (public.is_real_estate_admin())
  with check (public.is_real_estate_admin());

-- listing_private_details -----------------------------------------------------
drop policy if exists "listing_private_details_select_admin" on public.listing_private_details;
drop policy if exists "listing_private_details_write_admin_own" on public.listing_private_details;
drop policy if exists "listing_private_details_write_admin" on public.listing_private_details;

create policy "listing_private_details_write_admin"
  on public.listing_private_details for all
  to authenticated
  using (public.is_real_estate_admin())
  with check (public.is_real_estate_admin());

-- listing_slugs ---------------------------------------------------------------
drop policy if exists "listing_slugs_select_admin" on public.listing_slugs;
drop policy if exists "listing_slugs_write_admin_own" on public.listing_slugs;
drop policy if exists "listing_slugs_write_admin" on public.listing_slugs;

create policy "listing_slugs_write_admin"
  on public.listing_slugs for all
  to authenticated
  using (public.is_real_estate_admin())
  with check (public.is_real_estate_admin());

-- public_listing_locations ----------------------------------------------------
drop policy if exists "public_listing_locations_select_admin" on public.public_listing_locations;
drop policy if exists "public_listing_locations_write_admin_own" on public.public_listing_locations;
drop policy if exists "public_listing_locations_write_admin" on public.public_listing_locations;

create policy "public_listing_locations_write_admin"
  on public.public_listing_locations for all
  to authenticated
  using (public.is_real_estate_admin())
  with check (public.is_real_estate_admin());

-- Self-check: every administrator write policy must exist and be ALL. ---------
do $$
declare
  missing text;
begin
  select string_agg(v.t, ', ') into missing
  from (values
    ('property_listings'),
    ('listing_media'),
    ('listing_private_details'),
    ('listing_slugs'),
    ('public_listing_locations')
  ) as v(t)
  where not exists (
    select 1
    from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = v.t
      and p.cmd = 'ALL'
      and p.policyname like '%_write_admin'
  );

  if missing is not null then
    raise exception 'Administrator write policy missing on: %', missing;
  end if;
end;
$$;
