-- =============================================================================
-- Behavioural validation of the checkout admission queue.
--
-- Proves the database half of `src/lib/orders/checkout-actions.ts`: that a burst
-- of checkouts is admitted a few at a time, in arrival order, that a full queue
-- refuses rather than growing without bound, that releasing a slot promotes the
-- oldest waiter, that a request that died gives its slot back, and that none of
-- it is reachable from a browser key.
--
-- Run after the migrations, on the harness created by `00_supabase_shim.sql`.
-- =============================================================================
\set ON_ERROR_STOP on

-- Nothing may be left over from an earlier run.
delete from public.checkout_queue;

-- -----------------------------------------------------------------------------
-- 1. The queue is service-role only.
--
-- The table has RLS enabled with no policy, which denies every browser read and
-- write, and the grants are removed as well. The functions are revoked from both
-- named roles: Supabase grants EXECUTE to `anon` and `authenticated` on every new
-- public function by default, and a PUBLIC-only revoke leaves those in place.
-- -----------------------------------------------------------------------------
do $$
declare
  v_relrowsecurity boolean;
  v_policies integer;
begin
  select c.relrowsecurity into v_relrowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'checkout_queue';

  if v_relrowsecurity is not true then
    raise exception 'VALIDATION FAIL: checkout_queue does not have RLS enabled';
  end if;

  select count(*) into v_policies
    from pg_policies
   where schemaname = 'public' and tablename = 'checkout_queue';
  if v_policies <> 0 then
    raise exception 'VALIDATION FAIL: checkout_queue has % policies; it must have none', v_policies;
  end if;

  if has_table_privilege('anon', 'public.checkout_queue', 'SELECT')
     or has_table_privilege('authenticated', 'public.checkout_queue', 'INSERT') then
    raise exception 'VALIDATION FAIL: a browser role holds a grant on checkout_queue';
  end if;

  if not has_table_privilege('service_role', 'public.checkout_queue', 'SELECT') then
    raise exception 'VALIDATION FAIL: service_role cannot read checkout_queue';
  end if;

  raise notice 'PASS  checkout_queue is service-role only';
end
$$;

do $$
declare
  v_browser_roles text[] := array['anon', 'authenticated'];
  v_functions text[] := array[
    'checkout_queue_admit(uuid,uuid,integer,integer,integer)',
    'checkout_queue_status(bigint,integer,integer)',
    'checkout_queue_leave(bigint,integer)',
    'checkout_queue_promote(integer)',
    'checkout_queue_lock_key()'
  ];
  v_role text;
  v_function text;
begin
  foreach v_role in array v_browser_roles loop
    foreach v_function in array v_functions loop
      if has_function_privilege(v_role, 'public.' || v_function, 'EXECUTE') then
        raise exception 'VALIDATION FAIL: % may execute public.%', v_role, v_function;
      end if;
    end loop;
  end loop;

  foreach v_function in array v_functions loop
    if not has_function_privilege('service_role', 'public.' || v_function, 'EXECUTE') then
      raise exception 'VALIDATION FAIL: service_role cannot execute public.%', v_function;
    end if;
  end loop;

  raise notice 'PASS  the queue functions are service-role only';
end
$$;

-- -----------------------------------------------------------------------------
-- 2. A burst is admitted a few at a time, in arrival order.
--
-- Six requests arrive with a concurrency of two. The first two are admitted; the
-- rest wait, and their reported positions count the waiters ahead of them.
-- -----------------------------------------------------------------------------
do $$
declare
  v_tickets bigint[] := '{}';
  v_admitted boolean;
  v_position integer;
  v_reason text;
  v_ticket bigint;
  v_i integer;
begin
  delete from public.checkout_queue;

  for v_i in 1..6 loop
    select q.ticket_id, q.admitted, q.queue_position, q.reason
      into v_ticket, v_admitted, v_position, v_reason
      from public.checkout_queue_admit(null, null, 2, 60, 90) q;

    if v_ticket is null then
      raise exception 'VALIDATION FAIL: no ticket for request %', v_i;
    end if;
    v_tickets := v_tickets || v_ticket;

    if v_i <= 2 and not v_admitted then
      raise exception 'VALIDATION FAIL: request % was not admitted while a slot was free', v_i;
    end if;
    if v_i > 2 and v_admitted then
      raise exception 'VALIDATION FAIL: request % was admitted beyond the bound of 2', v_i;
    end if;
    if v_i > 2 and v_position is distinct from v_i - 2 then
      raise exception 'VALIDATION FAIL: request % reported position %, expected %',
        v_i, v_position, v_i - 2;
    end if;
  end loop;

  if (select count(*) from public.checkout_queue where state = 'processing') <> 2 then
    raise exception 'VALIDATION FAIL: expected exactly 2 processing tickets';
  end if;

  raise notice 'PASS  a burst of six is admitted two at a time, in arrival order';
end
$$;

-- -----------------------------------------------------------------------------
-- 3. A full queue refuses instead of growing.
-- -----------------------------------------------------------------------------
do $$
declare
  v_admitted boolean;
  v_reason text;
  v_count integer;
begin
  select count(*) into v_count from public.checkout_queue where state = 'waiting';
  if v_count <> 4 then
    raise exception 'VALIDATION FAIL: expected 4 waiters before the cap check, found %', v_count;
  end if;

  select q.admitted, q.reason into v_admitted, v_reason
    from public.checkout_queue_admit(null, null, 2, 4, 90) q;

  if v_admitted or v_reason is distinct from 'full' then
    raise exception 'VALIDATION FAIL: a full queue answered % / % instead of refusing',
      v_admitted, v_reason;
  end if;

  if (select count(*) from public.checkout_queue) <> 6 then
    raise exception 'VALIDATION FAIL: a refused request still left a ticket behind';
  end if;

  raise notice 'PASS  a full queue refuses rather than growing without bound';
end
$$;

-- -----------------------------------------------------------------------------
-- 4. Releasing a slot promotes the oldest waiter, and only that one.
-- -----------------------------------------------------------------------------
do $$
declare
  v_first bigint;
  v_last bigint;
  v_oldest_waiter bigint;
  v_admitted boolean;
begin
  select min(ticket) into v_first from public.checkout_queue where state = 'processing';
  select max(ticket) into v_last from public.checkout_queue;
  -- Read the head of the queue before the release: after it, that ticket is
  -- processing, so "the oldest waiter" can no longer be derived from the table.
  select min(ticket) into v_oldest_waiter
    from public.checkout_queue where state = 'waiting';

  perform public.checkout_queue_leave(v_first, 2);

  if exists (select 1 from public.checkout_queue where ticket = v_first) then
    raise exception 'VALIDATION FAIL: the released ticket is still queued';
  end if;

  if not exists (
    select 1 from public.checkout_queue
     where ticket = v_oldest_waiter and state = 'processing'
  ) then
    raise exception 'VALIDATION FAIL: the freed slot did not go to the oldest waiter (%)',
      v_oldest_waiter;
  end if;

  if (select count(*) from public.checkout_queue where state = 'processing') <> 2 then
    raise exception 'VALIDATION FAIL: releasing a slot did not leave exactly 2 processing';
  end if;

  -- A waiter further back is still waiting: one release must not admit two.
  select q.admitted into v_admitted
    from public.checkout_queue_status(v_last, 2, 90) q;
  if v_admitted then
    raise exception 'VALIDATION FAIL: one released slot admitted a second waiter';
  end if;

  raise notice 'PASS  releasing a slot promotes the oldest waiter only';
end
$$;

-- -----------------------------------------------------------------------------
-- 5. A ticket that no longer exists is reported as expired, not admitted.
--
-- The application turns this into "please try again". Reporting admission would
-- be a way to bypass the bound with a made-up ticket.
-- -----------------------------------------------------------------------------
do $$
declare
  v_admitted boolean;
  v_expired boolean;
begin
  select q.admitted, q.expired into v_admitted, v_expired
    from public.checkout_queue_status(9223372036854775807, 2, 90) q;

  if v_admitted or not v_expired then
    raise exception 'VALIDATION FAIL: an unknown ticket answered admitted=% expired=%',
      v_admitted, v_expired;
  end if;

  raise notice 'PASS  an unknown ticket is reported as expired';
end
$$;

-- -----------------------------------------------------------------------------
-- 6. A request that died gives its slot back.
--
-- There is no cron sweeping the queue, so this is the only recovery mechanism: a
-- ticket older than the stale window is deleted by the next admit/status call.
-- -----------------------------------------------------------------------------
do $$
declare
  v_processing integer;
begin
  insert into public.checkout_queue (state, created_at, started_at)
  values ('processing', now() - interval '10 minutes', now() - interval '10 minutes');

  perform public.checkout_queue_status(
    (select min(ticket) from public.checkout_queue), 2, 90);

  if exists (
    select 1 from public.checkout_queue where created_at < now() - interval '5 minutes'
  ) then
    raise exception 'VALIDATION FAIL: a stale ticket survived pruning';
  end if;

  select count(*) into v_processing from public.checkout_queue where state = 'processing';
  if v_processing <> 2 then
    raise exception 'VALIDATION FAIL: expected 2 processing after pruning, found %', v_processing;
  end if;

  raise notice 'PASS  a stale ticket is pruned and its slot returns';
end
$$;

-- Leave the database as it was found.
delete from public.checkout_queue;

do $$
begin
  raise notice 'PASS  checkout admission queue behaves as designed';
end
$$;
