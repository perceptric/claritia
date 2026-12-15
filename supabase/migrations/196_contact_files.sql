-- Big contact files (docs/conversion-layout-plan.md Part 3): a CSV of up to 250 MB and 1,000,000 rows. The browser
-- uploads it in parts to the private imports bucket (035) under <workspace id>/<import id>/part-NNNN, then:
--   contact_file_start (member): checks the list and the picked fields, refuses a non-owner whose people didn't
--     agree to get email, saves the import and queues the contacts_import job in the bulk lane.
--   contact_file_apply (service, from the job, src/lib/emails/fileImport.ts): one batch of cleaned people. It applies
--     only when rows_done is p_from and moves rows_done to p_to in the same transaction, so a batch read twice after
--     a crash is saved once.
--   contact_file_finish (service): done or failed, with the history row in contact_import_log (157).
-- Members read their workspace's imports for the progress in Audiences.

create table if not exists public.contact_files (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  list_id uuid references public.lists (id) on delete set null,
  list_name text not null default '' check (length(list_name) <= 80),
  file_name text not null default '' check (length(file_name) <= 200),
  size bigint not null check (size between 1 and 262144000),
  parts int not null check (parts between 1 and 64),
  head jsonb not null check (jsonb_typeof(head) = 'array' and jsonb_array_length(head) between 1 and 200),
  fields jsonb not null check (jsonb_typeof(fields) = 'array'),
  consent boolean not null default false,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  rows_done int not null default 0 check (rows_done between 0 and 1000000),
  bytes_done bigint not null default 0 check (bytes_done >= 0),
  counts jsonb not null default '{}',
  error text check (length(error) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists contact_files_ws on public.contact_files (workspace_id, created_at desc);
alter table public.contact_files enable row level security;
drop policy if exists "members read" on public.contact_files;
create policy "members read" on public.contact_files for select using (is_member(workspace_id));
grant select on public.contact_files to authenticated;

create or replace function public.contact_file_start(p_ws uuid, p_id uuid, p_list uuid, p_file_name text, p_size bigint,
  p_parts int, p_head jsonb, p_fields jsonb, p_consent boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l lists;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if not coalesce(p_consent, false) and not is_owner(p_ws) then
    raise exception 'Tick that they agreed to get email, or ask an owner to import this file.';
  end if;
  select * into l from lists where id = p_list and workspace_id = p_ws;
  if l.id is null then raise exception 'List not found'; end if;
  if p_size is null or p_size < 1 then raise exception 'That file is empty.'; end if;
  if p_size > 262144000 then raise exception 'That file is over 250 MB. Split it and import each part.'; end if;
  if jsonb_typeof(p_head) <> 'array' or jsonb_typeof(p_fields) <> 'array'
     or jsonb_array_length(p_head) <> jsonb_array_length(p_fields) or jsonb_array_length(p_head) not between 1 and 200 then
    raise exception 'Pick a field for each column.';
  end if;
  if exists (select 1 from jsonb_array_elements_text(p_fields) f
             where f not in ('email', 'first_name', 'last_name', 'full_name', 'phone', 'title', 'country', 'custom', 'skip')) then
    raise exception 'Pick a field for each column.';
  end if;
  if (select count(*) from jsonb_array_elements_text(p_fields) f where f = 'email') <> 1 then
    raise exception 'Pick which column holds the email.';
  end if;
  if exists (select 1 from contact_files where id = p_id) then raise exception 'That import has started already.'; end if;
  insert into contact_files (id, workspace_id, list_id, list_name, file_name, size, parts, head, fields, consent, created_by)
  values (p_id, p_ws, l.id, left(l.name, 80), left(coalesce(p_file_name, ''), 200), p_size, p_parts, p_head, p_fields,
          coalesce(p_consent, false), auth.uid());
  perform enqueue_job(p_ws, 'contacts_import', p_id::text, jsonb_build_object('import', p_id, 'lane', 'bulk'), 0, 8);
  return p_id;
end;
$$;
revoke execute on function public.contact_file_start(uuid, uuid, uuid, text, bigint, int, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.contact_file_start(uuid, uuid, uuid, text, bigint, int, jsonb, jsonb, boolean) to authenticated, service_role;

-- The import as the job reads it.
create or replace function public.contact_file_get(p_id uuid) returns setof public.contact_files
language sql stable security definer set search_path = public as $$
  select * from contact_files where id = p_id;
$$;
revoke execute on function public.contact_file_get(uuid) from public, anon, authenticated;
grant execute on function public.contact_file_get(uuid) to service_role;

-- One batch. p_rows are people cleaned by the job (cleanPeople, dead domains left out); p_counts the rows it left out.
create or replace function public.contact_file_apply(p_id uuid, p_from int, p_to int, p_bytes bigint, p_rows jsonb, p_counts jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f contact_files;
  up jsonb := '{}';
  ids uuid[] := '{}';
  k text;
  merged jsonb := '{}';
begin
  select * into f from contact_files where id = p_id for update;
  if f.id is null or f.status not in ('queued', 'running') then
    return jsonb_build_object('applied', false, 'rows_done', coalesce(f.rows_done, 0), 'over', true);
  end if;
  if f.rows_done <> p_from then return jsonb_build_object('applied', false, 'rows_done', f.rows_done); end if;
  if p_to < p_from or p_to > 1000000 then raise exception 'Bad batch'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'Bad batch'; end if;
  if jsonb_array_length(p_rows) > 0 then
    up := contacts_upsert(f.workspace_id, 'import',
      case when f.consent then (select jsonb_agg(r || '{"basis":"opt_in"}'::jsonb) from jsonb_array_elements(p_rows) r) else p_rows end);
    select coalesce(array_agg(x::uuid), '{}') into ids from jsonb_array_elements_text(coalesce(up->'ids', '[]')) x where x is not null;
    if f.list_id is not null and cardinality(ids) > 0 then
      insert into list_members (list_id, contact_id, workspace_id)
      select f.list_id, c, f.workspace_id from unnest(ids) c
      on conflict (list_id, contact_id) do nothing;
    end if;
  end if;
  foreach k in array array['skipped', 'disposable', 'shared', 'dead', 'fixed'] loop
    merged := merged || jsonb_build_object(k, coalesce((f.counts->>k)::int, 0) + greatest(coalesce((p_counts->>k)::int, 0), 0));
  end loop;
  merged := merged || jsonb_build_object(
    'added', coalesce((f.counts->>'added')::int, 0) + cardinality(ids),
    'created', coalesce((f.counts->>'created')::int, 0) + coalesce((up->>'created')::int, 0));
  update contact_files set status = 'running', rows_done = p_to, bytes_done = greatest(bytes_done, least(coalesce(p_bytes, 0), size)),
    counts = merged where id = p_id;
  return jsonb_build_object('applied', true, 'rows_done', p_to);
end;
$$;
revoke execute on function public.contact_file_apply(uuid, int, int, bigint, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.contact_file_apply(uuid, int, int, bigint, jsonb, jsonb) to service_role;

-- The end: done, or failed with a reason the team can read. Either way the history keeps what was added.
create or replace function public.contact_file_finish(p_id uuid, p_error text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  f contact_files;
  c jsonb;
begin
  select * into f from contact_files where id = p_id for update;
  if f.id is null or f.status in ('done', 'failed') then return false; end if;
  update contact_files set status = case when p_error is null then 'done' else 'failed' end, error = left(p_error, 500),
    bytes_done = case when p_error is null then size else bytes_done end, finished_at = now()
  where id = p_id;
  c := f.counts;
  insert into contact_import_log (workspace_id, list_id, list_name, file_name, rows_in, added, created, skipped, disposable,
    shared, dead, fixed, consent, created_by)
  values (f.workspace_id, f.list_id, f.list_name, f.file_name, f.rows_done, coalesce((c->>'added')::int, 0),
    coalesce((c->>'created')::int, 0), coalesce((c->>'skipped')::int, 0), coalesce((c->>'disposable')::int, 0),
    coalesce((c->>'shared')::int, 0), coalesce((c->>'dead')::int, 0), coalesce((c->>'fixed')::int, 0), f.consent, f.created_by);
  return true;
end;
$$;
revoke execute on function public.contact_file_finish(uuid, text) from public, anon, authenticated;
grant execute on function public.contact_file_finish(uuid, text) to service_role;
