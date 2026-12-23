-- Transactional workflows (docs/transactional-workflows.md): a workflow that starts from an API event can be
-- transactional. Its emails go through the transactional sender (transactional_send_v2, 232), so they go at once,
-- every time, to any address, whether or not the person unsubscribed from marketing.
--
--   The switch is body.tx = { hide } on the workflow's version. The emails at the top of it are queued inside the API
--     call, so a wrong call is refused with the reason and nothing is left half done. The steps after them run in a job
--     of their own (workflow_now), so a busy workflow in the same workspace never holds them up.
--   What the app sent is kept in workflow_run_data, which only the server reads, and goes when the run ends. The
--     person's activity keeps the names of the details, never their values.
--   Each published email keeps the details it needs (workflow_emails.needs); a call without one is refused.
--   A published transactional email is emails.kind 'transactional' with no slug; the emails people make to send by ID
--     have one, which is how the lists tell them apart.
--   Every event now starts its workflows at once; the minute timer stays for waits and as the backup.

alter table public.workflow_runs add column if not exists tx boolean not null default false;
alter table public.workflow_runs add column if not exists to_email text check (length(to_email) <= 254);
alter table public.workflow_emails add column if not exists needs text[] not null default '{}';
create index if not exists workflow_runs_tx_ended on public.workflow_runs (ended_at) where tx;

create table if not exists public.workflow_run_data (
  run_id uuid primary key references public.workflow_runs (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  data jsonb not null default '{}',
  at timestamptz not null default now()
);
create index if not exists workflow_run_data_ws on public.workflow_run_data (workspace_id);
alter table public.workflow_run_data enable row level security;
revoke all on public.workflow_run_data from anon, authenticated;

/* An event's plain values as text, by name: no lists or objects, blanks left out. */
create or replace function public.event_scalars(p_props jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce((select jsonb_object_agg(e.key, left(btrim(e.value #>> '{}'), 2000))
    from jsonb_each(case when jsonb_typeof(p_props) = 'object' then p_props else '{}' end) e
    where jsonb_typeof(e.value) in ('string', 'number', 'boolean') and e.key ~ '^[A-Za-z0-9_]{1,60}$' and btrim(e.value #>> '{}') <> ''), '{}');
$$;

/* What a transactional email can say about the person when the app doesn't send it. */
create or replace function public.contact_words(p_contact uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_strip_nulls(jsonb_build_object('first_name', nullif(btrim(c.first_name), ''), 'last_name', nullif(btrim(c.last_name), ''),
      'title', nullif(btrim(c.title), ''), 'company', (select nullif(btrim(co.name), '') from companies co where co.id = c.company_id)))
    from contacts c where c.id = p_contact and c.deleted_at is null), '{}');
$$;

/*
 * A transactional workflow's email for one run, through the transactional sender. The key is the run and the step, so
 * a step done again after a crash sends nothing twice. Refused when a detail the email needs is gone.
 */
create or replace function public.workflow_email_tx(p_run uuid, p_step text, p_opts jsonb default '{}', p_files jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r workflow_runs%rowtype;
  x workflow_emails%rowtype;
  vars jsonb;
  gone text;
begin
  select * into r from workflow_runs where id = p_run;
  select * into x from workflow_emails where workflow_id = r.workflow_id and version = r.version and step_id = p_step;
  if x.email_id is null then raise exception 'This email was never made live'; end if;
  vars := contact_words(r.contact_id) || event_scalars((select data from workflow_run_data where run_id = p_run));
  select string_agg(n, ',') into gone from unnest(x.needs) n where not vars ? n;
  if gone is not null then raise exception 'missing_data:%', gone; end if;
  return transactional_send_v2(r.workspace_id, x.email_id, coalesce(r.to_email, (select email_clean from contacts where id = r.contact_id)), vars,
    'wf:' || p_run || ':' || p_step, null, coalesce(p_opts, '{}'), p_files);
end;
$$;

/*
 * POST /api/v1/events (206), now with transactional workflows. The same rules as before for every other workflow. When
 * a live transactional workflow waits for this event: the person needn't be in Audiences, it starts every time, every
 * detail its emails need must be there, and its first emails are queued here. A refusal from any of them refuses the
 * whole call. p_opts: { test_key, rate, key_id, tx_only, send_at, cc, bcc, reply_to, headers, tags, attachments_meta }.
 * Answers { id, event, contact_id, workflows, emails: [{ id, status, workflow }], repeat }.
 */
create or replace function public.api_event_send(p_ws uuid, p_name text, p_email text, p_props jsonb, p_fields jsonb, p_add boolean, p_key text, p_opts jsonb, p_files jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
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
      if cid is null or not workflow_may_start(w.id, cid) then continue; end if;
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
$$;

/* The call from before 233: the same, with none of the extras. */
create or replace function public.api_event_add(p_ws uuid, p_name text, p_email text, p_props jsonb, p_fields jsonb, p_add boolean, p_key text) returns jsonb
language sql security definer set search_path = public as $$
  select api_event_send(p_ws, p_name, p_email, p_props, p_fields, p_add, p_key, '{}', null);
$$;

/* One run, claimed by its own job (workflow_now), the way workflow_claim takes many. */
create or replace function public.workflow_claim_run(p_run uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  got uuid;
begin
  update workflow_runs set claimed_at = now()
  where id = (select x.id from workflow_runs x join workflows w on w.id = x.workflow_id and w.status = 'live'
    where x.id = p_run and x.status in ('active', 'waiting') and x.next_at <= now() and (x.claimed_at is null or x.claimed_at < now() - interval '2 minutes')
    for update of x skip locked)
  returning id into got;
  return (select jsonb_build_object('id', r.id, 'workflow_id', r.workflow_id, 'workflow_name', w.name, 'version', r.version, 'contact_id', r.contact_id, 'at_step', r.at_step,
      'wait', r.wait, 'started_at', r.started_at, 'next_at', r.next_at, 'body', v.body)
    from workflow_runs r join workflows w on w.id = r.workflow_id join workflow_versions v on v.workflow_id = r.workflow_id and v.version = r.version where r.id = got);
end;
$$;

/* What the call that started a run sent: kept apart when it's private, else on the person's activity. */
create or replace function public.workflow_run_event(p_run uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select d.data from workflow_run_data d where d.run_id = p_run), (
    select e.data->'properties'
    from workflow_runs r join contact_events e on e.contact_id = r.contact_id and e.kind = 'api.event'
      and e.at between r.started_at - interval '1 day' and r.started_at + interval '1 minute'
    where r.id = p_run and r.key like 'ev:%' and e.id::text = substr(r.key, 4)
    limit 1));
$$;

/* What a step knows about the person: with 233, a run may have only an address. */
create or replace function public.workflow_facts(p_run uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'contact', jsonb_build_object('id', c.id, 'email', coalesce(c.email_clean, r.to_email), 'email_class', c.email_class, 'first_name', c.first_name, 'last_name', c.last_name,
      'title', c.title, 'seniority', c.seniority, 'department', c.department, 'country', c.country, 'region', c.region, 'lifecycle', c.lifecycle,
      'lead_status', c.lead_status, 'score', c.score, 'score_band', c.score_band, 'qualify_outcome', c.qualify_outcome, 'timezone', c.timezone,
      'owner', c.owner_user_id, 'fields', c.fields, 'deleted', c.id is not null and c.deleted_at is not null, 'merged_into', c.merged_into,
      'suppressed', exists (select 1 from suppressions s where s.workspace_id = r.workspace_id and s.email_clean = coalesce(c.email_clean, r.to_email))),
    'company', (select jsonb_strip_nulls(jsonb_build_object('name', co.name, 'domain', co.domain, 'industry', co.industry, 'size', co.size, 'employees', co.employees, 'country', co.country)) from companies co where co.id = c.company_id),
    'answers', coalesce((select s."values" from submissions s where s.contact_id = c.id and not s.test order by s.created_at desc limit 1), '{}'),
    'booked', exists (select 1 from meetings m where m.contact_id = c.id and m.created_at >= r.started_at and m.status in ('booked', 'held')),
    'tz', coalesce(c.timezone, (select timezone from send_settings where workspace_id = r.workspace_id)),
    'owner', (select jsonb_build_object('id', u.id, 'email', u.email,
                'name', coalesce((select nullif(trim(bp.name), '') from booking_profiles bp where bp.workspace_id = r.workspace_id and bp.user_id = u.id), split_part(u.email, '@', 1)))
              from auth.users u where u.id = c.owner_user_id))
  from workflow_runs r left join contacts c on c.id = r.contact_id
  where r.id = p_run and (c.id is not null or (r.contact_id is null and r.to_email is not null));
$$;

/* 20 workflows at once for a person (069); transactional runs don't count toward it. */
create or replace function public.workflow_may_start(p_workflow uuid, p_contact uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select
    (select count(*) from workflow_runs r where r.contact_id = p_contact and not r.tx and r.status in ('active', 'waiting')) < 20
    and case coalesce((select v.body->'entry'->>'mode' from workflows w join workflow_versions v on v.workflow_id = w.id and v.version = w.live_version where w.id = p_workflow), 'once')
      when 'once' then not exists (select 1 from workflow_runs r where r.workflow_id = p_workflow and r.contact_id = p_contact)
      else not exists (select 1 from workflow_runs r where r.workflow_id = p_workflow and r.contact_id = p_contact
        and r.started_at > now() - make_interval(days => coalesce((select (v.body->'entry'->>'gapDays')::int from workflows w join workflow_versions v on v.workflow_id = w.id and v.version = w.live_version where w.id = p_workflow), 30)))
    end;
$$;

/* Due runs, transactional ones first. */
create or replace function public.workflow_claim(p_ws uuid, p_limit int default 200) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ids uuid[];
begin
  ids := array(
    select x.id from workflow_runs x join workflows w on w.id = x.workflow_id and w.status = 'live'
    where x.workspace_id = p_ws and x.status in ('active', 'waiting') and x.next_at <= now() and (x.claimed_at is null or x.claimed_at < now() - interval '2 minutes')
    order by (not x.tx), x.next_at limit least(greatest(p_limit, 1), 500)
    for update of x skip locked);
  update workflow_runs set claimed_at = now() where id = any(ids);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'workflow_id', r.workflow_id, 'workflow_name', w.name, 'version', r.version, 'contact_id', r.contact_id, 'at_step', r.at_step,
      'wait', r.wait, 'started_at', r.started_at, 'next_at', r.next_at, 'body', v.body) order by (not r.tx), r.next_at)
    from workflow_runs r join workflows w on w.id = r.workflow_id join workflow_versions v on v.workflow_id = r.workflow_id and v.version = r.version
    where r.id = any(ids)), '[]');
end;
$$;

/* A run follows the contact it was merged into. A transactional one always does: a person can have many. */
create or replace function public.workflow_follow(p_run uuid, p_contact uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r workflow_runs%rowtype;
begin
  select * into r from workflow_runs where id = p_run for update;
  if not exists (select 1 from contacts c where c.id = p_contact and c.workspace_id = r.workspace_id and c.deleted_at is null) then return false; end if;
  if not r.tx and exists (select 1 from workflow_runs x where x.workflow_id = r.workflow_id and x.contact_id = p_contact and x.id <> r.id) then
    update workflow_runs set status = 'exited', exit_reason = 'merged into another run', ended_at = now(), claimed_at = null where id = p_run;
    return false;
  end if;
  update workflow_runs set contact_id = p_contact where id = p_run;
  return true;
end;
$$;

/* Publish (069): a transactional email is kept as one, with the details it needs. */
create or replace function public.workflow_publish(p_id uuid, p_user uuid, p_body jsonb, p_emails jsonb, p_note text default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
  v int;
  e jsonb;
  eid uuid;
begin
  select * into w from workflows where id = p_id for update;
  if w.id is null then raise exception 'Workflow not found'; end if;
  v := coalesce((select max(version) from workflow_versions where workflow_id = p_id), 0) + 1;
  insert into workflow_versions (workflow_id, workspace_id, version, body, note, published_by) values (p_id, w.workspace_id, v, p_body, left(p_note, 300), p_user);
  for e in select * from jsonb_array_elements(coalesce(p_emails, '[]')) loop
    eid := email_create(w.workspace_id, p_user, jsonb_build_object('kind', case when coalesce((e->>'tx')::boolean, false) then 'transactional' else 'journey' end, 'name', case when coalesce((e->>'tx')::boolean, false) then left(w.name, 200) else left(w.name || ': ' || coalesce(e->>'subject', ''), 200) end, 'subject', e->>'subject',
      'preheader', e->>'preheader', 'html', e->>'html', 'text', e->>'text', 'links', coalesce(e->'links', '[]'), 'marketing', not coalesce((e->>'tx')::boolean, false)));
    if coalesce((e->>'tx')::boolean, false) and coalesce((e->>'hide')::boolean, true) then update emails set hide_data = true where id = eid; end if;
    insert into workflow_emails (workflow_id, version, step_id, email_id, needs)
    values (p_id, v, e->>'step', eid, coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(e->'needs') = 'array' then e->'needs' else '[]' end)), '{}'));
  end loop;
  update workflows set status = 'live', live_version = v, trigger_kind = p_body->'trigger'->>'kind', live_at = coalesce(case when status = 'live' then live_at end, now()), draft = p_body, updated_at = now() where id = p_id;
  delete from workflow_watch where workflow_id = p_id;
  if p_body->'trigger'->>'kind' = 'field' then
    insert into workflow_watch (workspace_id, workflow_id, key) values (w.workspace_id, p_id, p_body->'trigger'->>'key') on conflict do nothing;
  end if;
  insert into audit_log (workspace_id, actor, action, target, data) values (w.workspace_id, p_user, 'workflow.publish', p_id::text, jsonb_build_object('version', v));
  return v;
end;
$$;

create or replace function public.workflow_step_done(p_run uuid, p_step text, p_visit int, p_status text, p_result jsonb, p_next text, p_next_at timestamptz, p_wait jsonb, p_run_status text, p_exit text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  wid uuid;
begin
  if p_step is not null then
    update workflow_steps_done set status = p_status, result = coalesce(p_result, '{}'), at = now() where run_id = p_run and step_id = p_step and visit = p_visit;
  end if;
  update workflow_runs set
    at_step = p_next,
    next_at = coalesce(p_next_at, now()),
    wait = p_wait,
    status = p_run_status,
    exit_reason = case when p_run_status in ('done', 'exited', 'failed') then coalesce(p_exit, exit_reason) else null end,
    ended_at = case when p_run_status in ('done', 'exited', 'failed') then now() else null end,
    claimed_at = null
  where id = p_run
  returning workflow_id into wid;
  -- What the call sent goes as soon as the run ends. After a failed step it stays a day, so Try again can use it.
  if p_run_status in ('done', 'exited') and not exists (select 1 from workflow_steps_done d where d.run_id = p_run and d.status = 'failed') then
    delete from workflow_run_data where run_id = p_run;
  end if;
  return exists (select 1 from workflows where id = wid and status = 'live');
end;
$$;

/* Try a failed step again, while what it was sent is still kept. */
create or replace function public.workflow_retry(p_run uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r workflow_runs%rowtype;
  failed text;
begin
  select * into r from workflow_runs where id = p_run for update;
  if r.id is null or not is_member(r.workspace_id) then raise exception 'Run not found'; end if;
  select step_id into failed from workflow_steps_done where run_id = p_run and status = 'failed' order by at desc limit 1;
  if failed is null then raise exception 'Nothing failed on this run'; end if;
  if r.tx and not exists (select 1 from workflow_run_data d where d.run_id = p_run) then raise exception 'Its details were deleted. Send it again from your app'; end if;
  delete from workflow_steps_done where run_id = p_run and step_id = failed;
  update workflow_runs set status = 'active', at_step = failed, next_at = now(), ended_at = null, exit_reason = null, claimed_at = null where id = p_run;
  insert into audit_log (workspace_id, actor, action, target, data) values (r.workspace_id, auth.uid(), 'workflow.retry', p_run::text, jsonb_build_object('step', failed));
end;
$$;

-- A transactional workflow starts only from a call with its details, never by adding a person to it.
create or replace function public.workflow_enter(p_id uuid, p_contacts uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
  n int;
begin
  select * into w from workflows where id = p_id;
  if w.id is null or not is_member(w.workspace_id) then raise exception 'Workflow not found'; end if;
  if w.status <> 'live' then raise exception 'Make the workflow live first'; end if;
  if exists (select 1 from workflow_versions v where v.workflow_id = w.id and v.version = w.live_version and jsonb_typeof(v.body->'tx') = 'object') then raise exception 'A transactional workflow starts from your app'; end if;
  if cardinality(p_contacts) > 5000 then raise exception 'Up to 5,000 at a time'; end if;
  insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key, at_step)
  select w.workspace_id, w.id, w.live_version, c.id, 'manual:' || c.id || ':' || to_char(now(), 'YYYY-MM-DD'), null
  from contacts c where c.workspace_id = w.workspace_id and c.id = any(p_contacts) and c.deleted_at is null
    and workflow_may_start(w.id, c.id)
  on conflict (workflow_id, key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.api_workflow_enter(p_ws uuid, p_workflow uuid, p_contact uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
  n int;
begin
  select * into w from workflows where id = p_workflow and workspace_id = p_ws;
  if w.id is null then raise exception 'workflow_not_found'; end if;
  if w.status <> 'live' then raise exception 'workflow_not_live'; end if;
  if exists (select 1 from workflow_versions v where v.workflow_id = w.id and v.version = w.live_version and jsonb_typeof(v.body->'tx') = 'object') then raise exception 'workflow_transactional'; end if;
  insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key, at_step)
  select w.workspace_id, w.id, w.live_version, c.id, 'api:' || c.id || ':' || to_char(now(), 'YYYY-MM-DD'), null
  from contacts c where c.workspace_id = p_ws and c.id = p_contact and c.deleted_at is null and workflow_may_start(w.id, c.id)
  on conflict (workflow_id, key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Emails sent by their ID have a slug; a workflow's published ones don't, and stay out of these.
create or replace function public.transactional_new(p_ws uuid, p_name text, p_doc jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n text := left(coalesce(nullif(btrim(p_name), ''), 'Untitled email'), 200);
  base text;
  sl text;
  i int := 1;
  eid uuid;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_doc is not null and jsonb_typeof(p_doc) <> 'object' then raise exception 'The email is not valid'; end if;
  if (select count(*) from emails where workspace_id = p_ws and kind = 'transactional' and slug is not null and status <> 'archived') >= 200 then raise exception 'Up to 200 transactional emails'; end if;
  base := left(trim(both '-' from regexp_replace(lower(n), '[^a-z0-9]+', '-', 'g')), 50);
  if base = '' then base := 'email'; end if;
  sl := base;
  while exists (select 1 from emails where workspace_id = p_ws and kind = 'transactional' and status <> 'archived' and slug = sl) loop
    i := i + 1;
    sl := base || '-' || i;
  end loop;
  insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, marketing, slug, created_by, updated_by)
  values (p_ws, n, 'transactional', n, '', '', '', p_doc, 'draft', false, sl, auth.uid(), auth.uid())
  returning id into eid;
  return jsonb_build_object('id', eid, 'slug', sl);
end;
$$;

create or replace function public.transactional_overview(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]')
    from (
      select e.id, e.name, e.slug, e.subject, e.created_at, e.updated_at, e.marketing, e.hide_data, e.group_id,
        e.folder_id, e.from_name, e.from_email, e.reply_to, tx_sender_state(p_ws, coalesce(e.from_email, s.from_email), e.marketing) as sender_state,
        count(m.id) as sends,
        count(m.id) filter (where m.status in ('delivered', 'complained')) as delivered,
        count(m.id) filter (where m.first_open_at is not null and not coalesce(m.bot_open, false)) as opened,
        count(m.id) filter (where m.first_click_at is not null) as clicked,
        count(m.id) filter (where m.status in ('bounced', 'rejected', 'failed', 'skipped')) as failed
      from emails e
      left join send_settings s on s.workspace_id = e.workspace_id
      left join email_messages m on m.email_id = e.id and m.created_at > now() - interval '30 days' and not m.test
      where e.workspace_id = p_ws and e.kind = 'transactional' and e.slug is not null and e.status <> 'archived'
      group by e.id, s.from_email
    ) x
  );
end;
$$;

create or replace function public.sending_domains_overview(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s send_settings;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into s from send_settings where workspace_id = p_ws;
  return jsonb_build_object(
    'from_email', s.from_email, 'test_sender', test_sender(),
    'domains', coalesce((select jsonb_agg(jsonb_build_object(
      'id', d.id, 'domain', d.domain, 'status', d.status, 'tx_ready', d.tx_ready, 'records', d.records, 'error', d.error,
      'checked_at', d.checked_at, 'created_at', d.created_at, 'verified_at', d.verified_at,
      'until', d.failing_since + domain_grace(), 'lost_at', d.lost_at,
      'provider', d.provider, 'provider_id', d.provider_id, 'ses_status', d.ses_status, 'ses_records', d.ses_records, 'ses_error', d.ses_error,
      'campaigns', coalesce((select x.id from sending_domains x where x.workspace_id = p_ws and (lower(split_part(s.from_email, '@', 2)) = x.domain or lower(split_part(s.from_email, '@', 2)) like '%.' || x.domain) order by length(x.domain) desc limit 1) = d.id, false),
      'emails', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name) order by e.name) from emails e
        where e.workspace_id = p_ws and e.kind = 'transactional' and e.slug is not null and e.status <> 'archived'
          and (select x.id from sending_domains x where x.workspace_id = p_ws
                and (lower(split_part(coalesce(e.from_email, s.from_email), '@', 2)) = x.domain or lower(split_part(coalesce(e.from_email, s.from_email), '@', 2)) like '%.' || x.domain)
              order by length(x.domain) desc limit 1) = d.id), '[]')
    ) order by d.created_at) from sending_domains d where d.workspace_id = p_ws), '[]'));
end;
$$;

create or replace function public.transactional_daily() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from api_keys where expires_at < now() - interval '30 days';
  update email_messages set vars = '{}', tx_extra = '{}'
  where id in (select id from email_messages where tx and created_at < now() - interval '30 days' and (vars <> '{}'::jsonb or tx_extra <> '{}'::jsonb) limit 50000);
  delete from tx_attachments a using email_messages m where m.id = a.message_id and a.created_at < now() - interval '8 days';
  delete from tx_month where month < (date_trunc('month', now()) - interval '13 months')::date;
  delete from tx_day where day < now()::date - 40;
  delete from api_rate where at < now() - interval '1 hour';
  -- Transactional workflows (233): what a failed run was sent goes after a day, and the run itself after 30.
  delete from workflow_run_data d using workflow_runs r where r.id = d.run_id and r.ended_at < now() - interval '1 day';
  delete from workflow_runs where id in (select id from workflow_runs where tx and ended_at < now() - interval '30 days' limit 200000);
end;
$$;

/*
 * A test of a transactional workflow's email as it's being written: it goes through the transactional sender with the
 * details typed in the editor, marked test, so it counts toward no limit and changes no one.
 */
create or replace function public.workflow_email_test(p_ws uuid, p_user uuid, p_values jsonb, p_to text[], p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  eid uuid;
  addr text;
  one jsonb;
  out jsonb := '[]';
  max_to constant int := 5;
  per_hour constant int := 100;
begin
  if not exists (select 1 from workspace_members where workspace_id = p_ws and user_id = p_user) then raise exception 'Workspace not found'; end if;
  if coalesce(array_length(p_to, 1), 0) = 0 or array_length(p_to, 1) > max_to then raise exception 'Send a test to 1 to 5 addresses'; end if;
  if (select count(*) from email_messages where workspace_id = p_ws and tx and test and created_at > now() - interval '1 hour') + array_length(p_to, 1) > per_hour then
    raise exception 'Too many tests this hour. Try again later';
  end if;
  eid := email_create(p_ws, p_user, p_values || '{"kind": "transactional", "marketing": false}');
  if coalesce((p_values->>'hide')::boolean, true) then update emails set hide_data = true where id = eid; end if;
  foreach addr in array p_to loop
    one := transactional_send_v2(p_ws, eid, addr, p_data, 'test:' || eid || ':' || lower(btrim(addr)), null, '{"test": true}', null);
    out := out || jsonb_build_object('to', lower(btrim(addr)), 'id', one->>'id', 'status', one->>'status');
  end loop;
  return out;
end;
$$;

/* Transactional emails sit in the Workflows list with the rest (233), so they go in its folders too. */
create or replace function public.email_set_folder(p_ws uuid, p_id uuid, p_folder uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_folder is not null and not exists (select 1 from workflow_folders where id = p_folder and workspace_id = p_ws) then raise exception 'Folder not found'; end if;
  update emails set folder_id = p_folder where id = p_id and workspace_id = p_ws and (kind = 'broadcast' or (kind = 'transactional' and slug is not null));
  return found;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['workflow_email_test(uuid, uuid, jsonb, text[], jsonb)', 'event_scalars(jsonb)', 'contact_words(uuid)', 'workflow_email_tx(uuid, text, jsonb, jsonb)',
    'api_event_send(uuid, text, text, jsonb, jsonb, boolean, text, jsonb, jsonb)', 'api_event_add(uuid, text, text, jsonb, jsonb, boolean, text)',
    'workflow_claim_run(uuid)', 'workflow_run_event(uuid)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end;
$$;

notify pgrst, 'reload schema';
