-- Emails › Workflows (docs/email-workflows-plan.md): one list of workflows, where a one-time send is a workflow of one
-- email, and each meeting type has its own meeting workflows.
--
-- 1. Each meeting type gets its own copy of the meeting workflows (Booking confirmed, Reminders, Meeting moved,
--    Meeting canceled, After the meeting, No-show follow-up), marked with meeting_type_id. Its copies start only for
--    that type's meetings (the trigger names the type). The meeting worker reads the meeting's own type's copies
--    first, then the workspace's (src/lib/workflows/meetingFlows.ts, flowsFor). Pick a time stays one per workspace.
--    Copies don't count toward the 100 workflows a workspace may have.
-- 2. A one-time send (an email of kind broadcast) can sit in a workflow folder (emails.folder_id).
-- 3. Rename and Duplicate, for workflows and one-time sends.

alter table public.workflows add column if not exists meeting_type_id uuid references public.meeting_types (id) on delete cascade;
create index if not exists workflows_meeting_type on public.workflows (meeting_type_id) where meeting_type_id is not null;
drop index if exists public.workflows_meeting_kind;
create unique index if not exists workflows_meeting_kind_ws on public.workflows (workspace_id, meeting_kind) where meeting_kind is not null and meeting_type_id is null;
create unique index if not exists workflows_meeting_kind_type on public.workflows (meeting_type_id, meeting_kind) where meeting_kind is not null and meeting_type_id is not null;

alter table public.emails add column if not exists folder_id uuid references public.workflow_folders (id) on delete set null;

-- The kinds each meeting type has its own copy of, in order.
create or replace function public.meeting_type_kinds() returns text[]
language sql immutable as $$ select array['confirmed', 'reminders', 'moved', 'canceled', 'after', 'no_show'] $$;

/*
 * Copies the meeting workflows for one meeting type, for each kind it doesn't have yet. Each copy starts from the
 * workspace's own workflow of that kind when there is one (its live body and its status), else from another meeting
 * type's copy (the oldest type), else from p_items ([{ kind, name, body }], the starting set). The copy's trigger
 * names the type, so it starts only for that type's meetings. Answers how many were made. Internal: no member check.
 */
create or replace function public.meeting_type_flows_copy(p_ws uuid, p_type uuid, p_items jsonb, p_folder uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  k text;
  src workflows%rowtype;
  body jsonb;
  nm text;
  st text;
  wid uuid;
  made int := 0;
begin
  if not exists (select 1 from meeting_types where id = p_type and workspace_id = p_ws) then return 0; end if;
  foreach k in array meeting_type_kinds() loop
    if exists (select 1 from workflows where meeting_type_id = p_type and meeting_kind = k) then continue; end if;
    select * into src from workflows where workspace_id = p_ws and meeting_kind = k and meeting_type_id is null;
    if src.id is null then
      select w.* into src from workflows w join meeting_types t on t.id = w.meeting_type_id
      where w.workspace_id = p_ws and w.meeting_kind = k and w.meeting_type_id <> p_type
      order by t.created_at, t.id limit 1;
    end if;
    if src.id is not null then
      body := coalesce((select v.body from workflow_versions v where v.workflow_id = src.id and v.version = src.live_version), src.draft);
      nm := src.name;
      st := case when src.status = 'paused' and k not in ('confirmed', 'moved', 'canceled') then 'paused' else 'live' end;
    else
      select it->'body', it->>'name' into body, nm from jsonb_array_elements(coalesce(p_items, '[]')) it where it->>'kind' = k limit 1;
      st := 'live';
    end if;
    if body is null or jsonb_typeof(body) <> 'object' or coalesce(btrim(nm), '') = '' then continue; end if;
    if body->'trigger'->>'kind' = 'meeting' then body := jsonb_set(body, '{trigger,types}', jsonb_build_array(p_type::text)); end if;
    insert into workflows (workspace_id, name, draft, folder_id, status, live_version, trigger_kind, live_at, meeting_kind, meeting_type_id, created_by)
    values (p_ws, left(btrim(nm), 120), body, p_folder, st, 1, body->'trigger'->>'kind', now(), k, p_type, auth.uid())
    returning id into wid;
    insert into workflow_versions (workflow_id, workspace_id, version, body, note, published_by) values (wid, p_ws, 1, body, 'Starting version', auth.uid());
    made := made + 1;
  end loop;
  return made;
end;
$$;

-- The workspace's "Meetings" folder, made at the top when it has none.
create or replace function public.meeting_folder(p_ws uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  fid uuid;
begin
  select id into fid from workflow_folders where workspace_id = p_ws and name = 'Meetings' order by position limit 1;
  if fid is null then
    update workflow_folders set position = position + 1 where workspace_id = p_ws;
    insert into workflow_folders (workspace_id, name, position) values (p_ws, 'Meetings', 0) returning id into fid;
  end if;
  return fid;
end;
$$;

/*
 * Gives every meeting type of a workspace its own meeting workflows, then removes the workspace's own copies of those
 * kinds (each type now has its own, made from them). A workspace with no meeting types keeps its own. Internal.
 */
create or replace function public.meeting_types_flows_fill(p_ws uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  mt record;
  made int := 0;
  fid uuid;
begin
  if not exists (select 1 from meeting_types where workspace_id = p_ws) then return 0; end if;
  if not exists (select 1 from workflows where workspace_id = p_ws and meeting_kind is not null) and p_items is null then return 0; end if;
  for mt in select id from meeting_types where workspace_id = p_ws order by created_at, id loop
    if (select count(*) from workflows where meeting_type_id = mt.id and meeting_kind = any(meeting_type_kinds())) >= cardinality(meeting_type_kinds()) then continue; end if;
    if fid is null then fid := meeting_folder(p_ws); end if;
    made := made + meeting_type_flows_copy(p_ws, mt.id, p_items, fid);
  end loop;
  -- Only once every type has every kind: then nothing is lost.
  if not exists (
    select 1 from meeting_types y, unnest(meeting_type_kinds()) k
    where y.workspace_id = p_ws and not exists (select 1 from workflows w where w.meeting_type_id = y.id and w.meeting_kind = k)
  ) then
    delete from workflows where workspace_id = p_ws and meeting_type_id is null and meeting_kind = any(meeting_type_kinds());
  end if;
  return made;
end;
$$;

/*
 * The workspace's meeting workflows (165), now with one set per meeting type. A workspace with no meeting types gets
 * the workspace's own set, as before; with meeting types, each type gets its own (made from the workspace's set when
 * there is one) and Pick a time stays one per workspace. The first time any are made, the older starting workflows
 * they replace (p_retire, by name) go where they were never published. Existing ones are never changed.
 * Answers every meeting workflow: [{ id, kind, name, status, type }].
 */
create or replace function public.meeting_flows_ensure(p_ws uuid, p_items jsonb, p_retire text[] default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  it jsonb;
  fid uuid;
  wid uuid;
  made int := 0;
  typed boolean;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 10 then raise exception 'Bad meeting workflows'; end if;
  perform pg_advisory_xact_lock(hashtext('workflow_folders:' || p_ws::text));
  typed := exists (select 1 from meeting_types where workspace_id = p_ws);
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it->>'kind', '') not in ('confirmed', 'reminders', 'moved', 'canceled', 'after', 'no_show', 'pick_time') then raise exception 'Bad meeting workflow'; end if;
    if jsonb_typeof(it->'body') <> 'object' or coalesce(btrim(it->>'name'), '') = '' then raise exception 'Bad meeting workflow'; end if;
    -- With meeting types, only Pick a time is the workspace's own; the rest are each type's (below).
    if typed and it->>'kind' <> 'pick_time' then continue; end if;
    if exists (select 1 from workflows where workspace_id = p_ws and meeting_kind = it->>'kind' and meeting_type_id is null) then continue; end if;
    if (select count(*) from workflows where workspace_id = p_ws and meeting_type_id is null) >= 100 then exit; end if;
    if fid is null then fid := meeting_folder(p_ws); end if;
    insert into workflows (workspace_id, name, draft, folder_id, status, live_version, trigger_kind, live_at, meeting_kind, created_by)
    values (p_ws, left(btrim(it->>'name'), 120), it->'body', fid, 'live', 1, it->'body'->'trigger'->>'kind', now(), it->>'kind', auth.uid())
    returning id into wid;
    insert into workflow_versions (workflow_id, workspace_id, version, body, note, published_by) values (wid, p_ws, 1, it->'body', 'Starting version', auth.uid());
    made := made + 1;
  end loop;
  if typed then made := made + meeting_types_flows_fill(p_ws, p_items); end if;
  if made > 0 and coalesce(array_length(p_retire, 1), 0) > 0 then
    delete from workflows where workspace_id = p_ws and meeting_kind is null and live_version is null and name = any(p_retire);
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'kind', w.meeting_kind, 'name', w.name, 'status', w.status, 'type', w.meeting_type_id)
      order by w.meeting_type_id nulls first, array_position(array['confirmed', 'reminders', 'moved', 'canceled', 'after', 'no_show', 'pick_time'], w.meeting_kind))
    from workflows w where w.workspace_id = p_ws and w.meeting_kind is not null), '[]');
end;
$$;

/*
 * One meeting type's own meeting workflows, made now when it has none (right after it's made): copied from the
 * workspace's set or another type's, else from p_items. Answers them: [{ id, kind, name, status }].
 */
create or replace function public.meeting_type_flows(p_ws uuid, p_type uuid, p_items jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if not exists (select 1 from meeting_types where id = p_type and workspace_id = p_ws) then raise exception 'Meeting type not found'; end if;
  if p_items is not null and (jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 10) then raise exception 'Bad meeting workflows'; end if;
  perform pg_advisory_xact_lock(hashtext('workflow_folders:' || p_ws::text));
  if exists (select 1 from workflows where workspace_id = p_ws and meeting_kind is not null) or p_items is not null then
    perform meeting_type_flows_copy(p_ws, p_type, p_items, meeting_folder(p_ws));
    perform meeting_types_flows_fill(p_ws, p_items);
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'kind', w.meeting_kind, 'name', w.name, 'status', w.status)
      order by array_position(meeting_type_kinds(), w.meeting_kind))
    from workflows w where w.meeting_type_id = p_type), '[]');
end;
$$;

-- For the meeting worker (165): each meeting workflow now says its meeting type ("type", null for the workspace's).
create or replace function public.meeting_system_emails(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not exists (select 1 from emails where workspace_id = p_ws and kind = 'system')
              and not exists (select 1 from workflows where workspace_id = p_ws and meeting_kind is not null) then null else jsonb_build_object(
    'emails', coalesce((select jsonb_agg(jsonb_build_object('key', e.system_key, 'subject', e.subject, 'preheader', e.preheader, 'doc', e.doc, 'off', e.paused_at is not null))
               from emails e where e.workspace_id = p_ws and e.kind = 'system'), '[]'::jsonb),
    'kits', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'tokens', k.tokens, 'logo_url', k.logo_url, 'design_live', k.design_live) order by k.created_at)
               from brand_kits k where k.workspace_id = p_ws), '[]'::jsonb),
    'flows', coalesce((select jsonb_agg(jsonb_build_object('kind', w.meeting_kind, 'status', w.status, 'body', v.body, 'type', w.meeting_type_id))
               from workflows w left join workflow_versions v on v.workflow_id = w.id and v.version = w.live_version
               where w.workspace_id = p_ws and w.meeting_kind is not null), '[]'::jsonb)) end;
$$;

-- New workflows (069): a meeting type's own meeting workflows don't count toward the 100.
create or replace function public.workflow_save(p_ws uuid, p_id uuid, p_name text, p_draft jsonb, p_revision int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Name the workflow'; end if;
  if p_id is null then
    if (select count(*) from workflows where workspace_id = p_ws and meeting_type_id is null) >= 100 then raise exception 'Up to 100 workflows'; end if;
    insert into workflows (workspace_id, name, draft, created_by) values (p_ws, left(trim(p_name), 120), coalesce(p_draft, '{}'), auth.uid()) returning * into w;
    return jsonb_build_object('id', w.id, 'revision', w.draft_revision);
  end if;
  select * into w from workflows where id = p_id and workspace_id = p_ws for update;
  if w.id is null then raise exception 'Workflow not found'; end if;
  if p_revision is not null and p_revision <> w.draft_revision then raise exception 'Someone else changed this workflow. Reload to see their changes.'; end if;
  update workflows set name = left(trim(p_name), 120), draft = coalesce(p_draft, draft), draft_revision = draft_revision + 1, updated_at = now() where id = p_id returning * into w;
  return jsonb_build_object('id', w.id, 'revision', w.draft_revision);
end;
$$;

-- Rename a workflow from the list.
create or replace function public.workflow_rename(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
begin
  select * into w from workflows where id = p_id;
  if w.id is null or not is_member(w.workspace_id) then raise exception 'Workflow not found'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'Name the workflow'; end if;
  update workflows set name = left(btrim(p_name), 120), updated_at = now() where id = p_id;
end;
$$;

/*
 * A copy of a workflow as a new draft, in the same folder, named "<name> copy". A meeting workflow can't be copied:
 * its emails are sent for its meeting type only. Answers the new id.
 */
create or replace function public.workflow_duplicate(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  w workflows%rowtype;
  nid uuid;
begin
  select * into w from workflows where id = p_id;
  if w.id is null or not is_member(w.workspace_id) then raise exception 'Workflow not found'; end if;
  if w.meeting_kind is not null then raise exception 'A meeting workflow can''t be copied'; end if;
  if (select count(*) from workflows where workspace_id = w.workspace_id and meeting_type_id is null) >= 100 then raise exception 'Up to 100 workflows'; end if;
  insert into workflows (workspace_id, name, draft, folder_id, created_by)
  values (w.workspace_id, left(w.name || ' copy', 120), w.draft, w.folder_id, auth.uid())
  returning id into nid;
  insert into audit_log (workspace_id, actor, action, target, data) values (w.workspace_id, auth.uid(), 'workflow.duplicate', nid::text, jsonb_build_object('from', p_id));
  return nid;
end;
$$;

-- A one-time send in a workflow folder (or none).
create or replace function public.email_set_folder(p_ws uuid, p_id uuid, p_folder uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_folder is not null and not exists (select 1 from workflow_folders where id = p_folder and workspace_id = p_ws) then raise exception 'Folder not found'; end if;
  update emails set folder_id = p_folder where id = p_id and workspace_id = p_ws and kind = 'broadcast';
  return found;
end;
$$;

-- Rename a one-time send, at any status.
create or replace function public.email_rename(p_ws uuid, p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'Name the email'; end if;
  update emails set name = left(btrim(p_name), 200), updated_at = now(), updated_by = auth.uid() where id = p_id and workspace_id = p_ws and kind = 'broadcast';
  if not found then raise exception 'Email not found'; end if;
end;
$$;

/*
 * A copy of a one-time send as a new draft: its name with " copy", subject, preview text, design, sender, reply-to,
 * who it goes to, its group and folder. Its results stay with the original. Answers the new id.
 */
create or replace function public.email_duplicate(p_ws uuid, p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e emails%rowtype;
  nid uuid;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into e from emails where id = p_id and workspace_id = p_ws and kind = 'broadcast';
  if e.id is null then raise exception 'Email not found'; end if;
  if (select count(*) from emails where workspace_id = p_ws and kind = 'broadcast' and status = 'draft') >= 500 then raise exception 'Up to 500 drafts'; end if;
  insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, from_name, from_email, reply_to, audience, group_id, folder_id, marketing, setup, created_by, updated_by)
  values (p_ws, left(e.name || ' copy', 200), 'broadcast', e.subject, e.preheader, '', '', e.doc, 'draft', e.from_name, e.from_email, e.reply_to, e.audience, e.group_id, e.folder_id, e.marketing, e.setup, auth.uid(), auth.uid())
  returning id into nid;
  insert into audit_log (workspace_id, actor, action, target, data) values (p_ws, auth.uid(), 'email.duplicate', nid::text, jsonb_build_object('from', p_id));
  return nid;
end;
$$;

-- Every workspace with meeting types and meeting workflows: each type gets its own set now, made from the
-- workspace's, so every type sends exactly what it sent before.
do $$
declare
  r record;
begin
  for r in select distinct w.workspace_id from workflows w where w.meeting_kind is not null and w.meeting_type_id is null
           and exists (select 1 from meeting_types t where t.workspace_id = w.workspace_id) loop
    perform meeting_types_flows_fill(r.workspace_id, null);
  end loop;
end;
$$;

revoke execute on function public.meeting_type_flows_copy(uuid, uuid, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.meeting_types_flows_fill(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.meeting_folder(uuid) from public, anon, authenticated;
revoke execute on function public.meeting_type_flows(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.workflow_rename(uuid, text) from public, anon;
revoke execute on function public.workflow_duplicate(uuid) from public, anon;
revoke execute on function public.email_set_folder(uuid, uuid, uuid) from public, anon;
revoke execute on function public.email_rename(uuid, uuid, text) from public, anon;
revoke execute on function public.email_duplicate(uuid, uuid) from public, anon;
grant execute on function public.meeting_type_flows(uuid, uuid, jsonb) to authenticated;
grant execute on function public.workflow_rename(uuid, text) to authenticated;
grant execute on function public.workflow_duplicate(uuid) to authenticated;
grant execute on function public.email_set_folder(uuid, uuid, uuid) to authenticated;
grant execute on function public.email_rename(uuid, uuid, text) to authenticated;
grant execute on function public.email_duplicate(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
