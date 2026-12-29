-- 262: Workflow fixes.
--   emails.vars_needed    the send gives a message its reader's tags, plan, email and custom fields when the email tests
--                         one, whoever built it. Workflow emails never asked, so "is VIP" was hidden from everyone and
--                         "isn't VIP" shown to everyone. Live ones are put right here, with their messages still to go.
--   reader_tag_names      reads the tags people have in Audiences (contact_tags, 202), not the old contacts.fields.tags.
--   workflow_entry_lock   one person enters a workflow once, also when two events arrive together.
--   workflow_step_done    keeps the run's claim while the worker moves it, so no second worker takes it. "later" forgets a
--                         step nothing went out of, so it starts afresh.
--   workflow_run_stuck    a run a database error stopped is tried again where it was, for a day, then marked failed.
--   workflow_retry        also starts a run that stopped between two steps.
--   workflow_step_path    which way a run went at a branch, so Try again takes the same way.
--   workflow_email_ensure removes the emails of removed steps only for an editor that has the newest draft.
-- Safe to run twice.

-- Conditional content --------------------------------------------------------------------------------------------------

-- Whether built HTML tests or shows a reader's value: the marks of condMarked and snippets.ts, with the fields of
-- isReaderField (src/lib/design/email/doc.ts).
create or replace function public.email_reads_reader(p_html text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select position('<!--clr-vars-->' in coalesce(p_html, '')) > 0
    or coalesce(p_html, '') ~ '<!--clr-if:[^>]*%22field%22%3A%22(email|tags|plan|field\.[a-z0-9_]{1,40})%22';
$function$;
revoke execute on function public.email_reads_reader(text) from public, anon;
grant execute on function public.email_reads_reader(text) to authenticated, service_role;

create or replace function public.emails_vars_needed()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  new.vars_needed := email_reads_reader(new.html);
  return new;
end;
$function$;

create or replace function public.reader_tag_names(p_contact uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(string_agg(t.name, ',' order by lower(t.name)), '') from contact_tags c join tags t on t.id = c.tag_id where c.contact_id = p_contact;
$function$;

-- Live workflow emails, every version, since people inside stay on the one they started on. What was sent stays as it was.
do $$
declare
  ids uuid[];
begin
  with fixed as (
    update emails e set vars_needed = true
    where e.id in (select email_id from workflow_emails) and not e.vars_needed and email_reads_reader(e.html)
    returning e.id)
  select array_agg(id) into ids from fixed;
  update email_messages m set vars = coalesce(reader_vars(m.contact_id, e.topic_id), '{}') || coalesce(m.vars, '{}')
  from emails e where e.id = m.email_id and m.email_id = any(ids) and m.status = 'queued' and m.contact_id is not null;
end $$;

-- Entering once --------------------------------------------------------------------------------------------------------

-- Held to the end of the call that enters someone; the next one then sees the run. With no contact, it holds the whole
-- workflow, for a call that enters many.
create or replace function public.workflow_entry_lock(p_workflow uuid, p_contact uuid default null)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if p_contact is null then
    perform pg_advisory_xact_lock(hashtextextended('wf_enter:' || p_workflow, 0));
  else
    perform pg_advisory_xact_lock_shared(hashtextextended('wf_enter:' || p_workflow, 0));
    perform pg_advisory_xact_lock(hashtextextended('wf_enter:' || p_workflow || ':' || p_contact, 0));
  end if;
end;
$function$;
revoke execute on function public.workflow_entry_lock(uuid, uuid) from public, anon, authenticated;
grant execute on function public.workflow_entry_lock(uuid, uuid) to service_role;

-- As in 233, but for the lock before a marketing workflow is entered.
create or replace function public.api_event_send(p_ws uuid, p_name text, p_email text, p_props jsonb, p_fields jsonb, p_add boolean, p_key text, p_opts jsonb, p_files jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  em text := lower(btrim(coalesce(p_email, '')));
  nm text := btrim(coalesce(p_name, ''));
  o jsonb := coalesce(p_opts, '{}');
  extras jsonb := jsonb_strip_nulls(o - 'test_key' - 'rate' - 'key_id' - 'tx_only' - 'send_at');
  send_at timestamptz := (o->>'send_at')::timestamptz;
  is_test boolean := coalesce((o->>'test_key')::boolean, false);
  cid uuid;
  eid uuid := gen_random_uuid();
  rid uuid;
  w record;
  s jsonb;
  r jsonb;
  i int;
  n int := 0;
  k int;
  plain int := 0;
  sent jsonb := '[]';
  ans jsonb;
  props jsonb := coalesce(p_props, '{}'::jsonb);
  flds jsonb := coalesce(p_fields, '{}'::jsonb);
  have jsonb;
  gone text;
  has_tx boolean;
  any_live boolean;
  masks boolean;
begin
  if nm !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$' then raise exception 'bad_event_name'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(em) > 254 then raise exception 'bad_email'; end if;
  if jsonb_typeof(props) <> 'object' or length(props::text) > 10000 then raise exception 'bad_properties'; end if;
  if jsonb_typeof(flds) <> 'object' or length(flds::text) > 10000 then raise exception 'bad_fields'; end if;
  if p_key is not null and btrim(p_key) <> '' then
    perform pg_advisory_xact_lock(hashtextextended('api_event:' || p_ws::text || ':' || p_key, 0));
    select answer into ans from api_event_keys where workspace_id = p_ws and key = left(p_key, 200) and at > now() - interval '24 hours';
    if ans is not null then return ans || jsonb_build_object('repeat', true); end if;
  end if;

  select coalesce(bool_or(jsonb_typeof(v.body->'tx') = 'object' and event_where_match(props, v.body->'trigger'->'where')), false), count(*) > 0 into has_tx, any_live
  from workflows f join workflow_versions v on v.workflow_id = f.id and v.version = f.live_version
  where f.workspace_id = p_ws and f.status = 'live' and f.trigger_kind = 'event' and v.body->'trigger'->>'name' = nm;
  masks := exists (select 1 from workflows f join workflow_versions v on v.workflow_id = f.id and v.version = f.live_version
    where f.workspace_id = p_ws and f.trigger_kind = 'event' and v.body->'trigger'->>'name' = nm and jsonb_typeof(v.body->'tx') = 'object');
  -- The app is waiting on an email that can't go: say so, instead of taking the call and sending nothing.
  if masks and not any_live then raise exception 'workflow_paused'; end if;
  if not has_tx and (extras <> '{}'::jsonb or send_at is not null) then raise exception 'transactional_only'; end if;
  if not has_tx and coalesce((o->>'tx_only')::boolean, false) then raise exception 'rate_limited:60'; end if;
  if has_tx and coalesce((o->>'rate')::boolean, false) then
    r := api_rate_take(p_ws, nullif(o->>'key_id', '')::uuid, 1);
    if not coalesce((r->>'ok')::boolean, true) then raise exception 'rate_limited:%', coalesce(r->>'retry_after', '1'); end if;
  end if;

  select id into cid from contacts where workspace_id = p_ws and email_clean = em and deleted_at is null;
  if has_tx then
    -- Every detail the emails need, checked once for all of them before anything is written.
    have := contact_words(cid) || event_scalars(flds) || event_scalars(props);
    select string_agg(distinct x.need, ',') into gone from (
      select unnest(e.needs) as need from workflows f join workflow_versions v on v.workflow_id = f.id and v.version = f.live_version
      join workflow_emails e on e.workflow_id = f.id and e.version = f.live_version
      where f.workspace_id = p_ws and f.status = 'live' and f.trigger_kind = 'event' and v.body->'trigger'->>'name' = nm
        and jsonb_typeof(v.body->'tx') = 'object' and event_where_match(props, v.body->'trigger'->'where')) x
    where not have ? x.need;
    if gone is not null then raise exception 'missing_data:%', gone; end if;
  end if;

  if cid is null and coalesce(p_add, false) and not (has_tx and is_test) then
    insert into contacts (workspace_id, email, email_clean, first_name, last_name, source, fields)
    values (p_ws, em, em, left(flds->>'first_name', 100), left(flds->>'last_name', 100), 'api', flds - 'first_name' - 'last_name')
    on conflict (workspace_id, email_clean) where deleted_at is null do nothing
    returning id into cid;
    if cid is null then select id into cid from contacts where workspace_id = p_ws and email_clean = em and deleted_at is null; end if;
  elsif cid is null then
    if not has_tx then raise exception 'person_not_found'; end if;
  elsif flds <> '{}'::jsonb and not (has_tx and is_test) then
    update contacts set
      first_name = coalesce(left(flds->>'first_name', 100), first_name),
      last_name = coalesce(left(flds->>'last_name', 100), last_name),
      fields = coalesce(fields, '{}'::jsonb) || (flds - 'first_name' - 'last_name'),
      updated_at = now()
    where id = cid;
  end if;
  -- A person not in Audiences: their name for this email only.
  if has_tx then props := event_scalars(jsonb_strip_nulls(jsonb_build_object('first_name', flds->'first_name', 'last_name', flds->'last_name'))) || props; end if;

  if cid is not null then
    if to_regclass('partitions.contact_events_' || to_char(now(), 'YYYY_MM')) is null then perform contact_events_roll(); end if;
    insert into contact_events (id, workspace_id, contact_id, kind, data, source)
    values (eid, p_ws, cid, 'api.event', jsonb_build_object('name', nm, 'properties', case when masks then tx_masked(coalesce(p_props, '{}')) else props end), 'api');
  end if;

  for w in
    select f.id, f.live_version, v.body->'trigger' as t, v.body->'steps' as steps, jsonb_typeof(v.body->'tx') = 'object' as tx
    from workflows f join workflow_versions v on v.workflow_id = f.id and v.version = f.live_version
    where f.workspace_id = p_ws and f.status = 'live' and f.trigger_kind = 'event' and v.body->'trigger'->>'name' = nm
    order by f.created_at, f.id
  loop
    if not event_where_match(coalesce(p_props, '{}'), w.t->'where') then continue; end if;
    if not coalesce(w.tx, false) then
      if cid is null then continue; end if;
      perform workflow_entry_lock(w.id, cid);
      if not workflow_may_start(w.id, cid) then continue; end if;
      insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key)
      values (p_ws, w.id, w.live_version, cid, 'ev:' || eid)
      on conflict (workflow_id, key) do nothing returning id into rid;
      get diagnostics k = row_count;
      if k > 0 and masks then insert into workflow_run_data (run_id, workspace_id, data) values (rid, p_ws, props); end if;
      n := n + k;
      plain := plain + k;
      continue;
    end if;

    insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key, tx, to_email)
    values (p_ws, w.id, w.live_version, cid, 'ev:' || eid, true, em) returning id into rid;
    insert into workflow_run_data (run_id, workspace_id, data) values (rid, p_ws, props);
    n := n + 1;
    i := 0;
    -- The emails before any other step go now, in this call.
    loop
      s := w.steps->i;
      exit when s is null or s->>'kind' <> 'email' or not exists (
        select 1 from workflow_emails x join emails e on e.id = x.email_id
        where x.workflow_id = w.id and x.version = w.live_version and x.step_id = s->>'id' and e.kind = 'transactional');
      r := workflow_email_tx(rid, s->>'id',
        jsonb_strip_nulls(jsonb_build_object('test_key', is_test, 'send_at', o->'send_at')) || case when i = 0 then extras else '{}'::jsonb end,
        case when i = 0 then p_files end);
      sent := sent || jsonb_build_array(jsonb_build_object('id', r->'id', 'status', r->'status', 'workflow', w.id));
      insert into workflow_steps_done (run_id, workspace_id, step_id, visit, status, result)
      values (rid, p_ws, s->>'id', 1, case when r->>'status' = 'skipped' then 'skipped' else 'done' end,
        jsonb_strip_nulls(jsonb_build_object('message', r->'id', 'why', case when r->>'status' = 'skipped' then 'the address is suppressed' end)));
      i := i + 1;
    end loop;
    if i = 0 and extras <> '{}'::jsonb then raise exception 'email_first'; end if;
    if s is null or is_test then
      -- Nothing after the emails, or a test key: the run is over and what was sent goes.
      update workflow_runs set status = 'done', ended_at = now() where id = rid;
      delete from workflow_run_data where run_id = rid;
    else
      update workflow_runs set at_step = case when i > 0 then s->>'id' end, next_at = greatest(now(), coalesce(send_at, now())) where id = rid;
      if send_at is null or send_at <= now() then perform enqueue_job(p_ws, 'workflow_now', rid::text, '{"lane":"urgent"}', 0, 3); end if;
    end if;
  end loop;
  -- The other workflows start now too, without waiting for the minute timer.
  if plain > 0 then perform enqueue_job(p_ws, 'workflow_run', p_ws::text, '{}', 0, 3); end if;

  ans := jsonb_build_object('id', eid, 'event', nm, 'contact_id', cid, 'workflows', n, 'emails', sent, 'repeat', false);
  if p_key is not null and btrim(p_key) <> '' then
    insert into api_event_keys (workspace_id, key, answer) values (p_ws, left(p_key, 200), ans)
    on conflict (workspace_id, key) do update set answer = excluded.answer, at = now();
  end if;
  return ans;
end;
$function$;

create or replace function public.api_workflow_enter(p_ws uuid, p_workflow uuid, p_contact uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w workflows%rowtype;
  n int;
begin
  select * into w from workflows where id = p_workflow and workspace_id = p_ws;
  if w.id is null then raise exception 'workflow_not_found'; end if;
  if w.status <> 'live' then raise exception 'workflow_not_live'; end if;
  if exists (select 1 from workflow_versions v where v.workflow_id = w.id and v.version = w.live_version and jsonb_typeof(v.body->'tx') = 'object') then raise exception 'workflow_transactional'; end if;
  if w.form_id is not null then raise exception 'workflow_form'; end if;
  perform workflow_entry_lock(w.id, p_contact);
  insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key, at_step)
  select w.workspace_id, w.id, w.live_version, c.id, 'api:' || c.id || ':' || to_char(now(), 'YYYY-MM-DD'), null
  from contacts c where c.workspace_id = p_ws and c.id = p_contact and c.deleted_at is null and workflow_may_start(w.id, c.id)
  on conflict (workflow_id, key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$function$;

create or replace function public.workflow_enter(p_id uuid, p_contacts uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w workflows%rowtype;
  n int;
begin
  select * into w from workflows where id = p_id;
  if w.id is null or not is_member(w.workspace_id) then raise exception 'Workflow not found'; end if;
  if w.status <> 'live' then raise exception 'Make the workflow live first'; end if;
  if exists (select 1 from workflow_versions v where v.workflow_id = w.id and v.version = w.live_version and jsonb_typeof(v.body->'tx') = 'object') then raise exception 'A transactional workflow starts from your app'; end if;
  if w.form_id is not null then raise exception 'This workflow starts when someone sends its form'; end if;
  if cardinality(p_contacts) > 5000 then raise exception 'Up to 5,000 at a time'; end if;
  perform workflow_entry_lock(w.id);
  insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key, at_step)
  select w.workspace_id, w.id, w.live_version, c.id, 'manual:' || c.id || ':' || to_char(now(), 'YYYY-MM-DD'), null
  from contacts c where c.workspace_id = w.workspace_id and c.id = any(p_contacts) and c.deleted_at is null
    and workflow_may_start(w.id, c.id)
  on conflict (workflow_id, key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$function$;

-- As in 252, but it takes the workflow's lock before it enters anyone.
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
        -- Someone is being entered by hand right now: this workflow's turn comes again in a minute.
        if exists (select 1 from contact_events e where e.workspace_id = w.workspace_id and e.kind = any(kinds) and e.at >= since)
           and not pg_try_advisory_xact_lock(hashtextextended('wf_enter:' || w.id, 0)) then continue; end if;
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
          if not pg_try_advisory_xact_lock(hashtextextended('wf_enter:' || w.id, 0)) then continue; end if;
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

-- Moving a run --------------------------------------------------------------------------------------------------------

alter table public.workflow_runs add column if not exists tries int not null default 0;

create or replace function public.workflow_step_done(p_run uuid, p_step text, p_visit integer, p_status text, p_result jsonb, p_next text, p_next_at timestamp with time zone, p_wait jsonb, p_run_status text, p_exit text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  wid uuid;
begin
  if p_status = 'later' then
    -- Nothing went: begun again, the step is new.
    delete from workflow_steps_done where run_id = p_run and step_id = p_step and visit = p_visit;
  elsif p_step is not null then
    update workflow_steps_done set status = p_status, result = coalesce(p_result, '{}'), at = now() where run_id = p_run and step_id = p_step and visit = p_visit;
  end if;
  update workflow_runs set
    at_step = p_next,
    next_at = coalesce(p_next_at, now()),
    wait = p_wait,
    status = p_run_status,
    exit_reason = case when p_run_status in ('done', 'exited', 'failed') then coalesce(p_exit, exit_reason) else null end,
    ended_at = case when p_run_status in ('done', 'exited', 'failed') then now() else null end,
    -- Going straight on to the next step: still this worker's.
    claimed_at = case when p_run_status = 'active' and p_next_at is null and exists (select 1 from workflows w where w.id = workflow_id and w.status = 'live') then now() end,
    tries = 0
  where id = p_run
  returning workflow_id into wid;
  -- What the call sent goes as soon as the run ends. After a failed step it stays a day, so Try again can use it.
  if p_run_status in ('done', 'exited') and not exists (select 1 from workflow_steps_done d where d.run_id = p_run and d.status = 'failed') then
    delete from workflow_run_data where run_id = p_run;
  end if;
  return exists (select 1 from workflows where id = wid and status = 'live');
end;
$function$;

-- The worker couldn't move the run. Its place and its wait stay as saved. `p_retry`: the database didn't answer, so it's
-- tried again every 5 minutes for a day.
create or replace function public.workflow_run_stuck(p_run uuid, p_error text, p_retry boolean)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update workflow_runs set claimed_at = null, tries = tries + 1, next_at = now() + interval '5 minutes',
    status = case when p_retry and tries < 288 then status else 'failed' end,
    ended_at = case when p_retry and tries < 288 then null else now() end,
    exit_reason = case when p_retry and tries < 288 then null else 'stopped on an error' end,
    error = case when p_retry and tries < 288 then null else left(p_error, 500) end
  where id = p_run and status in ('active', 'waiting');
$function$;
revoke execute on function public.workflow_run_stuck(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.workflow_run_stuck(uuid, text, boolean) to service_role;

create or replace function public.workflow_step_path(p_run uuid, p_step text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select result->>'path' from workflow_steps_done where run_id = p_run and step_id = p_step and visit = 1;
$function$;
revoke execute on function public.workflow_step_path(uuid, text) from public, anon, authenticated;
grant execute on function public.workflow_step_path(uuid, text) to service_role;

create or replace function public.workflow_retry(p_run uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r workflow_runs%rowtype;
  failed text;
begin
  select * into r from workflow_runs where id = p_run for update;
  if r.id is null or not is_member(r.workspace_id) then raise exception 'Run not found'; end if;
  select step_id into failed from workflow_steps_done where run_id = p_run and status = 'failed' order by at desc limit 1;
  if failed is null and r.status <> 'failed' then raise exception 'Nothing failed on this run'; end if;
  if r.tx and not exists (select 1 from workflow_run_data d where d.run_id = p_run) then raise exception 'Its details were deleted. Send it again from your app'; end if;
  if r.status = 'failed' and r.at_step is distinct from failed then
    -- It stopped between two steps: on from there. A failed step it had already gone past stays as it is.
    failed := r.at_step;
  else
    delete from workflow_steps_done where run_id = p_run and step_id = failed;
    r.wait := null;
  end if;
  update workflow_runs set status = 'active', at_step = failed, wait = r.wait, next_at = now(), ended_at = null, exit_reason = null, error = null, tries = 0, claimed_at = null where id = p_run;
  insert into audit_log (workspace_id, actor, action, target, data) values (r.workspace_id, auth.uid(), 'workflow.retry', p_run::text, jsonb_build_object('step', failed));
end;
$function$;

-- The editor and the canvas ------------------------------------------------------------------------------------------

drop function if exists public.workflow_email_ensure(uuid, uuid, jsonb);
create or replace function public.workflow_email_ensure(p_ws uuid, p_wf uuid, p_steps jsonb, p_rev integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  w workflows%rowtype;
  s jsonb;
  i int := 0;
  made text[] := '{}';
  keep text[] := '{}';
  fresh boolean;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into w from workflows where id = p_wf and workspace_id = p_ws;
  if w.id is null then raise exception 'Automation not found'; end if;
  if jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) > 100 then raise exception 'Bad steps'; end if;
  for s in select * from jsonb_array_elements(p_steps) loop
    if coalesce(s->>'step', '') !~ '^[A-Za-z0-9_-]{1,40}$' then raise exception 'Bad step'; end if;
    if jsonb_typeof(s->'doc') is distinct from 'object' then raise exception 'Bad email'; end if;
    keep := keep || (s->>'step');
    insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, workflow_id, step_id, group_position, created_by, updated_by)
    values (p_ws, left(coalesce(nullif(btrim(s->>'subject'), ''), 'Email ' || (i + 1)), 200), 'journey', left(coalesce(btrim(s->>'subject'), ''), 300),
            left(coalesce(s->>'preheader', ''), 300), '', '', s->'doc', 'draft', p_wf, s->>'step', i, auth.uid(), auth.uid())
    on conflict (workflow_id, step_id) where workflow_id is not null do update set group_position = excluded.group_position
    returning (xmax = 0) into fresh;
    if fresh then made := made || (s->>'step'); end if;
    i := i + 1;
  end loop;
  -- Only an editor on the newest draft knows a step was removed: an older one would delete a teammate's email. One a
  -- teammate made in the last hour that no saved draft has is a step they haven't saved yet.
  if p_rev = w.draft_revision then
    delete from emails e where e.workflow_id = p_wf and e.workspace_id = p_ws and not (e.step_id = any(keep))
      and not (e.created_by is distinct from auth.uid() and e.created_at > now() - interval '1 hour'
               and not jsonb_path_exists(w.draft, '$.**.id ? (@ == $s)', jsonb_build_object('s', e.step_id)));
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'step', e.step_id, 'subject', e.subject, 'preheader', e.preheader, 'doc', e.doc, 'rev', e.draft_rev, 'updated_at', e.updated_at, 'made', e.step_id = any(made)) order by e.group_position)
    from emails e where e.workflow_id = p_wf and e.workspace_id = p_ws), '[]');
end;
$function$;
revoke execute on function public.workflow_email_ensure(uuid, uuid, jsonb, integer) from public, anon;
grant execute on function public.workflow_email_ensure(uuid, uuid, jsonb, integer) to authenticated, service_role;

notify pgrst, 'reload schema';
