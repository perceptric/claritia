-- Connect your app (docs/connect-your-app.md): the name of every event an app sends, also when nothing could go with it
-- (a draft, a missing detail, a name no workflow uses), so the setup screen can say which ones arrive. Names only: what
-- the details hold (a reset link) is never saved here. The API writes it on a call of its own, so a refused event is
-- noted too.

create table if not exists public.app_events (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null,
  first_at timestamptz,
  last_at timestamptz,
  -- How many different days it came on, to tell when a regular one stops.
  days int not null default 0,
  -- The names of the filled details in its last call.
  keys text[] not null default '{}',
  -- What a live workflow refused its last call for.
  missing text[] not null default '{}',
  -- The last call whose person is a contact. Emails after a wait go only to contacts.
  contact_at timestamptz,
  -- A workflow uses this name.
  known boolean not null default false,
  -- A developer or their AI tool said the code is in, and where. A claim: only first_at proves it.
  code_at timestamptz,
  code_file text,
  primary key (workspace_id, name)
);
alter table public.app_events enable row level security;
revoke all on public.app_events from public, anon, authenticated;

-- One call. A busy event writes at most once a minute, unless what it carries changed. Names no workflow uses are kept
-- for 30 days, up to 200.
create or replace function public.app_event_seen(p_ws uuid, p_name text, p_keys text[], p_missing text[], p_contact boolean, p_known boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ks text[] := coalesce((select array_agg(left(k, 60) order by k) from (select unnest(p_keys) k limit 100) x), '{}');
  ms text[] := coalesce((select array_agg(left(k, 60) order by k) from (select unnest(p_missing) k limit 100) x), '{}');
  r app_events%rowtype;
begin
  if p_name !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$' then return; end if;
  select * into r from app_events where workspace_id = p_ws and name = p_name;
  if r.last_at > now() - interval '1 minute' and r.keys = ks and r.missing = ms and (r.known or not p_known) and (r.contact_at is not null or not p_contact) then return; end if;
  if r.name is null and not p_known then
    delete from app_events where workspace_id = p_ws and not known and code_at is null and last_at < now() - interval '30 days';
    if (select count(*) from app_events where workspace_id = p_ws and not known) >= 200 then return; end if;
  end if;
  insert into app_events as a (workspace_id, name, first_at, last_at, days, keys, missing, contact_at, known)
  values (p_ws, p_name, now(), now(), 1, ks, ms, case when p_contact then now() end, p_known)
  on conflict (workspace_id, name) do update set
    first_at = coalesce(a.first_at, now()),
    days = a.days + case when a.last_at is null or a.last_at::date < now()::date then 1 else 0 end,
    last_at = now(), keys = excluded.keys, missing = excluded.missing,
    contact_at = coalesce(excluded.contact_at, a.contact_at),
    known = a.known or excluded.known;
end;
$$;

-- "The code is in": [{ event, file }], up to 100.
create or replace function public.app_events_added(p_ws uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into app_events as a (workspace_id, name, code_at, code_file, known)
  select distinct on (x->>'event') p_ws, x->>'event', now(), nullif(left(btrim(x->>'file'), 200), ''), true
  from (select x from jsonb_array_elements(p_items) x limit 100) y
  where x->>'event' ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$'
  on conflict (workspace_id, name) do update set code_at = now(), code_file = coalesce(excluded.code_file, a.code_file), known = true;
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.app_events_list(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(a) - 'workspace_id' order by a.last_at desc nulls last, a.name), '[]') from app_events a where a.workspace_id = p_ws);
end;
$$;

revoke execute on function public.app_event_seen(uuid, text, text[], text[], boolean, boolean) from public, anon, authenticated;
revoke execute on function public.app_events_added(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.app_events_list(uuid) from public, anon;
grant execute on function public.app_event_seen(uuid, text, text[], text[], boolean, boolean) to service_role;
grant execute on function public.app_events_added(uuid, jsonb) to service_role;
grant execute on function public.app_events_list(uuid) to authenticated, service_role;
