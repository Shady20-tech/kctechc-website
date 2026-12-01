-- =============================================================================
-- An identity document AND a face video are required before a KYC application
-- can be approved.
--
-- The website enforces this in the applicant flow (`KYC_PRIMARY_IDENTITY_KINDS`
-- is id_front | passport | drivers_license, plus a face video). The mobile
-- client only required "at least one document", so an application can reach the
-- review queue with no liveness evidence at all.
--
-- The decision is the right boundary. `approve_kyc_application()` updates this
-- row, so a BEFORE UPDATE trigger refuses the approval and the whole RPC -
-- including the membership grant - rolls back. Submission is untouched, so no
-- existing client breaks when an applicant saves a draft or submits.
-- =============================================================================

create or replace function public.require_kyc_evidence_before_approval()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' then
    if not exists (
      select 1
      from public.real_estate_kyc_documents d
      where d.application_id = new.id
        and d.kind in ('id_front', 'passport', 'drivers_license')
    ) then
      raise exception 'An identity document (national ID front, passport or driver licence) is required before this application can be approved.'
        using errcode = '23514';
    end if;

    if not exists (
      select 1
      from public.real_estate_kyc_documents d
      where d.application_id = new.id
        and d.kind = 'face_video'
    ) then
      raise exception 'A face video is required before this application can be approved.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

comment on function public.require_kyc_evidence_before_approval() is
  'Refuses approval of a KYC application that carries no primary identity document or no face video.';

drop trigger if exists real_estate_kyc_applications_require_evidence
  on public.real_estate_kyc_applications;

create trigger real_estate_kyc_applications_require_evidence
  before update of status on public.real_estate_kyc_applications
  for each row execute function public.require_kyc_evidence_before_approval();

-- Postgres does not check EXECUTE for a trigger function, but the grant is
-- still surface, and the Phase 12 default-deny rule expects a new function to be
-- classified in the migration that creates it.
revoke all on function public.require_kyc_evidence_before_approval()
  from public, anon, authenticated;
