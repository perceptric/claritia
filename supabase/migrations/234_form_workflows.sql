-- Every form has a workflow of its own (docs/forms-guided.md, docs/workflows.md). The emails a form sends (the thank-you
-- to the person, the alert to the team) are its steps, and more steps can be added after them.
--   workflows.form_id            the form a workflow belongs to: made with the form, named after it, gone with it. One per
--                                form. They don't count toward the 100 workflows a workspace may have.
--   workflow_runs.submission_id  the answer that started the run. A form's workflow runs once for every answer, also for
--                                one with no email, so its runs start from form_flow_start and never from workflow_scan.
--   Two step kinds, only in a form's workflow: reply (the thank-you email) and team (email your team). They go out the way
--   the form's emails always did (worker-intel/jobs/forms.ts), claimed in form_notify_sent, so nobody gets one twice.
-- Forms made before this one: the emails that were on move into a workflow that's on, with the same words and addresses.
-- With both off, the workflow is there, switched off.
-- Also: "Email my results" (104) could never be claimed, so it never went. Its part is allowed now.

alter table public.workflows add column if not exists form_id uuid references public.forms (id) on delete cascade;
create unique index if not exists workflows_form on public.workflows (form_id) where form_id is not null;
alter table public.workflow_runs add column if not exists submission_id uuid references public.submissions (id) on delete cascade;
create index if not exists workflow_runs_submission on public.workflow_runs (submission_id) where submission_id is not null;
create index if not exists workflow_runs_form_ended on public.workflow_runs (ended_at) where submission_id is not null;

-- 'alert:<address>' and 'reply' are the form's first emails; a second team or thank-you step carries its step's id.
alter table public.form_notify_sent drop constraint if exists form_notify_sent_part_check;
alter table public.form_notify_sent add constraint form_notify_sent_part_check check (part ~ '^(alert:([A-Za-z0-9_-]{1,40}/)?[^\s]{3,254}|slack|reply|reply:[A-Za-z0-9_-]{1,40}|results)$');
create or replace function public.form_notify_claim(p_sid uuid, p_parts text[]) returns text[]
language sql security definer set search_path = public as $$
  with ins as (
    insert into form_notify_sent (submission_id, part) select p_sid, x from unnest(p_parts) x where x ~ '^(alert:([A-Za-z0-9_-]{1,40}/)?[^\s]{3,254}|slack|reply|reply:[A-Za-z0-9_-]{1,40}|results)$'
    on conflict do nothing returning part)
  select coalesce(array_agg(part), '{}') from ins;
$$;

create or replace function public.form_flow_trigger(p_form uuid) returns jsonb
language sql immutable as $$ select jsonb_build_object('kind', 'form', 'forms', jsonb_build_array(p_form)) $$;

/* Whether a form's settings send the thank-you ('reply') or the team email ('notify'), as they were kept on the form. */
create or replace function public.form_emails_on(p_body jsonb, p_part text) returns boolean
language sql immutable as $$
  select case p_part
    when 'reply' then coalesce(p_body->'reply'->>'on', '') = 'true' and btrim(coalesce(p_body->'reply'->>'body', '')) <> ''
    else coalesce(p_body->'notify'->>'on', '') = 'true' and jsonb_typeof(p_body->'notify'->'to') = 'array' and jsonb_array_length(p_body->'notify'->'to') > 0 end;
$$;

/*
 * A form's workflow, from the emails its settings had (p_body). p_all: both steps, whichever were on (a new form, or one
 * that sent nothing); without it, only the ones that were on. p_to: who the team email goes to when nobody was picked;
 * with nobody at all, that step is left out.
 */
create or replace function public.form_flow_body(p_form uuid, p_body jsonb, p_all boolean, p_to text) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  n jsonb := case when jsonb_typeof(p_body->'notify') = 'object' then p_body->'notify' else '{}' end;
  r jsonb := case when jsonb_typeof(p_body->'reply') = 'object' then p_body->'reply' else '{}' end;
  -- Words written before are kept, also when the email was off.
  own boolean := btrim(coalesce(r->>'body', '')) <> '';
  mails jsonb := case when jsonb_typeof(n->'to') = 'array' then n->'to' else '[]' end;
  steps jsonb := '[]';
begin
  if jsonb_array_length(mails) = 0 and coalesce(p_to, '') <> '' then mails := jsonb_build_array(lower(p_to)); end if;
  if p_all or form_emails_on(p_body, 'reply') then
    steps := steps || jsonb_build_object('id', 'reply', 'kind', 'reply',
      'from', case when own then coalesce(r->>'from', 'owner') else 'team' end,
      'subject', case when own then coalesce(nullif(btrim(r->>'subject'), ''), 'Thanks, {{first_name|there}}') else 'Thanks for getting in touch' end,
      'body', case when own then r->>'body' else E'Hi {{first_name|there}},\n\nThank you for writing to us. We read every answer and will get back to you soon.' end,
      'workOnly', case when own then coalesce(r->>'workOnly', 'true') <> 'false' else false end);
  end if;
  if (p_all or form_emails_on(p_body, 'notify')) and jsonb_array_length(mails) > 0 then
    steps := steps || jsonb_build_object('id', 'team', 'kind', 'team', 'to', mails,
      'subject', coalesce(nullif(btrim(n->>'subject'), ''), 'New submission: {{form}} from {{name}}'),
      'answers', coalesce(n->>'answers', 'true') <> 'false');
  end if;
  return jsonb_build_object('trigger', form_flow_trigger(p_form), 'steps', steps, 'goals', '[]'::jsonb, 'entry', jsonb_build_object('mode', 'repeat', 'gapDays', 1));
end;
$$;

/* Who a new form's answers go to: the person who made it, or the workspace's first owner. */
create or replace function public.form_flow_to(p_ws uuid, p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select u.email from auth.users u where u.id = p_user),
    (select u.email from workspace_members m join auth.users u on u.id = m.user_id where m.workspace_id = p_ws and m.role = 'owner' order by m.created_at limit 1));
$$;

/*
 * A new form gets its workflow with it, however it's made. It starts with the form's first publish (startFormFlow in
 * src/lib/workflows/publish.ts). A form that's live from the start (one made in a chat before sign-up) has it off.
 */
create or replace function public.form_flow_new() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into workflows (workspace_id, name, status, draft, created_by, form_id)
  values (new.workspace_id, coalesce(nullif(btrim(left(new.name, 120)), ''), 'Untitled form'), case when new.status = 'draft' then 'draft' else 'paused' end,
    form_flow_body(new.id, new.draft, true, form_flow_to(new.workspace_id, new.created_by)), new.created_by, new.id)
  on conflict do nothing;
  return null;
end;
$$;
drop trigger if exists form_flow_new on public.forms;
create trigger form_flow_new after insert on public.forms for each row execute function public.form_flow_new();

create or replace function public.form_flow_renamed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update workflows set name = coalesce(nullif(btrim(left(new.name, 120)), ''), name) where form_id = new.id;
  return null;
end;
$$;
drop trigger if exists form_flow_renamed on public.forms;
create trigger form_flow_renamed after update of name on public.forms for each row when (old.name is distinct from new.name) execute function public.form_flow_renamed();

/* A copy of a form takes its emails along: the original's steps, off when the original's are off. */
create or replace function public.form_flow_copy(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  a workflows%rowtype;
  b workflows%rowtype;
begin
  select * into a from workflows where form_id = p_from;
  select * into b from workflows where form_id = p_to for update;
  if a.id is null or b.id is null or a.workspace_id <> b.workspace_id or not is_member(b.workspace_id) then raise exception 'Form not found'; end if;
  if b.live_version is not null then raise exception 'This form''s workflow already started'; end if;
  update workflows set draft = a.draft || jsonb_build_object('trigger', form_flow_trigger(p_to)), draft_revision = draft_revision + 1,
    status = case when a.status = 'paused' then 'paused' else status end, updated_at = now()
  where id = b.id;
end;
$$;

/* Each form's workflow for the lists: its state, and how many emails it sends. */
create or replace function public.form_flows(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'form_id', w.form_id, 'status', w.status, 'live', w.live_version is not null,
    'emails', jsonb_array_length(jsonb_path_query_array(w.draft, 'strict $.steps.** ? (@.kind == "email" || @.kind == "reply" || @.kind == "team")', '{}', true)),
    'answers', (select count(*) from submissions s where s.form_id = w.form_id and not s.spam and not s.test))), '[]')
  from workflows w where w.workspace_id = p_ws and w.form_id is not null and is_member(p_ws);
$$;

/*
 * An answer came in: starts the form's workflow for it, once per answer. own: the form has a workflow, so its emails are
 * the workflow's to send. run: the run to move, when the workflow is on. Internal (the form_notify job).
 */
create or replace function public.form_flow_start(p_sid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s submissions%rowtype;
  w workflows%rowtype;
  rid uuid;
begin
  select * into s from submissions where id = p_sid;
  select * into w from workflows where form_id = s.form_id;
  if w.id is null then return '{"own": false}'; end if;
  if w.status <> 'live' or w.live_version is null or s.spam or s.test then return '{"own": true}'; end if;
  insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key, submission_id)
  values (w.workspace_id, w.id, w.live_version, s.contact_id, 'sub:' || p_sid, p_sid)
  on conflict (workflow_id, key) do nothing;
  select id into rid from workflow_runs where workflow_id = w.id and key = 'sub:' || p_sid;
  return jsonb_build_object('own', true, 'run', rid);
end;
$$;

-- The workflow functions that now know about a form's own workflow -----------------------------------------------------

create or replace function public.workflow_scan() returns integer
language plpgsql security definer set search_path = public as $$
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
  end loop;
  return started;
end;
$$;

create or replace function public.workflow_save(p_ws uuid, p_id uuid, p_name text, p_draft jsonb, p_revision int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Name the workflow'; end if;
  if p_id is null then
    if (select count(*) from workflows where workspace_id = p_ws and meeting_type_id is null and form_id is null) >= 100 then raise exception 'Up to 100 workflows'; end if;
    insert into workflows (workspace_id, name, draft, created_by) values (p_ws, left(trim(p_name), 120), coalesce(p_draft, '{}'), auth.uid()) returning * into w;
    return jsonb_build_object('id', w.id, 'revision', w.draft_revision);
  end if;
  select * into w from workflows where id = p_id and workspace_id = p_ws for update;
  if w.id is null then raise exception 'Workflow not found'; end if;
  if p_revision is not null and p_revision <> w.draft_revision then raise exception 'Someone else changed this workflow. Reload to see their changes.'; end if;
  -- A form's own workflow keeps its form's name, and always starts from that form.
  if w.form_id is not null then
    p_name := w.name;
    p_draft := coalesce(p_draft, w.draft) || jsonb_build_object('trigger', form_flow_trigger(w.form_id));
  end if;
  update workflows set name = left(trim(p_name), 120), draft = coalesce(p_draft, draft), draft_revision = draft_revision + 1, updated_at = now() where id = p_id returning * into w;
  return jsonb_build_object('id', w.id, 'revision', w.draft_revision);
end;
$$;

create or replace function public.workflow_duplicate(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
  nid uuid;
begin
  select * into w from workflows where id = p_id;
  if w.id is null or not is_member(w.workspace_id) then raise exception 'Workflow not found'; end if;
  if w.meeting_kind is not null then raise exception 'A meeting workflow can''t be copied'; end if;
  if w.form_id is not null then raise exception 'A form''s own workflow is copied with its form'; end if;
  if (select count(*) from workflows where workspace_id = w.workspace_id and meeting_type_id is null and form_id is null) >= 100 then raise exception 'Up to 100 workflows'; end if;
  insert into workflows (workspace_id, name, draft, folder_id, created_by)
  values (w.workspace_id, left(w.name || ' copy', 120), w.draft, w.folder_id, auth.uid())
  returning id into nid;
  insert into audit_log (workspace_id, actor, action, target, data) values (w.workspace_id, auth.uid(), 'workflow.duplicate', nid::text, jsonb_build_object('from', p_id));
  return nid;
end;
$$;

create or replace function public.workflow_defaults(p_ws uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  it jsonb;
  names text[];
  fname text;
  fid uuid;
  made int := 0;
  i int;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 10 then raise exception 'Bad starting workflows'; end if;
  perform pg_advisory_xact_lock(hashtext('workflow_folders:' || p_ws::text));
  if (select workflow_defaults_at from workspaces where id = p_ws) is not null then return 0; end if;
  update workspaces set workflow_defaults_at = now() where id = p_ws;
  if (select count(*) from workflows where workspace_id = p_ws and form_id is null) + jsonb_array_length(p_items) > 100 then return 0; end if;

  -- The starting folders go first, in the order they're named; older folders move down after them.
  select array_agg(f order by o) into names from (
    select it2->>'folder' f, min(o) o from jsonb_array_elements(p_items) with ordinality x(it2, o) group by it2->>'folder'
  ) g;
  if (select count(*) from workflow_folders where workspace_id = p_ws) + coalesce(array_length(names, 1), 0) > 50 then return 0; end if;
  update workflow_folders set position = position + coalesce(array_length(names, 1), 0) where workspace_id = p_ws;
  for i in 1 .. coalesce(array_length(names, 1), 0) loop
    fname := left(btrim(coalesce(names[i], '')), 60);
    if fname = '' then raise exception 'Name the folder'; end if;
    insert into workflow_folders (workspace_id, name, position) values (p_ws, fname, i - 1);
  end loop;

  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(btrim(it->>'name'), '') = '' or jsonb_typeof(it->'draft') <> 'object' then raise exception 'Bad starting workflows'; end if;
    select id into fid from workflow_folders where workspace_id = p_ws and name = left(btrim(it->>'folder'), 60) order by position limit 1;
    insert into workflows (workspace_id, name, draft, folder_id, created_by)
    values (p_ws, left(btrim(it->>'name'), 120), it->'draft', fid, auth.uid());
    made := made + 1;
  end loop;
  return made;
end;
$$;

create or replace function public.workflow_folders_start(p_ws uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int := 0;
  st record;
  fid uuid;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  perform pg_advisory_xact_lock(hashtext('workflow_folders:' || p_ws::text));
  if exists (select 1 from workflow_folders where workspace_id = p_ws) then return 0; end if;
  for st in
    select x.stage, x.label, x.ord from (values ('trial', 'Trial', 1), ('pipeline', 'Pipeline', 2), ('customer', 'Customer', 3)) x(stage, label, ord)
    where exists (select 1 from workflows w where w.workspace_id = p_ws and w.stage = x.stage)
    order by x.ord
  loop
    insert into workflow_folders (workspace_id, name, position) values (p_ws, st.label, n) returning id into fid;
    update workflows set folder_id = fid where workspace_id = p_ws and stage = st.stage and folder_id is null;
    n := n + 1;
  end loop;
  if exists (select 1 from workflows where workspace_id = p_ws and folder_id is null and form_id is null) then
    insert into workflow_folders (workspace_id, name, position) values (p_ws, 'Workflows', n) returning id into fid;
    update workflows set folder_id = fid where workspace_id = p_ws and folder_id is null and form_id is null;
    n := n + 1;
  end if;
  return n;
end;
$$;

create or replace function public.workflow_set_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
begin
  select * into w from workflows where id = p_id;
  if w.id is null or not is_member(w.workspace_id) then raise exception 'Workflow not found'; end if;
  if p_status not in ('live', 'paused') then raise exception 'Pick live or paused'; end if;
  if p_status = 'live' and w.live_version is null then
    -- A form's own workflow, switched back on before the form is out: it waits for the form's first publish.
    if w.form_id is null or not exists (select 1 from forms f where f.id = w.form_id and f.status = 'draft') then raise exception 'Make it live first'; end if;
    p_status := 'draft';
  end if;
  if p_status = 'paused' and w.meeting_kind in ('confirmed', 'moved', 'canceled') then raise exception 'This workflow sends the calendar invite, so it stays on'; end if;
  update workflows set status = p_status, updated_at = now() where id = p_id;
  insert into audit_log (workspace_id, actor, action, target) values (w.workspace_id, auth.uid(), 'workflow.' || p_status, p_id::text);
end;
$$;

create or replace function public.workflow_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
begin
  select * into w from workflows where id = p_id;
  if w.id is null or not is_member(w.workspace_id) then raise exception 'Workflow not found'; end if;
  if w.meeting_kind in ('confirmed', 'moved', 'canceled') then raise exception 'This workflow sends the calendar invite, so it stays'; end if;
  if w.form_id is not null then raise exception 'This workflow belongs to its form. Turn it off instead'; end if;
  delete from workflows where id = p_id;
  insert into audit_log (workspace_id, actor, action, target, data) values (w.workspace_id, auth.uid(), 'workflow.delete', p_id::text, jsonb_build_object('name', w.name));
end;
$$;

create or replace function public.workflow_rename(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
begin
  select * into w from workflows where id = p_id;
  if w.id is null or not is_member(w.workspace_id) then raise exception 'Workflow not found'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'Name the workflow'; end if;
  if w.form_id is not null then raise exception 'This workflow has its form''s name. Rename the form'; end if;
  update workflows set name = left(btrim(p_name), 120), updated_at = now() where id = p_id;
end;
$$;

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
  if w.form_id is not null then raise exception 'This workflow starts when someone sends its form'; end if;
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
  if w.form_id is not null then raise exception 'workflow_form'; end if;
  insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key, at_step)
  select w.workspace_id, w.id, w.live_version, c.id, 'api:' || c.id || ':' || to_char(now(), 'YYYY-MM-DD'), null
  from contacts c where c.workspace_id = p_ws and c.id = p_contact and c.deleted_at is null and workflow_may_start(w.id, c.id)
  on conflict (workflow_id, key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.workflow_facts(p_run uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'contact', jsonb_build_object('id', c.id, 'email', coalesce(c.email_clean, r.to_email), 'email_class', c.email_class, 'first_name', c.first_name, 'last_name', c.last_name,
      'title', c.title, 'seniority', c.seniority, 'department', c.department, 'country', c.country, 'region', c.region, 'lifecycle', c.lifecycle,
      'lead_status', c.lead_status, 'score', c.score, 'score_band', c.score_band, 'qualify_outcome', c.qualify_outcome, 'timezone', c.timezone,
      'owner', c.owner_user_id, 'fields', c.fields, 'deleted', c.id is not null and c.deleted_at is not null, 'merged_into', c.merged_into,
      'suppressed', exists (select 1 from suppressions s where s.workspace_id = r.workspace_id and s.email_clean = coalesce(c.email_clean, r.to_email))),
    'company', (select jsonb_strip_nulls(jsonb_build_object('name', co.name, 'domain', co.domain, 'industry', co.industry, 'size', co.size, 'employees', co.employees, 'country', co.country)) from companies co where co.id = c.company_id),
    'answers', coalesce((select s."values" from submissions s where s.id = r.submission_id), (select s."values" from submissions s where s.contact_id = c.id and not s.test order by s.created_at desc limit 1), '{}'),
    'submission', r.submission_id,
    'booked', exists (select 1 from meetings m where m.contact_id = c.id and m.created_at >= r.started_at and m.status in ('booked', 'held')),
    'tz', coalesce(c.timezone, (select timezone from send_settings where workspace_id = r.workspace_id)),
    'owner', (select jsonb_build_object('id', u.id, 'email', u.email,
                'name', coalesce((select nullif(trim(bp.name), '') from booking_profiles bp where bp.workspace_id = r.workspace_id and bp.user_id = u.id), split_part(u.email, '@', 1)))
              from auth.users u where u.id = c.owner_user_id))
  from workflow_runs r left join contacts c on c.id = r.contact_id
  where r.id = p_run and (c.id is not null or (r.contact_id is null and (r.to_email is not null or r.submission_id is not null)));
$$;

create or replace function public.workflow_follow(p_run uuid, p_contact uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r workflow_runs%rowtype;
begin
  select * into r from workflow_runs where id = p_run for update;
  if not exists (select 1 from contacts c where c.id = p_contact and c.workspace_id = r.workspace_id and c.deleted_at is null) then return false; end if;
  if not r.tx and r.submission_id is null and exists (select 1 from workflow_runs x where x.workflow_id = r.workflow_id and x.contact_id = p_contact and x.id <> r.id) then
    update workflow_runs set status = 'exited', exit_reason = 'merged into another run', ended_at = now(), claimed_at = null where id = p_run;
    return false;
  end if;
  update workflow_runs set contact_id = p_contact where id = p_run;
  return true;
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
  -- A form's own workflow has a run for every answer (234): kept 90 days.
  delete from workflow_runs where id in (select id from workflow_runs where submission_id is not null and ended_at < now() - interval '90 days' limit 200000);
end;
$$;

create or replace function public.form_submit_all(p_form uuid, p_version int, p_idem text, p_values jsonb, p_hidden jsonb, p_contact jsonb,
  p_consent jsonb, p_country text, p_spam text, p_test boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  b jsonb;
  ws uuid;
  per numeric;
  spam text := p_spam;
  contact jsonb := p_contact;
  r jsonb;
  sid text;
begin
  select v.body, f.workspace_id into b, ws from form_versions v join forms f on f.id = v.form_id where v.form_id = p_form and v.version = p_version;
  -- Past the hourly limit (submissions in the last hour, spam and tests aside): kept in Spam, never a contact.
  per := case when jsonb_typeof(b->'spam'->'perHour') = 'number' then (b->'spam'->>'perHour')::numeric end;
  if spam is null and not coalesce(p_test, false) and per > 0 and form_hour_count(p_form) >= per then
    spam := 'rate';
    contact := null;
  end if;
  -- form_submit refuses a form that isn't live and a version it doesn't have.
  r := form_submit(p_form, p_version, p_idem, p_values, p_hidden, contact, p_consent, p_country, spam, p_test);
  sid := r->>'id';
  -- One job for what the form sends (it waits for routing): it starts the form's own workflow (234) and posts in Slack.
  -- The key is the submission's, so a repeat never queues twice.
  if not coalesce((r->>'repeat')::boolean, false) and spam is null and not coalesce(p_test, false) and sid is not null
    and ((b->'notify'->'on' = 'true'::jsonb and b->'notify'->'slack' = 'true'::jsonb) or exists (select 1 from workflows w where w.form_id = p_form and w.status = 'live')) then
    perform enqueue_job(ws, 'form_notify', 'form_notify:' || sid, jsonb_build_object('submission', sid));
  end if;
  return r || jsonb_build_object('spam', spam, 'notified', true);
end;
$$;

-- The forms made before this -------------------------------------------------------------------------------------------

do $$
declare
  f record;
  live jsonb;
  on_live boolean;
  on_draft boolean;
  lv jsonb;
  dr jsonb;
  st text;
  wid uuid;
begin
  for f in select x.*, form_flow_to(x.workspace_id, x.created_by) as who from forms x where not exists (select 1 from workflows w where w.form_id = x.id) order by x.created_at loop
    live := case when f.version > 0 then (select v.body from form_versions v where v.form_id = f.id and v.version = f.version) end;
    on_live := coalesce(form_emails_on(live, 'reply') or form_emails_on(live, 'notify'), false);
    on_draft := coalesce(form_emails_on(f.draft, 'reply') or form_emails_on(f.draft, 'notify'), false);
    -- What sends now goes on as it is; words changed in the draft and not published yet wait there the same way.
    lv := case when on_live then form_flow_body(f.id, live, false, f.who) end;
    dr := case when on_draft then form_flow_body(f.id, f.draft, false, f.who) when on_live then lv else form_flow_body(f.id, f.draft, true, f.who) end;
    st := case when on_live then 'live' when f.version = 0 and on_draft then 'draft' else 'paused' end;
    insert into workflows (workspace_id, name, status, draft, created_by, form_id, trigger_kind, live_version, live_at, created_at, updated_at)
    values (f.workspace_id, coalesce(nullif(btrim(left(f.name, 120)), ''), 'Untitled form'), st, dr, f.created_by, f.id,
      case when on_live then 'form' end, case when on_live then 1 end, case when on_live then now() end, f.created_at, f.updated_at)
    returning id into wid;
    if on_live then
      insert into workflow_versions (workflow_id, workspace_id, version, body, note, published_by) values (wid, f.workspace_id, 1, lv, 'Moved from the form''s settings', f.created_by);
    end if;
  end loop;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['form_flow_start(uuid)', 'form_flow_new()', 'form_flow_renamed()', 'form_flow_body(uuid, jsonb, boolean, text)', 'form_flow_to(uuid, uuid)', 'form_emails_on(jsonb, text)', 'form_flow_trigger(uuid)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  foreach f in array array['form_flow_copy(uuid, uuid)', 'form_flows(uuid)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;

notify pgrst, 'reload schema';
