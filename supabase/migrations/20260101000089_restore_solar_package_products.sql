-- =============================================================================
-- Restore a missing solar package product, and stop one disappearing again.
--
-- The defect
-- ----------
-- The nine SAKO solar packages have two surfaces: the brochure pages under
-- `/{locale}/electrical-services/packages`, which are bundled data, and a real
-- store product per package, which is what "Add to cart" sells. A package page
-- only renders its cart control when `loadSolarPackageProductIds()` finds the
-- product row, so the two surfaces can drift: if a `KC-SOLAR-*` product is
-- removed from the catalogue, the brochure still advertises the package, the
-- page silently drops "Add to cart" and keeps only "Request info", and the
-- package's store URL 404s.
--
-- That is exactly what happened in production: `KC-SOLAR-HOME-3KVA` (Home 3KVA)
-- was missing while the other eight were published, so one of nine packages
-- could not be ordered and nothing reported it.
--
-- What this migration does
-- ------------------------
--   1. Re-inserts any `KC-SOLAR-*` product that is missing, from the same data
--      migration 45/48 seeded and `src/lib/content/solar-packages.ts` describes.
--   2. Restores its media, publishes it, and fills an empty French placeholder
--      without ever overwriting a real French translation.
--   3. Refuses a *console* deletion or unpublish of a brochure-driven package
--      product, so the drift cannot silently recur. A trusted context (service
--      role, psql, a migration, the validation harness) is still allowed to
--      repair the catalogue, which is what this file does.
--   4. Asserts all nine packages exist, are published and carry an image.
--
-- Idempotent: every insert is guarded on absence and the update only touches a
-- row that is still a draft.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Products: any package SKU that has no row at all.
--
-- Inserted as a draft, because `products_publish_requires_media` is a BEFORE
-- INSERT trigger: a product cannot be born published before its image exists.
-- -----------------------------------------------------------------------------
insert into public.products (
  category_id, slug, sku, brand, title, short_description, description,
  specifications, price_minor, currency, stock, condition, publish_state, published_at
)
select
  c.id,
  p.slug,
  p.sku,
  'SAKO Power',
  p.title,
  p.short_description,
  p.description,
  p.specifications::jsonb,
  p.price_minor,
  'XAF',
  999,
  'new',
  'draft',
  null
from (
  values
    ('starter-500', 'ess-starter', 'KC-SOLAR-STARTER-500', 'Starter 500',
     'ALPHA all-in-one ESS 500W/1kWh with one 600W solar panel, for small homes and shops.',
     E'Entry-level, budget-friendly all-in-one solar power (ESS and solar panels only) for LED lighting, a TV, phone and laptop charging, a Wi-Fi router and a small fan.\n\nIncludes: SAKO all-in-one ESS 500W/1kWh (built-in inverter and battery); 1x SK-600WD solar panel, 600W, 10-year warranty; mounting, cabling, protection and installation.',
     '[{"label": "Category", "value": "ESS Starter"}, {"label": "Solar panels", "value": "1 x SK-600WD (600W)"}, {"label": "Total package price", "value": "XAF 350,000"}]',
     350000),
    ('starter-1000', 'ess-starter', 'KC-SOLAR-STARTER-1000', 'Starter 1000',
     'ALPHA-I-ESS 1000W/2kWh with two 600W solar panels, for small homes and shops.',
     E'Best-value entry system: the same loads as the Starter 500 plus a small deep-freeze or extra devices.\n\nIncludes: SAKO ALPHA-I-ESS 1000W/2kWh (built-in inverter and battery); 2x SK-600WD solar panels, 600W, 10-year warranty; mounting, cabling, protection and installation.',
     '[{"label": "Category", "value": "ESS Starter"}, {"label": "Solar panels", "value": "2 x SK-600WD (600W)"}, {"label": "Total package price", "value": "XAF 564,000"}]',
     564000),
    ('home-3kva', 'medium-home', 'KC-SOLAR-HOME-3KVA', 'Home 3KVA',
     'E-SUN 3KVA/24V off-grid inverter with battery and panels for average households.',
     E'For lighting, a TV, a fridge, fans, routers and laptops.\n\nIncludes: E-SUN 3KVA/24V off-grid inverter; 2x LI MAX 12.8V/100AH lithium battery (24V bank); 2x SK-600WD solar panel (600W each); mounting, cabling, protection and installation.',
     '[{"label": "Category", "value": "Medium Home"}, {"label": "Solar panels", "value": "2 x SK-600WD (600W)"}, {"label": "Total package price", "value": "XAF 732,000"}]',
     732000),
    ('home-6-2kva', 'medium-home', 'KC-SOLAR-HOME-6-2KVA', 'Home 6.2KVA',
     'E-SUN 6.2KVA BD/48V hybrid inverter with battery and panels.',
     E'Most popular medium system: adds a water pump and more basic home or office equipment.\n\nIncludes: E-SUN 6.2KVA BD/48V hybrid inverter, dual AC output; 1x Li-SUN 51.2V/100AH 5kWh lithium battery; 3x SK-600WD solar panel (600W each); mounting, cabling, protection and installation.',
     '[{"label": "Category", "value": "Medium Home"}, {"label": "Solar panels", "value": "3 x SK-600WD (600W)"}, {"label": "Total package price", "value": "XAF 1,320,000"}]',
     1320000),
    ('home-3kva-standard', 'medium-home', 'KC-SOLAR-HOME-3KVA-STANDARD', 'Home 3KVA Standard',
     'ALPHA-ESS 3KVA/5.12kWh with panels, for average households.',
     E'Adds a water pump, fridge, fans, TV, lighting, laptops and air conditioning.\n\nIncludes: 1x ALPHA-ESS 3KVA/5.12KWH; 4x SK-600WD solar panel (600W each); mounting, cabling, protection and installation.',
     '[{"label": "Category", "value": "Medium Home"}, {"label": "Solar panels", "value": "4 x SK-600WD (600W)"}, {"label": "Total package price", "value": "XAF 1,464,000"}]',
     1464000),
    ('business-10-2kva', 'large-home-business', 'KC-SOLAR-BUSINESS-10-2KVA', 'Business 10.2KVA',
     'E-SUN 10.2KVA BD/48V hybrid inverter with battery and panels, for offices, schools and churches.',
     E'Handles multiple TVs, fridges, a freezer, CCTV, computers and air conditioning.\n\nIncludes: E-SUN 10.2KVA BD/48V hybrid inverter, dual AC output; 1x Li-SUN 51.2V/300AH 15kWh lithium battery; 6x SK-600WD solar panel (600W each); mounting, cabling, protection and installation.',
     '[{"label": "Category", "value": "Large Home & Business"}, {"label": "Solar panels", "value": "6 x SK-600WD (600W)"}, {"label": "Total package price", "value": "XAF 2,538,900"}]',
     2538900),
    ('business-11kva', 'large-home-business', 'KC-SOLAR-BUSINESS-11KVA', 'Business 11KVA',
     'SUNIN 11KVA/48V three-phase hybrid inverter with battery and panels, for churches and hotels.',
     E'For air conditioning, washing machines, water pumps and heavy office loads.\n\nIncludes: SUNPOLO-GN 11KVA/48V hybrid inverter, utility and generator inputs; 1x Li-SUN 51.2V/600AH 30kWh lithium battery; 10x SK-600WD solar panel (600W each); mounting, cabling, protection and installation.',
     '[{"label": "Category", "value": "Large Home & Business"}, {"label": "Solar panels", "value": "10 x SK-600WD (600W)"}, {"label": "Total package price", "value": "XAF 4,329,000"}]',
     4329000),
    ('premium-6kw', 'ultra-large-premium', 'KC-SOLAR-PREMIUM-6KW', 'Premium 6KW',
     'ALPHA-ESS 6KW/10kWh integrated hybrid system with panels.',
     E'Complete home or small commercial backup.\n\nIncludes: SAKO ALPHA-ESS 6KW/10kWh hybrid inverter and battery (integrated); 10x SK-600WD solar panel (600W each); mounting, cabling, protection and installation.',
     '[{"label": "Category", "value": "Ultra-Large Premium"}, {"label": "Solar panels", "value": "10 x SK-600WD (600W)"}, {"label": "Total package price", "value": "XAF 3,120,000"}]',
     3120000),
    ('premium-12kw', 'ultra-large-premium', 'KC-SOLAR-PREMIUM-12KW', 'Premium 12KW 3-Phase',
     'SUNIN 12KW/48V three-phase hybrid inverter with battery and panels.',
     E'For heavy industrial and commercial loads in factories and hospitals.\n\nIncludes: SUNIN 12KW/48V three-phase hybrid inverter, IP67, Wi-Fi; 2x Li-SUN 51.2V/600AH 30kWh lithium battery; 16x SK-600WD solar panel (600W each); mounting, cabling, protection and installation.',
     '[{"label": "Category", "value": "Ultra-Large Premium"}, {"label": "Solar panels", "value": "16 x SK-600WD (600W)"}, {"label": "Total package price", "value": "XAF 9,126,100"}]',
     9126100)
) as p(slug, category_slug, sku, title, short_description, description, specifications, price_minor)
join public.product_categories c
  on c.slug = p.category_slug
join public.departments d
  on d.id = c.department_id and d.slug = 'electrical-services'
where not exists (
  select 1 from public.products existing where existing.sku = p.sku
);

-- -----------------------------------------------------------------------------
-- 2. Media, then publish. Both are scoped to the package SKUs, so a product of
--    another department is never touched.
-- -----------------------------------------------------------------------------
insert into public.product_media
  (product_id, storage_path, alt_text, is_primary, position)
select
  pr.id,
  'electrical/packages/' || pr.slug || '.jpg',
  pr.title || ' — SAKO Power solar package supplied and installed by KC Electrical.',
  true,
  0
from public.products pr
join public.product_categories c on c.id = pr.category_id
join public.departments d on d.id = c.department_id
where d.slug = 'electrical-services'
  and pr.sku like 'KC-SOLAR-%'
  and not exists (
    select 1 from public.product_media m where m.product_id = pr.id
  );

update public.products pr
set publish_state = 'published', published_at = now()
from public.product_categories c
join public.departments d on d.id = c.department_id
where pr.category_id = c.id
  and d.slug = 'electrical-services'
  and pr.sku like 'KC-SOLAR-%'
  and pr.publish_state = 'draft'
  and exists (
    select 1 from public.product_media m where m.product_id = pr.id
  );

-- -----------------------------------------------------------------------------
-- 3. French content for a restored product.
--
-- `sync_product_translation_index` writes an empty `pending` French row when the
-- product is inserted, so a plain `do nothing` would leave the package showing
-- English on `/fr`. The `where` on the update is what makes this a repair rather
-- than an overwrite: a real translation (`translated` / `reviewed`) is never
-- replaced by the seed text.
-- -----------------------------------------------------------------------------
insert into public.content_translations
  (entity_type, entity_id, field_name, locale, value, state, source_locale, translated_at)
select
  'product', pr.id, 'name', 'fr', tr.title, 'translated', 'en', now()
from (
  values
    ('KC-SOLAR-STARTER-500',       'Starter 500'),
    ('KC-SOLAR-STARTER-1000',      'Starter 1000'),
    ('KC-SOLAR-HOME-3KVA',         'Maison 3KVA'),
    ('KC-SOLAR-HOME-6-2KVA',       'Maison 6.2KVA'),
    ('KC-SOLAR-HOME-3KVA-STANDARD','Maison 3KVA Standard'),
    ('KC-SOLAR-BUSINESS-10-2KVA',  'Entreprise 10.2KVA'),
    ('KC-SOLAR-BUSINESS-11KVA',    'Entreprise 11KVA'),
    ('KC-SOLAR-PREMIUM-6KW',       'Premium 6KW'),
    ('KC-SOLAR-PREMIUM-12KW',      'Premium 12KW triphasé')
) as tr(sku, title)
join public.products pr on pr.sku = tr.sku
on conflict (entity_type, entity_id, field_name, locale) do update
  set value = excluded.value,
      state = 'translated',
      translated_at = now(),
      updated_at = now()
  where public.content_translations.value = ''
    and public.content_translations.state = 'pending';

insert into public.content_translations
  (entity_type, entity_id, field_name, locale, value, state, source_locale, translated_at)
select
  'product', pr.id, 'short_description', 'fr', tr.short_description, 'translated', 'en', now()
from (
  values
    ('KC-SOLAR-STARTER-500',       'ESS tout-en-un ALPHA 500W/1kWh avec un panneau solaire de 600W, pour petits foyers et boutiques.'),
    ('KC-SOLAR-STARTER-1000',      'ALPHA-I-ESS 1000W/2kWh avec deux panneaux solaires de 600W, pour petits foyers et boutiques.'),
    ('KC-SOLAR-HOME-3KVA',         'Onduleur hors réseau E-SUN 3KVA/24V avec batterie et panneaux, pour ménages moyens.'),
    ('KC-SOLAR-HOME-6-2KVA',       'Onduleur hybride E-SUN 6.2KVA BD/48V avec batterie et panneaux.'),
    ('KC-SOLAR-HOME-3KVA-STANDARD','ALPHA-ESS 3KVA/5.12kWh avec panneaux, pour ménages moyens.'),
    ('KC-SOLAR-BUSINESS-10-2KVA',  'Onduleur hybride E-SUN 10.2KVA BD/48V avec batterie et panneaux, pour bureaux, écoles et églises.'),
    ('KC-SOLAR-BUSINESS-11KVA',    'Onduleur hybride triphasé SUNIN 11KVA/48V avec batterie et panneaux, pour églises et hôtels.'),
    ('KC-SOLAR-PREMIUM-6KW',       'Système hybride intégré ALPHA-ESS 6KW/10kWh avec panneaux.'),
    ('KC-SOLAR-PREMIUM-12KW',      'Onduleur hybride triphasé SUNIN 12KW/48V avec batterie et panneaux.')
) as tr(sku, short_description)
join public.products pr on pr.sku = tr.sku
on conflict (entity_type, entity_id, field_name, locale) do update
  set value = excluded.value,
      state = 'translated',
      translated_at = now(),
      updated_at = now()
  where public.content_translations.value = ''
    and public.content_translations.state = 'pending';

insert into public.content_translations
  (entity_type, entity_id, field_name, locale, value, state, source_locale, translated_at)
select
  'product', pr.id, 'description', 'fr', tr.description, 'translated', 'en', now()
from (
  values
    ('KC-SOLAR-STARTER-500', E'ESS tout-en-un abordable (ESS et panneaux solaires uniquement) pour l''éclairage LED, une télévision, la charge de téléphones et d''ordinateurs portables, un routeur Wi-Fi et un petit ventilateur.\n\nComprend : ESS tout-en-un SAKO 500W/1kWh (onduleur et batterie intégrés) ; 1 x panneau solaire SK-600WD, 600W, garantie 10 ans ; fixation, câblage, protection et installation.'),
    ('KC-SOLAR-STARTER-1000', E'Système d''entrée de gamme au meilleur rapport qualité-prix : les mêmes charges que le Starter 500 plus un petit congélateur ou des appareils supplémentaires.\n\nComprend : SAKO ALPHA-I-ESS 1000W/2kWh (onduleur et batterie intégrés) ; 2 x panneaux solaires SK-600WD, 600W, garantie 10 ans ; fixation, câblage, protection et installation.'),
    ('KC-SOLAR-HOME-3KVA', E'Pour l''éclairage, une télévision, un réfrigérateur, des ventilateurs, des routeurs et des ordinateurs portables.\n\nComprend : onduleur hors réseau E-SUN 3KVA/24V ; 2 x batteries au lithium LI MAX 12,8V/100AH (banc 24V) ; 2 x panneaux solaires SK-600WD (600W chacun) ; fixation, câblage, protection et installation.'),
    ('KC-SOLAR-HOME-6-2KVA', E'Le système moyen le plus demandé : ajoute une pompe à eau et davantage d''équipements domestiques ou de bureau.\n\nComprend : onduleur hybride E-SUN 6.2KVA BD/48V, double sortie CA ; 1 x batterie au lithium Li-SUN 51,2V/100AH 5kWh ; 3 x panneaux solaires SK-600WD (600W chacun) ; fixation, câblage, protection et installation.'),
    ('KC-SOLAR-HOME-3KVA-STANDARD', E'Ajoute une pompe à eau, un réfrigérateur, des ventilateurs, une télévision, l''éclairage, des ordinateurs portables et la climatisation.\n\nComprend : 1 x ALPHA-ESS 3KVA/5.12KWH ; 4 x panneaux solaires SK-600WD (600W chacun) ; fixation, câblage, protection et installation.'),
    ('KC-SOLAR-BUSINESS-10-2KVA', E'Gère plusieurs téléviseurs, réfrigérateurs, un congélateur, la vidéosurveillance, des ordinateurs et la climatisation.\n\nComprend : onduleur hybride E-SUN 10.2KVA BD/48V, double sortie CA ; 1 x batterie au lithium Li-SUN 51,2V/300AH 15kWh ; 6 x panneaux solaires SK-600WD (600W chacun) ; fixation, câblage, protection et installation.'),
    ('KC-SOLAR-BUSINESS-11KVA', E'Pour la climatisation, les machines à laver, les pompes à eau et les charges de bureau lourdes.\n\nComprend : onduleur hybride SUNPOLO-GN 11KVA/48V, entrées réseau et groupe électrogène ; 1 x batterie au lithium Li-SUN 51,2V/600AH 30kWh ; 10 x panneaux solaires SK-600WD (600W chacun) ; fixation, câblage, protection et installation.'),
    ('KC-SOLAR-PREMIUM-6KW', E'Sauvegarde complète pour une maison ou un petit commerce.\n\nComprend : onduleur hybride et batterie SAKO ALPHA-ESS 6KW/10kWh (intégrés) ; 10 x panneaux solaires SK-600WD (600W chacun) ; fixation, câblage, protection et installation.'),
    ('KC-SOLAR-PREMIUM-12KW', E'Pour les charges industrielles et commerciales lourdes des usines et des hôpitaux.\n\nComprend : onduleur hybride triphasé SUNIN 12KW/48V, IP67, Wi-Fi ; 2 x batteries au lithium Li-SUN 51,2V/600AH 30kWh ; 16 x panneaux solaires SK-600WD (600W chacun) ; fixation, câblage, protection et installation.')
) as tr(sku, description)
join public.products pr on pr.sku = tr.sku
on conflict (entity_type, entity_id, field_name, locale) do update
  set value = excluded.value,
      state = 'translated',
      translated_at = now(),
      updated_at = now()
  where public.content_translations.value = ''
    and public.content_translations.state = 'pending';

insert into public.product_slugs (product_id, locale, slug)
select pr.id, 'fr', tr.slug
from (
  values
    ('KC-SOLAR-STARTER-500',       'kit-starter-500'),
    ('KC-SOLAR-STARTER-1000',      'kit-starter-1000'),
    ('KC-SOLAR-HOME-3KVA',         'kit-maison-3kva'),
    ('KC-SOLAR-HOME-6-2KVA',       'kit-maison-6-2kva'),
    ('KC-SOLAR-HOME-3KVA-STANDARD','kit-maison-3kva-standard'),
    ('KC-SOLAR-BUSINESS-10-2KVA',  'kit-entreprise-10-2kva'),
    ('KC-SOLAR-BUSINESS-11KVA',    'kit-entreprise-11kva'),
    ('KC-SOLAR-PREMIUM-6KW',       'kit-premium-6kw'),
    ('KC-SOLAR-PREMIUM-12KW',      'kit-premium-12kw')
) as tr(sku, slug)
join public.products pr on pr.sku = tr.sku
on conflict (product_id, locale) do nothing;

-- -----------------------------------------------------------------------------
-- 4. Stop a console caller removing or unpublishing a brochure-driven package.
--
-- The brochure pages are bundled data: they advertise all nine packages whether
-- or not a product row exists. Deleting or unpublishing the row therefore
-- silently breaks a public page rather than removing the package from sale. The
-- two surfaces have to change together, which is a code change and a migration,
-- not a click in the console.
--
-- A trusted context (`auth.uid()` is null — service role, psql, a migration, the
-- validation harness) is allowed through, which is what lets this migration
-- repair the catalogue. The same convention `forbid_unsanctioned_delete` uses.
-- -----------------------------------------------------------------------------
create or replace function public.protect_published_package_product()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.sku not like 'KC-SOLAR-%' or auth.uid() is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception
      'Solar package % is published from the brochure and cannot be deleted here; update the brochure data and ship a migration instead',
      old.sku
      using errcode = 'insufficient_privilege';
  end if;

  if old.publish_state = 'published' and new.publish_state <> 'published' then
    raise exception
      'Solar package % is published from the brochure and cannot be unpublished here; update the brochure data and ship a migration instead',
      old.sku
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

comment on function public.protect_published_package_product is
  'Refuses a console delete or unpublish of a brochure-driven solar package product. A trusted context may still repair the catalogue.';

drop trigger if exists products_protect_package_delete on public.products;
create trigger products_protect_package_delete
  before delete on public.products
  for each row execute function public.protect_published_package_product();

drop trigger if exists products_protect_package_unpublish on public.products;
create trigger products_protect_package_unpublish
  before update of publish_state on public.products
  for each row execute function public.protect_published_package_product();

-- Supabase grants EXECUTE on a new function to anon/authenticated by default.
-- A trigger function is not called through PostgREST, so the grant is only
-- surface; the Phase 12 default-deny is restated here for the new function.
revoke all on function public.protect_published_package_product() from public, anon, authenticated;
grant execute on function public.protect_published_package_product() to service_role;

-- -----------------------------------------------------------------------------
-- 5. Assert the catalogue is whole, published and illustrated.
-- -----------------------------------------------------------------------------
do $$
declare
  v_missing text;
  v_unpublished text;
  v_unillustrated text;
begin
  select string_agg(expected.sku, ', ')
  into v_missing
  from (
    values
      ('KC-SOLAR-STARTER-500'),
      ('KC-SOLAR-STARTER-1000'),
      ('KC-SOLAR-HOME-3KVA'),
      ('KC-SOLAR-HOME-6-2KVA'),
      ('KC-SOLAR-HOME-3KVA-STANDARD'),
      ('KC-SOLAR-BUSINESS-10-2KVA'),
      ('KC-SOLAR-BUSINESS-11KVA'),
      ('KC-SOLAR-PREMIUM-6KW'),
      ('KC-SOLAR-PREMIUM-12KW')
  ) as expected(sku)
  where not exists (
    select 1 from public.products p where p.sku = expected.sku
  );

  if v_missing is not null then
    raise exception 'VALIDATION FAIL: solar package products missing: %', v_missing;
  end if;

  select string_agg(p.sku, ', ')
  into v_unpublished
  from public.products p
  where p.sku like 'KC-SOLAR-%'
    and p.publish_state <> 'published';

  if v_unpublished is not null then
    raise exception 'VALIDATION FAIL: solar package products not published: %', v_unpublished;
  end if;

  select string_agg(p.sku, ', ')
  into v_unillustrated
  from public.products p
  where p.sku like 'KC-SOLAR-%'
    and not exists (
      select 1 from public.product_media m where m.product_id = p.id
    );

  if v_unillustrated is not null then
    raise exception 'VALIDATION FAIL: solar package products without media: %', v_unillustrated;
  end if;

  raise notice 'PASS  all nine solar package products exist, are published and carry media';
end
$$;
