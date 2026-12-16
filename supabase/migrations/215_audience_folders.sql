-- 215: Audiences as one table (docs/audiences-table-plan.md): folders for lists and segments, and the table in one call.
--   audience_folders     a workspace's folders of lists and segments, in order. Deleting one leaves what was in it
--                        outside any folder.
--   lists.folder_id,     the folder a list or a segment sits in (none: it sits at the top, under Everyone).
--   segments.folder_id
--   audiences_overview   Everyone's count, the folders, and every list and saved segment with its folder, people, the
--                        ad platforms a list goes to and when it last changed (a list: its newest member, or when it
--                        was made; a segment: when its rule was saved).
--   audience_folder_save, audience_folder_delete, audience_folder_move and audience_set_folder make, rename, delete and
--   order folders and move a list or segment into one. Members only; anyone else gets "Workspace not found".
--   reader_export_rows, reader_export_start (202) take a list too, for Export CSV on a list's page.

create table if not exists public.audience_folders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists audience_folders_ws on public.audience_folders (workspace_id, position);
create unique index if not exists audience_folders_name on public.audience_folders (workspace_id, lower(btrim(name)));
alter table public.audience_folders enable row level security;
drop policy if exists "members read" on public.audience_folders;
create policy "members read" on public.audience_folders for select using (is_member(workspace_id));
revoke all on public.audience_folders from anon;
revoke insert, update, delete on public.audience_folders from authenticated;
grant select on public.audience_folders to authenticated;

alter table public.lists add column if not exists folder_id uuid references public.audience_folders (id) on delete set null;
alter table public.segments add column if not exists folder_id uuid references public.audience_folders (id) on delete set null;

-- Make a folder (no id) or rename one.
create or replace function public.audience_folder_save(p_ws uuid, p_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nm text := left(btrim(coalesce(p_name, '')), 60);
  fid uuid;
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if nm = '' then raise exception 'Name the folder'; end if;
  if exists (select 1 from audience_folders where workspace_id = p_ws and lower(btrim(name)) = lower(nm) and id is distinct from p_id) then
    raise exception 'There''s a folder named % already', nm;
  end if;
  if p_id is null then
    if (select count(*) from audience_folders where workspace_id = p_ws) >= 100 then raise exception 'Up to 100 folders'; end if;
    insert into audience_folders (workspace_id, name, position)
    values (p_ws, nm, coalesce((select max(position) + 1 from audience_folders where workspace_id = p_ws), 0))
    returning id into fid;
    return fid;
  end if;
  update audience_folders set name = nm where id = p_id and workspace_id = p_ws returning id into fid;
  if fid is null then raise exception 'Folder not found'; end if;
  return fid;
end;
$$;

-- Delete a folder; its lists and segments stay, outside any folder.
create or replace function public.audience_folder_delete(p_ws uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  delete from audience_folders where id = p_id and workspace_id = p_ws;
  return found;
end;
$$;

-- Move a folder up or down one place.
create or replace function public.audience_folder_move(p_ws uuid, p_id uuid, p_by int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  ids uuid[];
  i int;
  j int;
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select array_agg(id order by position, created_at) into ids from audience_folders where workspace_id = p_ws;
  i := array_position(ids, p_id);
  if i is null then raise exception 'Folder not found'; end if;
  j := i + sign(p_by)::int;
  if j < 1 or j > cardinality(ids) then return false; end if;
  ids[i] := ids[j];
  ids[j] := p_id;
  update audience_folders f set position = x.ord - 1 from unnest(ids) with ordinality x(id, ord) where f.id = x.id;
  return true;
end;
$$;

-- Put a list or a segment in a folder (null: outside any folder).
create or replace function public.audience_set_folder(p_ws uuid, p_kind text, p_id uuid, p_folder uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_folder is not null and not exists (select 1 from audience_folders where id = p_folder and workspace_id = p_ws) then raise exception 'Folder not found'; end if;
  if p_kind = 'list' then
    update lists set folder_id = p_folder where id = p_id and workspace_id = p_ws;
  elsif p_kind = 'segment' then
    update segments set folder_id = p_folder where id = p_id and workspace_id = p_ws and rule is not null;
  else
    raise exception 'Pick a list or a segment';
  end if;
  return found;
end;
$$;

-- The Audiences table in one call.
create or replace function public.audiences_overview(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return jsonb_build_object(
    'everyone', audience_count(p_ws),
    'folders', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name) order by f.position, f.created_at)
      from audience_folders f where f.workspace_id = p_ws
    ), '[]'::jsonb),
    'lists', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'name', l.name, 'folder_id', l.folder_id,
        'people', (select count(*) from list_members m join contacts c on c.id = m.contact_id and c.deleted_at is null where m.list_id = l.id),
        'ads', coalesce((select jsonb_agg(distinct a.platform) from ad_audiences a where a.list_id = l.id), '[]'::jsonb),
        'updated_at', greatest(l.created_at, (select max(m.added_at) from list_members m where m.list_id = l.id))
      ) order by lower(l.name))
      from lists l where l.workspace_id = p_ws
    ), '[]'::jsonb),
    'segments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'folder_id', s.folder_id,
        'people', (select count(*) from audience_rule_ids(p_ws, s.rule)),
        'updated_at', coalesce(s.updated_at, s.created_at)
      ) order by lower(s.name))
      from segments s where s.workspace_id = p_ws and s.rule is not null
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.audience_folder_save(uuid, uuid, text) from public, anon;
revoke execute on function public.audience_folder_delete(uuid, uuid) from public, anon;
revoke execute on function public.audience_folder_move(uuid, uuid, int) from public, anon;
revoke execute on function public.audience_set_folder(uuid, text, uuid, uuid) from public, anon;
revoke execute on function public.audiences_overview(uuid) from public, anon;
grant execute on function public.audience_folder_save(uuid, uuid, text) to authenticated;
grant execute on function public.audience_folder_delete(uuid, uuid) to authenticated;
grant execute on function public.audience_folder_move(uuid, uuid, int) to authenticated;
grant execute on function public.audience_set_folder(uuid, text, uuid, uuid) to authenticated;
grant execute on function public.audiences_overview(uuid) to authenticated, service_role;

-- Export CSV on a list's page: the exports (202) take a list as well as a segment. A small export downloads at once
-- (reader_export_rows); a big one is queued (reader_export_start) and the job reads the list's people page by page.
-- Deleting the list takes its export with it, so an export never widens to everyone.
alter table public.reader_exports add column if not exists list_id uuid references public.lists (id) on delete cascade;

drop function if exists public.reader_export_rows(uuid, uuid, uuid, text, int);
drop function if exists public.reader_export_start(uuid, uuid, uuid, text);
drop function if exists public.reader_export_query(uuid, uuid, uuid, text, uuid, int);

create or replace function public.reader_export_query(p_ws uuid, p_topic uuid, p_segment uuid, p_status text, p_after uuid, p_limit int, p_list uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  st text := coalesce(nullif(p_status, ''), 'active');
  seg jsonb := case when p_segment is not null then (select rule from segments where id = p_segment and workspace_id = p_ws) end;
begin
  if p_segment is not null and seg is null then raise exception 'Segment not found'; end if;
  if p_list is not null and not exists (select 1 from lists where id = p_list and workspace_id = p_ws) then raise exception 'List not found'; end if;
  if p_topic is not null and not exists (select 1 from publications where topic_id = p_topic and workspace_id = p_ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'email', x.email, 'name', x.name, 'status', x.status, 'stars', x.stars, 'joined', x.joined,
                     'source', x.source, 'tags', x.tags, 'fields', x.fields) order by x.id)
    from (
      select c.id, c.email, nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '') name,
             case when p_topic is not null then reader_status(s.status, s.cold_at) end status,
             case when s.status = 'subscribed' then reader_stars(s.last_engaged_at, s.at, reader_paid_now(p_topic, c.id)) end stars,
             coalesce(s.at, c.created_at) joined,
             coalesce((select e.source from subscription_events e where e.topic_id = p_topic and e.contact_id = c.id and e.kind = 'joined' order by e.at desc limit 1), c.source) source,
             (select string_agg(t.name, ', ' order by lower(t.name)) from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = c.id) tags,
             c.fields - 'tags' fields
      from contacts c
      left join subscriptions s on s.contact_id = c.id and s.topic_id = p_topic
      where c.workspace_id = p_ws and c.deleted_at is null and (p_after is null or c.id > p_after)
        and (p_topic is null
             or (st = 'pending' and c.id in (select n.contact_id from newsletter_unconfirmed_rows(p_topic) n))
             or (s.contact_id is not null and (st = 'all' or (st = 'active' and s.status = 'subscribed')
                 or (st = 'paid' and s.status = 'subscribed' and reader_paid_now(p_topic, c.id)) or reader_status(s.status, s.cold_at) = st)))
        and (seg is null or c.id in (select audience_rule_ids(p_ws, seg)))
        and (p_list is null or exists (select 1 from list_members lm where lm.list_id = p_list and lm.contact_id = c.id))
      order by c.id
      limit least(greatest(coalesce(p_limit, 1000), 1), 5000)
    ) x
  ), '[]'::jsonb);
end;
$$;

-- Small exports download at once (up to 5,000 rows). Members.
create or replace function public.reader_export_rows(p_ws uuid, p_topic uuid, p_segment uuid, p_status text, p_limit int, p_list uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return jsonb_build_object('rows', reader_export_query(p_ws, p_topic, p_segment, p_status, null, least(coalesce(p_limit, 5000), 5000), p_list),
    'fields', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'label', label) order by position, created_at) from fields where workspace_id = p_ws and object = 'contact'), '[]'::jsonb));
end;
$$;

-- A big export: queued for the reader_export job, which emails the link to whoever asked. Members.
create or replace function public.reader_export_start(p_ws uuid, p_topic uuid, p_segment uuid, p_status text, p_list uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  eid uuid;
begin
  if not is_member(p_ws) or auth.uid() is null then raise exception 'Workspace not found'; end if;
  if coalesce(nullif(p_status, ''), 'active') not in ('active', 'subscribed', 'cold', 'pending', 'unsubscribed', 'bounced', 'complained', 'blocked', 'paid', 'all') then
    raise exception 'Unknown status';
  end if;
  if p_topic is not null and not exists (select 1 from publications where topic_id = p_topic and workspace_id = p_ws) then raise exception 'Newsletter not found'; end if;
  if p_segment is not null and not exists (select 1 from segments where id = p_segment and workspace_id = p_ws and rule is not null) then raise exception 'Segment not found'; end if;
  if p_list is not null and not exists (select 1 from lists where id = p_list and workspace_id = p_ws) then raise exception 'List not found'; end if;
  if (select count(*) from reader_exports where workspace_id = p_ws and state in ('queued', 'running')) >= 3 then
    raise exception 'Three exports are running. Wait for one to finish.';
  end if;
  insert into reader_exports (workspace_id, topic_id, segment_id, list_id, status_filter, created_by)
  values (p_ws, p_topic, p_segment, p_list, coalesce(nullif(p_status, ''), 'active'), auth.uid()) returning id into eid;
  perform enqueue_job(p_ws, 'reader_export', eid::text, jsonb_build_object('export', eid, 'lane', 'bulk'), 0, 5);
  return eid;
end;
$$;

-- What the job reads, now naming the list when it's a list's export. Service.
create or replace function public.reader_export_get(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', x.id, 'workspace_id', x.workspace_id, 'topic_id', x.topic_id, 'segment_id', x.segment_id, 'list_id', x.list_id, 'status_filter', x.status_filter,
    'state', x.state, 'path', x.path, 'rows', x.rows, 'mailed_at', x.mailed_at, 'to', (select lower(u.email) from auth.users u join workspace_members m on m.user_id = u.id and m.workspace_id = x.workspace_id where u.id = x.created_by),
    'workspace', (select name from workspaces where id = x.workspace_id),
    'what', coalesce((select name from topics where id = x.topic_id), (select name from segments where id = x.segment_id), (select name from lists where id = x.list_id), 'Audience'),
    'fields', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'label', label) order by position, created_at) from fields where workspace_id = x.workspace_id and object = 'contact'), '[]'::jsonb))
  from reader_exports x where x.id = p_id;
$$;

create or replace function public.reader_export_page(p_id uuid, p_after uuid, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  x reader_exports;
begin
  select * into x from reader_exports where id = p_id;
  if x.id is null then raise exception 'Export not found'; end if;
  return reader_export_query(x.workspace_id, x.topic_id, x.segment_id, x.status_filter, p_after, p_limit, x.list_id);
end;
$$;

revoke execute on function public.reader_export_query(uuid, uuid, uuid, text, uuid, int, uuid) from public, anon, authenticated;
grant execute on function public.reader_export_query(uuid, uuid, uuid, text, uuid, int, uuid) to service_role;
revoke execute on function public.reader_export_rows(uuid, uuid, uuid, text, int, uuid) from public, anon;
revoke execute on function public.reader_export_start(uuid, uuid, uuid, text, uuid) from public, anon;
grant execute on function public.reader_export_rows(uuid, uuid, uuid, text, int, uuid) to authenticated, service_role;
grant execute on function public.reader_export_start(uuid, uuid, uuid, text, uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
