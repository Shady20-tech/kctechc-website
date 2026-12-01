-- =============================================================================
-- Record every listing review decision in `audit_logs`.
--
-- Neither client audited an approve/reject: `review_listing_submission()` and
-- the mobile client's `team-review-listing` Edge Function both write
-- `listing_submissions` directly, so a property approval or rejection left no
-- trail. A trigger on the decision is the only place that covers every writer,
-- and it can name the reviewer because `reviewed_by` is set by the decision.
--
-- The insert is exception-guarded: an audit failure must not undo a decision
-- that has already been taken. `audit_logs.entity_id` is text, hence the cast.
-- =============================================================================

create or replace function public.audit_listing_submission_decision()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status is distinct from old.status
     and new.status in ('approved', 'rejected', 'changes_requested') then
    begin
      insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
      values (
        coalesce(auth.uid(), new.reviewed_by),
        'listing_review_' || new.status::text,
        'listing_submission',
        new.id::text,
        jsonb_build_object(
          'listing_id', new.listing_id,
          'decision', new.status::text,
          'reviewed_by', new.reviewed_by,
          'review_notes', new.review_notes
        )
      );
    exception
      when others then null;
    end;
  end if;

  return new;
end;
$$;

comment on function public.audit_listing_submission_decision() is
  'Writes an audit_logs row when a listing submission reaches approved, rejected or changes_requested.';

drop trigger if exists listing_submissions_audit_decision on public.listing_submissions;

create trigger listing_submissions_audit_decision
  after update of status on public.listing_submissions
  for each row execute function public.audit_listing_submission_decision();

revoke all on function public.audit_listing_submission_decision()
  from public, anon, authenticated;
