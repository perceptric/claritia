-- Move from another tool (docs/audienceful-gaps-plan.md G7): Mailchimp, Kit and beehiiv, on the Apps page.
--   move_start (owner): the picked lists and publications. Each list gets one Claritia list and each beehiiv
--     publication one newsletter; a second move from the same tool reuses them, so nothing is made twice. Then the
--     first move_page job.
--   move_apply (service, one page from the move_page job, src/lib/sources/moves.ts): unsubscribed, cleaned and
--     complained people are suppressed first, then everyone is saved with contacts_upsert, where a suppressed address
--     never gets consent. Only subscribed people who aren't suppressed join the list or the newsletter, with their
--     sign-up date. Tags go on the person (fields.tags). Past beehiiv posts land in the newsletter's archive, once
--     each (import_key). The cursor moves on only here, in the same transaction, so a page that fails is read again
--     and saving it twice changes nothing. Joining the list starts no workflow (claritia.quiet_join).
--   move_fail (service): the last try failed; move_resume (owner) carries on from the saved cursor.
--   moves_overview (member): the latest move from each tool, for the card.

insert into public.source_kinds (kind, class) values ('beehiiv', 'import') on conflict do nothing;

-- Past issues from another tool: sent there, at imported_at.
alter table public.emails add column if not exists imported_at timestamptz;
alter table public.emails add column if not exists import_key text check (import_key is null or length(import_key) <= 120);
create unique index if not exists emails_import_key on public.emails (workspace_id, import_key) where import_key is not null;

create or replace function public.issue_sent_at(p_email uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce((select min(sent_at) from email_messages where email_id = p_email and sent_at is not null),
                  (select imported_at from emails where id = p_email));
$$;

create table if not exists public.moves (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  source_id uuid not null references public.sources(id) on delete cascade,
  tool text not null check (tool in ('mailchimp', 'kit', 'beehiiv')),
  picks jsonb not null check (jsonb_typeof(picks) = 'array' and jsonb_array_length(picks) between 1 and 50),
  status text not null default 'running' check (status in ('running', 'done', 'failed')),
  error text check (length(error) <= 500),
  counts jsonb not null default '{}',
  step int not null default 0,
  import_id uuid references public.imports(id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists moves_ws on public.moves (workspace_id, created_at desc);
create unique index if not exists moves_running on public.moves (source_id) where status = 'running';
alter table public.moves enable row level security;
drop policy if exists "members read" on public.moves;
create policy "members read" on public.moves for select using (is_member(workspace_id));

create or replace function public.move_start(p_ws uuid, p_source uuid, p_picks jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s sources;
  label text;
  p jsonb;
  out jsonb := '[]';
  pid text;
  nm text;
  kind text;
  lid uuid;
  tid uuid;
  cand text;
  n int;
  imp uuid;
  mid uuid;
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can move people in'; end if;
  select * into s from sources where id = p_source and workspace_id = p_ws and status <> 'disconnected';
  if s.id is null or s.kind not in ('mailchimp', 'kit', 'beehiiv') then raise exception 'Connect the tool first'; end if;
  if exists (select 1 from moves where source_id = p_source and status = 'running') then raise exception 'A move from this tool is running'; end if;
  if jsonb_typeof(p_picks) <> 'array' or jsonb_array_length(p_picks) = 0 then raise exception 'Pick what to move'; end if;
  if jsonb_array_length(p_picks) > 50 then raise exception 'Pick up to 50 at a time'; end if;
  label := case s.kind when 'mailchimp' then 'Mailchimp' when 'kit' then 'Kit' else 'beehiiv' end;

  for p in select x from jsonb_array_elements(p_picks) x loop
    pid := left(coalesce(p->>'id', ''), 100);
    nm := left(btrim(coalesce(p->>'name', '')), 60);
    kind := case when s.kind = 'beehiiv' then 'newsletter' else 'list' end;
    if pid = '' or nm = '' then raise exception 'Pick what to move'; end if;
    lid := null;
    tid := null;
    if kind = 'list' then
      -- The list an earlier move from this tool made for it, then a list of the same name that isn't a newsletter's.
      select l.id into lid from moves m cross join lateral jsonb_array_elements(m.picks) q join lists l on l.id = (q->>'list_id')::uuid
      where m.source_id = p_source and q->>'id' = pid order by m.created_at desc limit 1;
      if lid is null then
        cand := nm;
        n := 1;
        loop
          select l.id into lid from lists l where l.workspace_id = p_ws and lower(l.name) = lower(cand)
            and not exists (select 1 from publications x where x.list_id = l.id);
          exit when lid is not null or not exists (select 1 from lists where workspace_id = p_ws and lower(name) = lower(cand));
          n := n + 1;
          cand := left(nm, 60) || ' (' || label || case when n > 2 then ' ' || (n - 1) else '' end || ')';
        end loop;
        if lid is null then
          insert into lists (workspace_id, name, created_by) values (p_ws, cand, auth.uid()) returning id into lid;
        end if;
      end if;
    else
      select t.topic_id into tid from moves m cross join lateral jsonb_array_elements(m.picks) q join publications t on t.topic_id = (q->>'topic_id')::uuid
      where m.source_id = p_source and q->>'id' = pid order by m.created_at desc limit 1;
      if tid is null then
        select x.topic_id into tid from publications x join topics t on t.id = x.topic_id where x.workspace_id = p_ws and lower(t.name) = lower(nm);
      end if;
      if tid is null then
        cand := nm;
        n := 1;
        while exists (select 1 from topics where workspace_id = p_ws and lower(name) = lower(cand)) loop
          n := n + 1;
          cand := left(nm, 60) || ' (' || label || case when n > 2 then ' ' || (n - 1) else '' end || ')';
        end loop;
        tid := publication_save(p_ws, null, jsonb_build_object('name', cand));
      end if;
      select list_id into lid from publications where topic_id = tid;
    end if;
    out := out || jsonb_build_array(jsonb_build_object(
      'id', pid, 'name', nm, 'kind', kind, 'size', greatest(coalesce((p->>'size')::int, 0), 0),
      'list_id', lid, 'topic_id', tid, 'done', 0, 'cursor', null, 'finished', false));
  end loop;

  insert into imports (workspace_id, kind, status, source_id, created_by, file_name)
  values (p_ws, 'migration', 'running', p_source, auth.uid(), label) returning id into imp;
  insert into moves (workspace_id, source_id, tool, picks, import_id, created_by)
  values (p_ws, p_source, s.kind, out, imp, auth.uid()) returning id into mid;
  perform enqueue_job(p_ws, 'move_page', mid::text || ':0', jsonb_build_object('move_id', mid), 0, 5);
  return mid;
end;
$$;
revoke execute on function public.move_start(uuid, uuid, jsonb) from public, anon;
grant execute on function public.move_start(uuid, uuid, jsonb) to authenticated, service_role;

create or replace function public.move_load(p_move uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', m.id, 'workspace_id', m.workspace_id, 'source_id', m.source_id, 'tool', m.tool, 'status', m.status,
    'pick', (select q from jsonb_array_elements(m.picks) q where not coalesce((q->>'finished')::boolean, false) limit 1))
  from moves m where m.id = p_move;
$$;
revoke execute on function public.move_load(uuid) from public, anon, authenticated;
grant execute on function public.move_load(uuid) to service_role;

create or replace function public.move_apply(p_move uuid, p_rows jsonb, p_issues jsonb, p_cursor text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m moves;
  i int;
  pk jsonb;
  ws uuid;
  pub publications;
  people int;
  supp int := 0;
  issues int := 0;
  joined int := 0;
  pos int;
  more boolean;
begin
  select * into m from moves where id = p_move for update;
  if m.id is null or m.status <> 'running' then return jsonb_build_object('more', false); end if;
  ws := m.workspace_id;
  select ord - 1 into i from jsonb_array_elements(m.picks) with ordinality q(v, ord) where not coalesce((v->>'finished')::boolean, false) order by ord limit 1;
  if i is null then return jsonb_build_object('more', false); end if;
  pk := m.picks->i;
  -- An empty page can arrive as an empty array or as {} (how a driver sends []).
  if p_rows is null or p_rows = '{}'::jsonb then p_rows := '[]'; end if;
  if p_issues is null or p_issues = '{}'::jsonb then p_issues := '[]'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'Send up to 2,000 people at a time'; end if;
  if jsonb_typeof(coalesce(p_issues, '[]')) <> 'array' or jsonb_array_length(coalesce(p_issues, '[]')) > 100 then raise exception 'Send up to 100 issues at a time'; end if;
  perform set_config('claritia.quiet_join', 'on', true);

  create temp table if not exists _move (email text, first_name text, last_name text, status text, joined timestamptz, tags text[], fields jsonb, tags_only boolean, contact_id uuid) on commit drop;
  truncate _move;
  insert into _move (email, first_name, last_name, status, joined, tags, fields, tags_only)
  select distinct on (lower(btrim(r->>'email')))
         lower(btrim(r->>'email')), left(nullif(btrim(r->>'first_name'), ''), 100), left(nullif(btrim(r->>'last_name'), ''), 100),
         case when r->>'status' in ('subscribed', 'unsubscribed', 'cleaned', 'complained') then r->>'status' else 'none' end,
         case when r->>'joined_at' ~ '^\d{4}-\d{2}-\d{2}T' then least((r->>'joined_at')::timestamptz, now()) end,
         array(select distinct left(btrim(t), 60) from jsonb_array_elements_text(case when jsonb_typeof(r->'tags') = 'array' then r->'tags' else '[]' end) t where btrim(t) <> '' limit 50),
         case when jsonb_typeof(r->'fields') = 'object' then (select coalesce(jsonb_object_agg(k, left(v, 500)), '{}') from jsonb_each_text(r->'fields') f(k, v) where k ~ '^[a-z0-9_]{1,40}$' and k <> 'tags') else '{}' end,
         coalesce((r->>'tags_only')::boolean, false)
  from jsonb_array_elements(p_rows) r
  where lower(btrim(coalesce(r->>'email', ''))) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(r->>'email') <= 254
  -- One row a person: a leaving status wins over subscribed, so a duplicate can't undo it.
  order by lower(btrim(r->>'email')), coalesce((r->>'tags_only')::boolean, false), case r->>'status' when 'complained' then 0 when 'unsubscribed' then 1 when 'cleaned' then 2 when 'none' then 3 else 4 end;

  -- People who left, first: suppressed before anyone is saved.
  supp := suppress(ws, m.tool, coalesce((select jsonb_agg(jsonb_build_object('email_clean', email, 'reason', status)) from _move
                                         where not tags_only and status in ('unsubscribed', 'cleaned', 'complained')), '[]'), m.import_id);

  if exists (select 1 from _move where not tags_only) then
    perform contacts_upsert(ws, m.tool, (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'email', email, 'email_clean', email, 'first_name', first_name, 'last_name', last_name, 'fields', fields,
      'basis', case when status = 'subscribed' then 'opt_in' end))) from _move where not tags_only), m.import_id);
  end if;
  update _move v set contact_id = c.id from contacts c where c.workspace_id = ws and c.email_clean = v.email and c.deleted_at is null;
  select count(*) into people from _move where not tags_only and contact_id is not null;

  -- Their sign-up date, when this move made them.
  update contacts c set created_at = v.joined from _move v
  where c.id = v.contact_id and v.joined is not null and c.import_id = m.import_id and v.joined < c.created_at;
  update consents k set at = v.joined from _move v
  where k.contact_id = v.contact_id and k.import_id = m.import_id and v.joined is not null and v.joined < k.at;

  update contacts c set fields = jsonb_set(coalesce(c.fields, '{}'), '{tags}', to_jsonb(array(
           select distinct t from unnest(coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(c.fields->'tags') = 'array' then c.fields->'tags' else '[]' end)), '{}') || v.tags) t order by t limit 100)))
  from _move v where c.id = v.contact_id and cardinality(v.tags) > 0;

  -- Joining: subscribed and not suppressed (here or before this move).
  if pk->>'kind' = 'newsletter' then
    select * into pub from publications where topic_id = (pk->>'topic_id')::uuid and workspace_id = ws;
    if pub.topic_id is not null then
      select count(*) filter (where newsletter_join(pub.topic_id, v.contact_id, m.tool)) into joined from _move v
      where not v.tags_only and v.status = 'subscribed' and v.contact_id is not null
        and not exists (select 1 from suppressions x where x.workspace_id = ws and x.email_clean = v.email);
      update subscriptions u set at = v.joined from _move v
      where u.contact_id = v.contact_id and u.topic_id = pub.topic_id and v.joined is not null and v.joined < u.at;
      select coalesce(max(group_position) + 1, 0) into pos from emails where group_id = pub.group_id;
      with ins as (
        insert into emails (workspace_id, name, kind, subject, preheader, html, text, status, group_id, group_position, topic_id, imported_at, import_key)
        select ws, left(btrim(x->>'subject'), 200), 'broadcast', left(btrim(x->>'subject'), 300), left(coalesce(x->>'preheader', ''), 300), x->>'html', '', 'sent',
               pub.group_id, pos + (o - 1)::int, pub.topic_id, least((x->>'at')::timestamptz, now()), m.tool || ':' || left(x->>'id', 100)
        from jsonb_array_elements(coalesce(p_issues, '[]')) with ordinality q(x, o)
        where btrim(coalesce(x->>'subject', '')) <> '' and coalesce(x->>'html', '') <> '' and length(x->>'html') <= 500000
          and x->>'at' ~ '^\d{4}-\d{2}-\d{2}T' and coalesce(x->>'id', '') <> ''
        on conflict (workspace_id, import_key) where import_key is not null do nothing
        returning 1)
      select count(*) into issues from ins;
    end if;
  else
    with ins as (
      insert into list_members (list_id, contact_id, workspace_id, added_at)
      select (pk->>'list_id')::uuid, v.contact_id, ws, coalesce(v.joined, now()) from _move v
      where not v.tags_only and v.status = 'subscribed' and v.contact_id is not null
        and exists (select 1 from lists l where l.id = (pk->>'list_id')::uuid and l.workspace_id = ws)
        and not exists (select 1 from suppressions x where x.workspace_id = ws and x.email_clean = v.email)
      on conflict (list_id, contact_id) do nothing
      returning 1)
    select count(*) into joined from ins;
  end if;

  pk := pk || jsonb_build_object('done', coalesce((pk->>'done')::int, 0) + people, 'cursor', p_cursor, 'finished', p_cursor is null);
  m.picks := jsonb_set(m.picks, array[i::text], pk);
  more := exists (select 1 from jsonb_array_elements(m.picks) q where not coalesce((q->>'finished')::boolean, false));
  update moves set
    picks = m.picks,
    step = step + 1,
    counts = jsonb_build_object(
      'people', coalesce((counts->>'people')::int, 0) + people,
      'joined', coalesce((counts->>'joined')::int, 0) + joined,
      'suppressed', coalesce((counts->>'suppressed')::int, 0) + supp,
      'issues', coalesce((counts->>'issues')::int, 0) + issues),
    status = case when more then 'running' else 'done' end,
    finished_at = case when more then null else now() end
  where id = p_move;
  if more then
    perform enqueue_job(ws, 'move_page', p_move::text || ':' || (m.step + 1), jsonb_build_object('move_id', p_move), 0, 5);
  else
    update imports set status = 'done', finished_at = now() where id = m.import_id and status = 'running';
  end if;
  return jsonb_build_object('more', more, 'people', people, 'joined', joined, 'suppressed', supp, 'issues', issues);
end;
$$;
revoke execute on function public.move_apply(uuid, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.move_apply(uuid, jsonb, jsonb, text) to service_role;

create or replace function public.move_fail(p_move uuid, p_error text) returns void
language sql security definer set search_path = public as $$
  update moves set status = 'failed', error = left(coalesce(nullif(btrim(p_error), ''), 'The move stopped.'), 500), finished_at = now()
  where id = p_move and status = 'running';
$$;
revoke execute on function public.move_fail(uuid, text) from public, anon, authenticated;
grant execute on function public.move_fail(uuid, text) to service_role;

create or replace function public.move_resume(p_move uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m moves;
begin
  select * into m from moves where id = p_move;
  if m.id is null or not is_owner(m.workspace_id) then raise exception 'Move not found'; end if;
  if m.status <> 'failed' then return; end if;
  if exists (select 1 from moves where source_id = m.source_id and status = 'running') then raise exception 'A move from this tool is running'; end if;
  update moves set status = 'running', error = null, finished_at = null where id = p_move;
  update imports set status = 'running', finished_at = null where id = m.import_id;
  perform enqueue_job(m.workspace_id, 'move_page', p_move::text || ':' || m.step, jsonb_build_object('move_id', p_move), 0, 5);
end;
$$;
revoke execute on function public.move_resume(uuid) from public, anon;
grant execute on function public.move_resume(uuid) to authenticated, service_role;

create or replace function public.moves_overview(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_member(p_ws) then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'tool', m.tool, 'source_id', m.source_id, 'status', m.status, 'error', m.error,
      'counts', m.counts, 'created_at', m.created_at, 'finished_at', m.finished_at,
      'picks', (select jsonb_agg(jsonb_build_object('id', q->>'id', 'name', q->>'name', 'kind', q->>'kind', 'size', (q->>'size')::int,
                 'done', (q->>'done')::int, 'finished', (q->>'finished')::boolean, 'list_id', q->>'list_id', 'topic_id', q->>'topic_id')) from jsonb_array_elements(m.picks) q))
      order by m.tool)
    from (select distinct on (tool) * from moves where workspace_id = p_ws order by tool, created_at desc) m), '[]'::jsonb) end;
$$;
revoke execute on function public.moves_overview(uuid) from public, anon;
grant execute on function public.moves_overview(uuid) to authenticated, service_role;
