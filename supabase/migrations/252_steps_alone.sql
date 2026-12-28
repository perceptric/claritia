-- Scheduled work that can't take each other down, and a list of what failed.
-- Every step of the minute's work ran in one transaction, so one bad row in one step undid all the others, for every
-- workspace, every minute. Now run_step gives each step its own: a step that fails is undone and noted, the rest are
-- kept. Inside a step, a row that fails is noted and skipped. ops_failures counts what failed, by kind and name, and
-- never holds customer data: worker-intel/jobs/opsAlerts.ts emails it to OPS_EMAIL.

create table public.ops_failures (
  kind text not null,
  name text not null,
  code text not null default '',
  n bigint not null default 0,
  -- How many of them the last email covered, and when one was last tried.
  told bigint not null default 0,
  tried_at timestamptz,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (kind, name)
);
alter table public.ops_failures enable row level security;
revoke all on public.ops_failures from public, anon, authenticated;

-- Count one failure. The code is a database code or a short word, never a message: those can hold customer data.
create function public.ops_fail(p_kind text, p_name text, p_code text default '', p_n int default 1) returns void
language sql security definer set search_path = public as $$
  insert into ops_failures (kind, name, code, n) values (left(p_kind, 40), left(p_name, 80), left(coalesce(p_code, ''), 40), greatest(p_n, 1))
  on conflict (kind, name) do update set n = ops_failures.n + excluded.n, code = excluded.code, last_at = now();
$$;

-- Failures not emailed yet, each kind and name at most once an hour. ops_told marks them once the email is sent.
create function public.ops_due() returns table (kind text, name text, code text, fresh bigint, n bigint, last_at timestamptz)
language sql security definer set search_path = public as $$
  update ops_failures f set tried_at = now()
  where f.n > f.told and (f.tried_at is null or f.tried_at < now() - interval '1 hour')
  returning f.kind, f.name, f.code, f.n - f.told, f.n, f.last_at;
$$;

create function public.ops_told(p_rows jsonb) returns void
language sql security definer set search_path = public as $$
  update ops_failures f set told = greatest(f.told, (r->>'n')::bigint)
  from jsonb_array_elements(p_rows) r where f.kind = r->>'kind' and f.name = r->>'name';
$$;

-- Run one step on its own: when it fails (or runs out of time), it's undone and noted, and the caller goes on.
create function public.run_step(p_name text, p_sql text) returns void
language plpgsql security definer set search_path = public as $$
begin
  execute p_sql;
exception when query_canceled or others then
  raise warning 'step % failed: % (%)', p_name, sqlerrm, sqlstate;
  perform ops_fail('step', p_name, sqlstate);
end;
$$;

create or replace function public.minute_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform run_step('fire_due_schedules', 'select fire_due_schedules()');
  if exists (select 1 from runs where status = 'queued' and created_at < now() - interval '20 seconds')
     or exists (select 1 from explorations where status = 'queued' and created_at < now() - interval '20 seconds')
     or exists (select 1 from plans where status = 'queued' and created_at < now() - interval '20 seconds')
     or exists (select 1 from jobs where kind in ('brand_scan', 'form_qa') and status = 'queued' and run_after < now() - interval '20 seconds') then
    perform run_step('wake_runner', 'select wake_runner()');
  end if;
  if exists (select 1 from github_checks where status = 'pending' and coalesce(synced_at, created_at) < now() - interval '1 minute') then
    perform run_step('github_sync', 'select github_sync()');
  end if;
  if exists (select 1 from alert_events where sent_at is null) then
    perform run_step('alerts_send', 'select alerts_send()');
  end if;
  perform run_step('sources_due', 'select sources_due()');
  perform run_step('nurture_advance', 'select nurture_advance(500)');
  perform run_step('sends_due', 'select sends_due()');
  if extract(minute from now())::int % 5 = 0 then
    perform run_step('segments_due', 'select segments_due()');
    perform run_step('domain_checks_due', 'select domain_checks_due()');
    perform run_step('nurture_enroll', 'select nurture_enroll(null)');
    perform run_step('lead_scores_due', 'select lead_scores_due()');
  end if;
  if extract(minute from now()) = 7 then
    perform run_step('prune_jobs', 'select prune_jobs()');
  end if;
  if extract(minute from now()) = 23 then
    perform run_step('deliveries_sweep', 'select deliveries_sweep()');
  end if;
  if extract(minute from now()) = 41 then
    perform run_step('form_checks_due', 'select form_checks_due()');
  end if;
end;
$function$;

create or replace function public.prune_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform run_step('prune_history', 'select prune_history()');
  perform run_step('prune_sync', 'select prune_sync()');
  perform run_step('prune ai_cache', $q$select prune_batch('public.ai_cache', format('created_at < %L', now() - interval '90 days'))$q$);
  perform run_step('prune submissions', $q$select prune_batch('public.submissions', format('spam and created_at < %L', now() - interval '7 days'))$q$);
  perform run_step('prune form_checks', $q$select prune_batch('public.form_checks', format('started_at < %L', now() - interval '90 days'))$q$);
end;
$function$;

create or replace function public.reports_nightly()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform run_step('first_touch_fill', 'select first_touch_fill()');
  perform run_step('prune form_seen', $q$select prune_batch('public.form_seen', format('at < %L', now() - interval '1 day'), 1000000)$q$);
  perform run_step('prune form_field_sessions', $q$select prune_batch('public.form_field_sessions', format('day < %L', current_date - interval '13 months'))$q$);
end;
$function$;

create or replace function public.workflows_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform run_step('workflow_scan', 'select workflow_scan()');
  perform run_step('workflow_due', 'select workflow_due()');
end;
$function$;

-- A row that fails is tried again in an hour, so it never holds up the rest.
create or replace function public.nurture_advance(p_limit integer DEFAULT 500)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e record;
  st nurture_steps;
  nxt nurture_steps;
  queued int := 0;
  wss uuid[] := '{}';
  w uuid;
begin
  for e in
    select x.*, n.status as n_status, n.exit_stages, n.topic_id, c.deleted_at as c_deleted, c.lifecycle, c.email_clean
    from nurture_enrollments x
    join nurtures n on n.id = x.nurture_id
    left join contacts c on c.id = x.contact_id
    where x.status = 'active' and x.next_at <= now() and n.status = 'live'
    order by x.next_at
    limit greatest(least(coalesce(p_limit, 500), 5000), 1)
    for update of x skip locked
  loop
    begin
      if e.c_deleted is not null or e.email_clean is null then
        update nurture_enrollments set status = 'exited', exit_reason = 'deleted', finished_at = now() where id = e.id;
        continue;
      end if;
      if e.lifecycle = any(e.exit_stages) then
        update nurture_enrollments set status = 'exited', exit_reason = 'reached_stage', finished_at = now() where id = e.id;
        continue;
      end if;
      if exists (select 1 from suppressions where workspace_id = e.workspace_id and email_clean = e.email_clean) then
        update nurture_enrollments set status = 'exited', exit_reason = 'suppressed', finished_at = now() where id = e.id;
        continue;
      end if;
      if e.topic_id is not null and exists (select 1 from subscriptions where contact_id = e.contact_id and topic_id = e.topic_id and status = 'unsubscribed') then
        update nurture_enrollments set status = 'exited', exit_reason = 'unsubscribed', finished_at = now() where id = e.id;
        continue;
      end if;
      select * into st from nurture_steps where nurture_id = e.nurture_id and position = e.step;
      if st.id is null then
        update nurture_enrollments set status = 'done', finished_at = now() where id = e.id;
        continue;
      end if;
      if st.approved_at is null then
        update nurture_enrollments set next_at = now() + interval '1 hour' where id = e.id;
        continue;
      end if;
      insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe)
      values (e.workspace_id, st.email_id, e.contact_id, e.email_clean, 'nurture:' || e.id::text || ':' || e.step::text)
      on conflict (workspace_id, dedupe) do nothing;
      queued := queued + 1;
      if not e.workspace_id = any(wss) then wss := wss || e.workspace_id; end if;
      select * into nxt from nurture_steps where nurture_id = e.nurture_id and position = e.step + 1;
      if nxt.id is null then
        update nurture_enrollments set step = e.step + 1, status = 'done', finished_at = now() where id = e.id;
      else
        update nurture_enrollments set step = e.step + 1, next_at = now() + make_interval(days => nxt.wait_days) where id = e.id;
      end if;
    exception when others then
      perform ops_fail('row', 'nurture_advance', sqlstate);
      update nurture_enrollments set next_at = now() + interval '1 hour' where id = e.id;
    end;
  end loop;
  foreach w in array wss loop
    perform enqueue_job(w, 'send', w::text, '{}', 0, 3);
  end loop;
  return queued;
end;
$function$;

create or replace function public.nurture_enroll(p_nurture uuid DEFAULT NULL::uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n nurtures;
  first_wait int;
  added int := 0;
  k int;
  mark timestamptz;
begin
  for n in select * from nurtures where status = 'live' and (p_nurture is null or id = p_nurture) loop
    begin
      select wait_days into first_wait from nurture_steps where nurture_id = n.id order by position limit 1;
      if first_wait is null then continue; end if;
      if n.trigger->>'kind' = 'segment' then
        insert into nurture_enrollments (workspace_id, nurture_id, contact_id, next_at)
        select n.workspace_id, n.id, m.contact_id, now() + make_interval(days => first_wait)
        from segment_members m join contacts c on c.id = m.contact_id and c.deleted_at is null
        where m.segment_id = nullif(n.trigger->>'segment_id', '')::uuid and m.left_at is null
          and not exists (select 1 from nurture_enrollments x where x.nurture_id = n.id and x.contact_id = m.contact_id)
        limit 5000
        on conflict (nurture_id, contact_id) do nothing;
        get diagnostics k = row_count;
      elsif n.trigger->>'kind' = 'form' then
        select enrolled_to into mark from nurture_marks where nurture_id = n.id;
        insert into nurture_enrollments (workspace_id, nurture_id, contact_id, next_at)
        select distinct n.workspace_id, n.id, e.contact_id, now() + make_interval(days => first_wait)
        from contact_events e join contacts c on c.id = e.contact_id and c.deleted_at is null
        where e.workspace_id = n.workspace_id and e.kind = 'form.submitted' and e.data->>'form_id' = n.trigger->>'form_id'
          and e.at >= greatest(n.live_at, mark - interval '15 minutes')
          and not exists (select 1 from nurture_enrollments x where x.nurture_id = n.id and x.contact_id = e.contact_id)
        limit 5000
        on conflict (nurture_id, contact_id) do nothing;
        get diagnostics k = row_count;
        -- Move the mark only when this run took everything it found.
        if k < 5000 then
          insert into nurture_marks (nurture_id, enrolled_to) values (n.id, now())
          on conflict (nurture_id) do update set enrolled_to = excluded.enrolled_to;
        end if;
      else
        k := 0;
      end if;
      added := added + k;
    exception when others then
      perform ops_fail('row', 'nurture_enroll', sqlstate);
    end;
  end loop;
  return added;
end;
$function$;

create or replace function public.workflow_scan()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w record;
  t jsonb;
  started int := 0;
  k int;
  since timestamptz;
  kinds text[];
begin
  for w in
    select f.id, f.workspace_id, f.live_version, f.live_at, v.body, m.scanned_to, m.fired_version, m.date_ran_on
    from workflows f join workflow_versions v on v.workflow_id = f.id and v.version = f.live_version
    left join workflow_marks m on m.workflow_id = f.id
    where f.status = 'live' and f.trigger_kind not in ('manual') and f.form_id is null
  loop
    begin
      t := w.body->'trigger';
      if t->>'kind' in ('form', 'meeting', 'not_booked', 'outcome', 'band', 'routed', 'segment', 'field', 'clicked', 'product', 'list') then
        -- Re-read the last 15 minutes past the mark so an event that commits late is still picked up; never more than a day.
        since := greatest(w.live_at, coalesce(w.scanned_to, now()) - interval '15 minutes', now() - interval '1 day');
        kinds := case t->>'kind'
          when 'form' then array['form.submitted']
          when 'meeting' then array(select 'meeting.' || x from jsonb_array_elements_text(coalesce(t->'events', '[]')) x)
          when 'not_booked' then array['meeting.not_booked']
          when 'list' then array['list.joined']
          when 'outcome' then array['lead.outcome']
          when 'band' then array['lead.band']
          when 'routed' then array(select x from unnest(array['lead.routed', 'lead.unassigned']) x
                                   where (x = 'lead.routed' and t->>'result' in ('routed', 'any')) or (x = 'lead.unassigned' and t->>'result' in ('unassigned', 'any')))
          when 'segment' then array[case when t->>'on' = 'left' then 'segment.left' else 'segment.entered' end]
          when 'field' then array['field.changed']
          when 'clicked' then array['email.clicked']
          when 'product' then array['product.used']
        end;
        insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key)
        select distinct on (e.contact_id) w.workspace_id, w.id, w.live_version, e.contact_id, 'ev:' || e.id::text
        from contact_events e join contacts c on c.id = e.contact_id and c.deleted_at is null
        where e.workspace_id = w.workspace_id and e.kind = any(kinds) and e.at >= since and e.at <= now()
          and case t->>'kind'
            when 'form' then e.kind = 'form.submitted' and (jsonb_array_length(coalesce(t->'forms', '[]')) = 0 or t->'forms' ? (e.data->>'form_id'))
            when 'meeting' then e.kind = any(array(select 'meeting.' || x from jsonb_array_elements_text(coalesce(t->'events', '[]')) x))
              and (jsonb_array_length(coalesce(t->'types', '[]')) = 0 or t->'types' ? (e.data->>'type_id'))
            when 'not_booked' then e.kind = 'meeting.not_booked' and (jsonb_array_length(coalesce(t->'forms', '[]')) = 0 or t->'forms' ? (e.data->>'form_id'))
            when 'outcome' then e.kind = 'lead.outcome' and t->'outcomes' ? (e.data->>'outcome')
            when 'band' then e.kind = 'lead.band' and (jsonb_array_length(coalesce(t->'bands', '[]')) = 0 or t->'bands' ? (e.data->>'to'))
            when 'routed' then (e.kind = 'lead.routed' and t->>'result' in ('routed', 'any')) or (e.kind = 'lead.unassigned' and t->>'result' in ('unassigned', 'any'))
            when 'segment' then e.kind = case when t->>'on' = 'left' then 'segment.left' else 'segment.entered' end and e.data->>'segment_id' = t->>'segment'
            when 'field' then e.kind = 'field.changed' and e.data->>'key' = t->>'key' and (coalesce(t->>'to', '') = '' or e.data->>'new' = to_jsonb(t->>'to')::text or e.data->'new' = to_jsonb(t->>'to'))
            when 'list' then e.kind = 'list.joined' and (jsonb_array_length(coalesce(t->'lists', '[]')) = 0 or t->'lists' ? (e.data->>'list_id'))
            when 'clicked' then e.kind = 'email.clicked' and (jsonb_array_length(coalesce(t->'emails', '[]')) = 0 or t->'emails' ? (e.data->>'email_id'))
            when 'product' then e.kind = 'product.used' and t->'events' ? (e.data->>'name')
            else false
          end
          and not exists (select 1 from workflow_runs r where r.workflow_id = w.id and r.key = 'ev:' || e.id::text)
          and workflow_may_start(w.id, e.contact_id)
        order by e.contact_id, e.at
        on conflict (workflow_id, key) do nothing;
        get diagnostics k = row_count;
        started := started + k;
        insert into workflow_marks (workflow_id, scanned_to) values (w.id, now())
        on conflict (workflow_id) do update set scanned_to = excluded.scanned_to;
      elsif t->>'kind' = 'broadcast' then
        -- Once, at its time, to everyone in the segment then.
        if (t->>'at')::timestamptz <= now() and w.fired_version is distinct from w.live_version then
          insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key)
          select w.workspace_id, w.id, w.live_version, m.contact_id, 'bc:' || m.contact_id
          from segment_members m join contacts c on c.id = m.contact_id and c.deleted_at is null
          where m.segment_id = (t->>'segment')::uuid and m.left_at is null
          on conflict (workflow_id, key) do nothing;
          get diagnostics k = row_count;
          started := started + k;
          insert into workflow_marks (workflow_id, fired_version) values (w.id, w.live_version)
          on conflict (workflow_id) do update set fired_version = excluded.fired_version;
        end if;
      elsif t->>'kind' = 'date' then
        -- Once a day after the hour: contacts whose date field, moved by the days, is today.
        if to_char(now(), 'HH24:MI') >= coalesce(t->>'time', '09:00') and w.date_ran_on is distinct from current_date then
          insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key)
          select w.workspace_id, w.id, w.live_version, c.id, 'date:' || c.id || ':' || current_date
          from contacts c
          where c.workspace_id = w.workspace_id and c.deleted_at is null
            and (case when t->>'field' like 'f.%' then c.fields->>substr(t->>'field', 3) else null end) ~ '^\d{4}-\d{2}-\d{2}'
            and (left(c.fields->>substr(t->>'field', 3), 10)::date + coalesce((t->>'days')::int, 0)) = current_date
            and workflow_may_start(w.id, c.id)
          on conflict (workflow_id, key) do nothing;
          get diagnostics k = row_count;
          started := started + k;
          insert into workflow_marks (workflow_id, date_ran_on) values (w.id, current_date)
          on conflict (workflow_id) do update set date_ran_on = excluded.date_ran_on;
        end if;
      end if;
    exception when others then
      perform ops_fail('row', 'workflow_scan', sqlstate);
    end;
  end loop;
  return started;
end;
$function$;

create or replace function public.fire_due_schedules()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s schedules;
  e environments;
  t tests;
  u record;
  n int;
  fired int := 0;
begin
  for s in select * from schedules where enabled and next_run_at <= now() order by next_run_at for update skip locked loop
    begin
      n := 0;
      select * into e from environments where id = s.environment_id;
      select * into u from workspace_usage(s.workspace_id);
      if u.minutes_limit is not null and u.minutes_used >= u.minutes_limit then
        update schedules set last_run_at = now(), last_count = 0, last_error = 'This month''s cloud minutes are used up.',
          next_run_at = schedule_next(every, at_hour, at_minute, weekday, timezone, now()) where id = s.id;
        continue;
      end if;
      for t in
        select * from tests
        where project_id = s.project_id
          and jsonb_array_length(coalesce(steps, '[]')) > 0
          and (s.scope = 'all' or (s.scope = 'use_case' and use_case = s.use_case) or (s.scope = 'tests' and id = any (s.test_ids)))
          and not exists (select 1 from runs r where r.test_id = tests.id and r.schedule_id = s.id and r.status in ('queued', 'running'))
        order by use_case, name
        limit 50
      loop
        perform queue_run(t, e, 'schedule', s.created_by, s.id);
        n := n + 1;
      end loop;
      update schedules set last_run_at = now(), last_count = n, last_error = case when n = 0 then 'No tests to run.' end,
        next_run_at = schedule_next(every, at_hour, at_minute, weekday, timezone, now()) where id = s.id;
      fired := fired + 1;
    exception when others then
      perform ops_fail('row', 'fire_due_schedules', sqlstate);
      update schedules set last_error = 'The tests couldn''t start. Trying again in 10 minutes.', next_run_at = now() + interval '10 minutes' where id = s.id;
    end;
  end loop;
  return fired;
end;
$function$;

create or replace function public.router_sla_due()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t router_slas%rowtype;
  a jsonb;
  n int := 0;
begin
  for t in
    select * from router_slas
    where status = 'open' and (due_at <= now() or (nudge_at <= now() and nudged_at is null))
    order by due_at limit 2000
    for update skip locked
  loop
    begin
      a := router_sla_acted(t.run_id);
      if a is not null then
        update router_slas set status = case when a->>'by' = 'owner_changed' then 'closed' else 'met' end, ended_by = a->>'by',
          acted_at = case when a->>'by' = 'owner_changed' then null else (a->>'at')::timestamptz end, ended_at = now()
        where run_id = t.run_id;
      elsif t.due_at <= now() then
        update router_slas set status = 'missed', ended_at = now() where run_id = t.run_id;
        if t.next in ('route', 'manager') then
          perform enqueue_job(t.workspace_id, 'route', 'sla:' || t.run_id::text,
            jsonb_build_object('contact', t.contact_id, 'reason', 'sla', 'key', 'sla:' || t.run_id::text, 'sla', t.run_id), 0, 5);
        else
          perform enqueue_job(t.workspace_id, 'router_sla', 'missed:' || t.run_id::text, jsonb_build_object('run', t.run_id, 'kind', 'missed'), 0, 5);
        end if;
      else
        update router_slas set nudged_at = now() where run_id = t.run_id;
        perform enqueue_job(t.workspace_id, 'router_sla', 'nudge:' || t.run_id::text, jsonb_build_object('run', t.run_id, 'kind', 'nudge'), 0, 5);
      end if;
      n := n + 1;
    exception when others then
      perform ops_fail('row', 'router_sla_due', sqlstate);
    end;
  end loop;
  return n;
end;
$function$;

create or replace function public.lead_scores_due()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w uuid;
  n int := 0;
  t0 timestamptz := clock_timestamp();
begin
  for w in
    select l.workspace_id from lead_settings l left join lead_score_marks m on m.workspace_id = l.workspace_id
    where l.enabled and not exists (select 1 from scoring_models s where s.workspace_id = l.workspace_id and s.live_version is not null)
    order by m.ran_at nulls first
  loop
    exit when clock_timestamp() - t0 > interval '20 seconds';
    begin
      perform lead_scores_refresh(w, 2000);
    exception when others then
      perform ops_fail('row', 'lead_scores_due', sqlstate);
    end;
    insert into lead_score_marks (workspace_id, ran_at) values (w, clock_timestamp())
    on conflict (workspace_id) do update set ran_at = excluded.ran_at;
    n := n + 1;
  end loop;
  return n;
end;
$function$;

create or replace function public.contact_hygiene_daily()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w record;
  s record;
  fresh int;
  alerts int := 0;
  n int;
begin
  for w in select id from workspaces loop
    begin
      fresh := contact_dupes_find(w.id);
      perform contacts_mark_stale(w.id);
      for s in select so.* from sources so where so.workspace_id = w.id and so.kind = 'salesforce' and so.status in ('active', 'error')
                 and coalesce((so.settings->>'sync')::boolean, false) loop
        insert into user_alerts (workspace_id, user_id, kind, title, href)
        select w.id, m.user_id, 'sync', t.title, t.href
        from workspace_members m,
          (select 'Salesforce sync failed for ' || count(*) || ' records today' as title, '/apps?app=salesforce&tab=log' as href
             from sync_log g where g.source_id = s.id and g.action = 'error' and g.at > now() - interval '1 day' having count(*) > 10
           union all
           select fresh || ' possible duplicates found', '/audiences/ready/duplicates' where fresh >= 20
           union all
           select 'Sign in to Salesforce again', '/apps?app=salesforce' where s.status = 'error' and s.last_error ~* 'sign in|expired|invalid_grant|refresh') t
        where m.workspace_id = w.id and m.role = 'owner'
          and not exists (select 1 from user_alerts a where a.user_id = m.user_id and a.kind = 'sync' and a.href = t.href and a.created_at > now() - interval '20 hours');
        get diagnostics n = row_count;
        alerts := alerts + n;
      end loop;
    exception when others then
      perform ops_fail('row', 'contact_hygiene_daily', sqlstate);
    end;
  end loop;
  return alerts;
end;
$function$;

-- A job that failed for good is counted by its kind.
create or replace function public.finish_job(p_id uuid, p_worker text, p_ok boolean, p_error text DEFAULT NULL::text, p_retry_s integer DEFAULT NULL::integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  j jobs;
  wait int;
begin
  select * into j from jobs where id = p_id and status = 'running' and locked_by = p_worker for update;
  if not found then
    return false;
  end if;
  if p_ok then
    update jobs set status = 'done', error = null, finished_at = now(), locked_by = null, locked_until = null where id = p_id;
    return true;
  end if;
  if p_retry_s = -1 or j.attempts >= j.max_attempts or (j.key <> '' and job_key_waiting(j.workspace_id, j.kind, j.key)) then
    update jobs set status = 'failed', error = left(coalesce(p_error, 'Failed'), 2000), finished_at = now(),
      locked_by = null, locked_until = null where id = p_id;
    if j.attempts >= j.max_attempts then
      perform ops_fail('job', j.kind, 'gave up');
    end if;
    return true;
  end if;
  wait := greatest(coalesce(p_retry_s, (array[60, 300, 1800, 7200, 21600])[least(j.attempts, 5)]), 0);
  update jobs set status = 'queued', error = left(coalesce(p_error, 'Failed'), 2000), run_after = now() + make_interval(secs => wait),
    locked_by = null, locked_until = null where id = p_id;
  return true;
end;
$function$;

create or replace function public.recover_jobs()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  a int;
  b int;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('claritia:recover_jobs', 0)) then
    return 0;
  end if;
  update jobs j set
    status = case when j.attempts >= j.max_attempts then 'failed' else 'done' end,
    error = case when j.attempts >= j.max_attempts then 'The worker stopped answering' else 'Replaced by a newer job for the same key' end,
    finished_at = now(), locked_by = null, locked_until = null
  where j.id in (
    select x.id from jobs x
    where x.status = 'running' and x.locked_until < now()
      and (x.attempts >= x.max_attempts or (x.key <> '' and job_key_waiting(x.workspace_id, x.kind, x.key)))
    limit 5000
    for update skip locked
  );
  get diagnostics a = row_count;
  perform ops_fail('job', x.kind, 'worker stopped', count(*)::int) from jobs x
  where x.status = 'failed' and x.finished_at = now() and x.error = 'The worker stopped answering' group by x.kind;
  update jobs j set status = 'queued', run_after = now(), locked_by = null, locked_until = null,
    error = 'The worker stopped answering; trying again'
  where j.id in (
    select x.id from jobs x
    where x.status = 'running' and x.locked_until < now()
      and (x.key = '' or not job_key_waiting(x.workspace_id, x.kind, x.key))
    limit 5000
    for update skip locked
  );
  get diagnostics b = row_count;
  if b > 0 then
    perform pg_notify('claritia_jobs', '0');
  end if;
  return a + b;
end;
$function$;

revoke execute on function public.ops_fail(text, text, text, int) from public, anon, authenticated;
grant execute on function public.ops_fail(text, text, text, int) to service_role;
revoke execute on function public.ops_due() from public, anon, authenticated;
grant execute on function public.ops_due() to service_role;
revoke execute on function public.ops_told(jsonb) from public, anon, authenticated;
grant execute on function public.ops_told(jsonb) to service_role;
revoke execute on function public.run_step(text, text) from public, anon, authenticated, service_role;

notify pgrst, 'reload schema';
