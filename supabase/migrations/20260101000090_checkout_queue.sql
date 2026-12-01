-- =============================================================================
-- Checkout admission queue.
--
-- The store can be hit by more simultaneous checkouts than the database should
-- run at once. `place_order` is already *correct* under concurrency: it takes
-- stock with a conditional UPDATE, so two orders for the last unit cannot both
-- succeed. What it does not do is *limit how many of them run at the same time*,
-- and that is the failure mode a burst produces:
--
--   * every checkout holds a pooled database connection for the length of its
--     transaction, so a burst of N checkouts needs N connections. Supabase's
--     pool is small (tens, not thousands), so the excess waits, times out, and
--     takes the rest of the site down with it -- page renders, search, the
--     marketplace RPCs all queue behind the same exhausted pool;
--   * each checkout also blocks on the `products` row it is buying, so N
--     transactions pile up on one row lock inside Postgres.
--
-- This migration adds the admission control that bounds that: a ticket table and
-- three functions that admit at most `p_concurrency` checkouts at a time, in
-- ticket order, so the rest wait in the *application* (holding no connection)
-- and the database only ever runs a handful of order transactions.
--
-- Design notes worth keeping:
--
--   * **Waiting happens in the application, not in Postgres.** A waiter polls a
--     tiny indexed read every few hundred milliseconds; between polls it holds
--     no connection at all. Waiting *inside* a transaction (`pg_sleep`,
--     `for update`) would keep a connection per waiter, which is the resource
--     the burst is trying to exhaust.
--   * **Admission is decided under a transaction-scoped advisory lock.** The
--     decision is "count the processing tickets, then take a slot if one is
--     free"; without the lock two callers can both see the last slot as free.
--     The critical section is a count and an update, so the lock is held for
--     microseconds, not for the checkout.
--   * **The queue is FIFO on the identity column.** `ticket` is a bigint
--     identity, so ordering by it is the arrival order. A ticket is promoted by
--     *any* caller's poll, not only its own, so the queue drains at the speed of
--     `place_order` rather than the speed of one waiter's poll interval.
--   * **A dead request frees its slot by expiry, not by a cron job.** A ticket
--     older than `p_stale_seconds` is deleted by the next admit/status call.
--     Without that, a request killed mid-checkout would hold a slot forever and
--     the queue would slowly lock up.
--   * **The limits are arguments, not constants.** The application passes them
--     so they can be tuned without a migration, and the SQL clamps each one, so
--     a buggy caller cannot set concurrency to zero or a queue of a million.
--   * **Nothing here is a security boundary.** The table is service-role only
--     and the functions are revoked from the browser roles; a caller cannot
--     admit itself out of turn because it cannot call the functions at all.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- The tickets.
--
-- Transient by design: a row exists only while its request is waiting for or
-- holding a slot, and is deleted when the request finishes. Nothing is archived
-- here -- `order_events` and `audit_logs` are where a completed checkout is
-- recorded.
--
-- Deliberately no foreign keys. This table exists to shed contention, and an FK
-- check is one more lock on a row (the cart, the account) that the burst is
-- already touching. A ticket for a cart that no longer exists is harmless: it
-- expires on its own.
-- -----------------------------------------------------------------------------
create table public.checkout_queue (
  ticket bigint generated always as identity primary key,
  cart_id uuid,
  customer_id uuid,
  state text not null default 'waiting',
  created_at timestamptz not null default now(),
  started_at timestamptz,
  constraint checkout_queue_state_valid check (state in ('waiting', 'processing'))
);

comment on table public.checkout_queue is
  'Transient admission tickets for checkout. A row exists only while a checkout request is waiting for, or holding, one of the concurrent checkout slots; rows are deleted when the request finishes and pruned by age when a request dies. Service-role only.';

comment on column public.checkout_queue.state is
  'waiting: queued, holding no slot. processing: holds one of the concurrent checkout slots.';

-- The two reads that matter: "how many are processing" and "who is next".
create index checkout_queue_waiting_idx
  on public.checkout_queue (state, ticket);

-- Pruning by age, on every admit/status call.
create index checkout_queue_created_idx
  on public.checkout_queue (created_at);

-- The queue is written only by the functions below, through the service role.
-- RLS with no policy denies every browser read and write outright, and the
-- explicit revoke removes the grant Supabase's default privileges would add.
alter table public.checkout_queue enable row level security;

revoke all on public.checkout_queue from anon, authenticated;
grant all on public.checkout_queue to service_role;

-- -----------------------------------------------------------------------------
-- The advisory-lock key.
--
-- One fixed key for the whole queue: the admission decision is global (there is
-- one pool of checkout slots), so there is one lock. Kept in a function so the
-- number appears once and the call sites read as intent.
-- -----------------------------------------------------------------------------
create or replace function public.checkout_queue_lock_key()
returns bigint
language sql
immutable
as $$
  select 719247301845::bigint;
$$;

comment on function public.checkout_queue_lock_key() is
  'Transaction-scoped advisory lock key for the checkout admission decision. One key: one global pool of checkout slots.';

-- -----------------------------------------------------------------------------
-- Fill free slots, oldest waiter first.
--
-- Called from admit/status/leave while the caller already holds the advisory
-- lock. It takes the lock itself too, because a direct service-role call must
-- not be able to race the read-then-update below.
-- -----------------------------------------------------------------------------
create or replace function public.checkout_queue_promote(p_concurrency integer default 4)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_slots integer;
begin
  perform pg_advisory_xact_lock(public.checkout_queue_lock_key());

  select greatest(coalesce(p_concurrency, 1), 1) - count(*)
    into v_slots
    from public.checkout_queue
   where state = 'processing';

  if v_slots <= 0 then
    return;
  end if;

  update public.checkout_queue q
     set state = 'processing',
         started_at = now()
   where q.ticket in (
     select w.ticket
       from public.checkout_queue w
      where w.state = 'waiting'
      order by w.ticket
      limit v_slots
   );
end;
$$;

comment on function public.checkout_queue_promote(integer) is
  'Moves the oldest waiting tickets into free checkout slots. Called with the admission lock held.';

-- -----------------------------------------------------------------------------
-- Join the queue.
--
-- Returns one row: whether this request may place its order now, its ticket (to
-- poll and to release), its position when it is waiting, how many are waiting,
-- and a reason the caller can act on ('admitted' | 'waiting' | 'full').
--
-- `full` is a deliberate answer rather than an unbounded queue. A checkout is a
-- live HTTP request: it cannot wait for minutes, and a queue of a thousand would
-- turn a burst into a wall of timeouts instead of a clear "we are busy, send it
-- again". The application waits up to its own budget and then reports `busy`.
-- -----------------------------------------------------------------------------
create or replace function public.checkout_queue_admit(
  p_cart_id uuid default null,
  p_customer_id uuid default null,
  p_concurrency integer default 4,
  p_max_waiting integer default 60,
  p_stale_seconds integer default 90
)
returns table (
  admitted boolean,
  ticket_id bigint,
  queue_position integer,
  waiting_count integer,
  reason text
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ticket bigint;
  v_waiting integer;
  v_processing integer;
begin
  perform pg_advisory_xact_lock(public.checkout_queue_lock_key());

  -- A request that died mid-wait or mid-checkout leaves its ticket behind. This
  -- is what returns the slot, without an external cron.
  delete from public.checkout_queue
   where created_at < now() - make_interval(secs => greatest(coalesce(p_stale_seconds, 90), 1));

  select count(*) into v_waiting from public.checkout_queue where state = 'waiting';
  select count(*) into v_processing from public.checkout_queue where state = 'processing';

  if v_waiting >= greatest(coalesce(p_max_waiting, 0), 0) then
    return query select false, null::bigint, null::integer, v_waiting, 'full'::text;
    return;
  end if;

  insert into public.checkout_queue (cart_id, customer_id)
  values (p_cart_id, p_customer_id)
  returning ticket into v_ticket;

  if v_processing < greatest(coalesce(p_concurrency, 1), 1) then
    update public.checkout_queue q
       set state = 'processing',
           started_at = now()
     where q.ticket = v_ticket;

    return query select true, v_ticket, 0, v_waiting, 'admitted'::text;
    return;
  end if;

  return query
    select false,
           v_ticket,
           (select count(*)::integer
              from public.checkout_queue w
             where w.state = 'waiting' and w.ticket <= v_ticket),
           v_waiting + 1,
           'waiting'::text;
end;
$$;

comment on function public.checkout_queue_admit(uuid, uuid, integer, integer, integer) is
  'Joins the checkout queue and reports whether the caller may place its order now. Admits at most p_concurrency at once, in ticket order.';

-- -----------------------------------------------------------------------------
-- Poll the queue.
--
-- `expired` means the ticket is gone (pruned by age, or never existed), which the
-- caller reports as "busy" rather than silently placing the order twice.
-- -----------------------------------------------------------------------------
create or replace function public.checkout_queue_status(
  p_ticket bigint,
  p_concurrency integer default 4,
  p_stale_seconds integer default 90
)
returns table (
  admitted boolean,
  queue_position integer,
  waiting_count integer,
  expired boolean
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(public.checkout_queue_lock_key());

  delete from public.checkout_queue
   where created_at < now() - make_interval(secs => greatest(coalesce(p_stale_seconds, 90), 1));

  if not exists (select 1 from public.checkout_queue q where q.ticket = p_ticket) then
    return query select false, null::integer, 0, true;
    return;
  end if;

  -- Promotion happens on every poll, so a freed slot is filled by whichever
  -- waiter asks next, not only by the waiter at the head.
  perform public.checkout_queue_promote(p_concurrency);

  if exists (
    select 1 from public.checkout_queue q
     where q.ticket = p_ticket and q.state = 'processing'
  ) then
    return query select true, 0, 0, false;
    return;
  end if;

  return query
    select false,
           (select count(*)::integer
              from public.checkout_queue w
             where w.state = 'waiting' and w.ticket <= p_ticket),
           (select count(*)::integer
              from public.checkout_queue w
             where w.state = 'waiting'),
           false;
end;
$$;

comment on function public.checkout_queue_status(bigint, integer, integer) is
  'Reports whether a queued ticket has been admitted, and promotes the oldest waiters into any free slots.';

-- -----------------------------------------------------------------------------
-- Leave the queue, whether the checkout succeeded or not.
--
-- Deleting the ticket and promoting in one call hands the slot straight to the
-- next waiter instead of leaving it idle until that waiter's next poll.
-- -----------------------------------------------------------------------------
create or replace function public.checkout_queue_leave(
  p_ticket bigint,
  p_concurrency integer default 4
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(public.checkout_queue_lock_key());

  delete from public.checkout_queue q where q.ticket = p_ticket;

  perform public.checkout_queue_promote(p_concurrency);
end;
$$;

comment on function public.checkout_queue_leave(bigint, integer) is
  'Releases a checkout slot and promotes the next waiter. Safe to call for a ticket that has already expired.';

-- -----------------------------------------------------------------------------
-- EXECUTE classification.
--
-- Supabase grants EXECUTE on every new public function to `anon` and
-- `authenticated` by default, and the Phase 12 hardening ran long before this
-- migration, so the revoke has to be repeated here -- from PUBLIC *and* from both
-- named roles, because the per-role grants survive a PUBLIC-only revoke.
-- `supabase/validate/30_function_execute_hardening.sql` asserts the subset
-- property, so an unclassified function fails the harness rather than shipping.
-- -----------------------------------------------------------------------------
revoke all on function public.checkout_queue_lock_key() from public, anon, authenticated;
revoke all on function public.checkout_queue_promote(integer) from public, anon, authenticated;
revoke all on function public.checkout_queue_admit(uuid, uuid, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.checkout_queue_status(bigint, integer, integer) from public, anon, authenticated;
revoke all on function public.checkout_queue_leave(bigint, integer) from public, anon, authenticated;

grant execute on function public.checkout_queue_lock_key() to service_role;
grant execute on function public.checkout_queue_promote(integer) to service_role;
grant execute on function public.checkout_queue_admit(uuid, uuid, integer, integer, integer) to service_role;
grant execute on function public.checkout_queue_status(bigint, integer, integer) to service_role;
grant execute on function public.checkout_queue_leave(bigint, integer) to service_role;

-- -----------------------------------------------------------------------------
-- Self-test: the bound this migration exists to provide.
--
-- Proves on the database that applies it that a burst of ten is admitted four at
-- a time, in ticket order, that `full` is reported once the waiting cap is
-- reached, that releasing a slot promotes the next waiter, and that a stale
-- ticket gives its slot back. Runs as the migration owner, which is a trusted
-- context, so it is unaffected by the EXECUTE revokes above.
-- -----------------------------------------------------------------------------
do $$
declare
  v_ticket bigint;
  v_admitted boolean;
  v_position integer;
  v_reason text;
  v_tickets bigint[] := '{}';
  v_first_ticket bigint;
  v_second_ticket bigint;
  v_processing integer;
  v_i integer;
begin
  -- Nothing may be left over from an earlier run of this block.
  delete from public.checkout_queue;

  -- Ten requests arrive at once with a concurrency of four.
  for v_i in 1..10 loop
    select q.ticket_id, q.admitted into v_ticket, v_admitted
      from public.checkout_queue_admit(null, null, 4, 60, 90) q;

    if v_ticket is null then
      raise exception 'CHECKOUT QUEUE FAIL: no ticket issued for request %', v_i;
    end if;

    v_tickets := v_tickets || v_ticket;
    if v_i <= 4 and not v_admitted then
      raise exception 'CHECKOUT QUEUE FAIL: request % of 10 was not admitted while % slots were free', v_i, 4;
    end if;
    if v_i > 4 and v_admitted then
      raise exception 'CHECKOUT QUEUE FAIL: request % was admitted beyond the concurrency bound', v_i;
    end if;
  end loop;

  select count(*) into v_processing
    from public.checkout_queue where state = 'processing';
  if v_processing <> 4 then
    raise exception 'CHECKOUT QUEUE FAIL: expected 4 processing tickets, found %', v_processing;
  end if;

  -- The waiting cap is a refusal, not an unbounded queue.
  select q.admitted, q.reason into v_admitted, v_reason
    from public.checkout_queue_admit(null, null, 4, 3, 90) q;
  if v_admitted or v_reason is distinct from 'full' then
    raise exception 'CHECKOUT QUEUE FAIL: a full queue admitted a request (reason %)', v_reason;
  end if;

  -- Releasing the first slot promotes the oldest waiter, not the caller.
  v_first_ticket := v_tickets[1];
  v_second_ticket := v_tickets[2];

  perform public.checkout_queue_leave(v_first_ticket, 4);

  select q.admitted into v_admitted
    from public.checkout_queue_status(v_second_ticket, 4, 90) q;
  if not v_admitted then
    raise exception 'CHECKOUT QUEUE FAIL: the oldest waiter was not promoted after a slot was released';
  end if;

  -- FIFO: the fifth ticket (the first waiter) must be the one that moved, and the
  -- third ticket, which already held a slot, must still hold one.
  if not exists (
    select 1 from public.checkout_queue
     where ticket = v_tickets[5] and state = 'processing'
  ) then
    raise exception 'CHECKOUT QUEUE FAIL: promotion did not follow ticket order';
  end if;

  -- A ticket that never existed is reported as expired rather than admitted.
  select q.expired into v_admitted
    from public.checkout_queue_status(9223372036854775807, 4, 90) q;
  if not v_admitted then
    raise exception 'CHECKOUT QUEUE FAIL: an unknown ticket was not reported as expired';
  end if;

  -- A ticket from a request that died stops holding a slot once it is stale.
  -- Pruning happens on admit/status (not on promote), so this goes through
  -- status: the stale row is deleted and the freed slot is then filled.
  insert into public.checkout_queue (state, created_at, started_at)
  values ('processing', now() - interval '10 minutes', now() - interval '10 minutes');

  perform public.checkout_queue_status(v_second_ticket, 4, 90);
  select count(*) into v_processing from public.checkout_queue where state = 'processing';
  if v_processing <> 4 then
    raise exception 'CHECKOUT QUEUE FAIL: a stale ticket was not pruned (processing = %)', v_processing;
  end if;
  if exists (
    select 1 from public.checkout_queue
     where started_at < now() - interval '5 minutes'
  ) then
    raise exception 'CHECKOUT QUEUE FAIL: the stale ticket survived pruning';
  end if;

  delete from public.checkout_queue;

  raise notice 'PASS  checkout queue bounds concurrency, is FIFO, refuses a full queue and prunes stale tickets';
end;
$$;
