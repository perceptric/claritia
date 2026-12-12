-- Apps (docs/audienceful-gaps-plan.md G1 and G2): the tools picked during setup, and requests for a tool Claritia
-- doesn't have yet.
--   picked_tools: tool kinds from src/lib/sources/catalog.ts picked in setup's Connect your tools step. The Apps page
--   shows the ones not connected yet under Finish connecting, and Get started counts them.
--   app_requests: Request app on the Apps page and "Don't see yours?" in setup. Any member; at most 20 a day each.

alter table public.workspaces add column if not exists picked_tools text[] not null default '{}';

-- Setup's picks. Any member of the workspace; unknown-looking kinds are dropped, at most 40 kept, each once.
create or replace function public.picked_tools_save(p_ws uuid, p_kinds text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare
  kept text[];
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select coalesce(array_agg(k order by first), '{}') into kept
  from (select k, min(n) as first from unnest(coalesce(p_kinds, '{}')) with ordinality as t(k, n) where k ~ '^[a-z][a-z0-9_]{1,40}$' group by k order by min(n) limit 40) s;
  update workspaces set picked_tools = kept where id = p_ws;
  return kept;
end;
$$;
revoke execute on function public.picked_tools_save(uuid, text[]) from public, anon;
grant execute on function public.picked_tools_save(uuid, text[]) to authenticated, service_role;

create table if not exists public.app_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid,
  name text not null check (length(btrim(name)) between 1 and 80),
  note text check (note is null or length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists app_requests_ws on public.app_requests (workspace_id, created_at desc);
alter table public.app_requests enable row level security;
drop policy if exists "members read" on public.app_requests;
create policy "members read" on public.app_requests for select using (is_member(workspace_id));
revoke all on public.app_requests from anon;
revoke insert, update, delete on public.app_requests from authenticated;

create or replace function public.app_request_save(p_ws uuid, p_name text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nm text := left(btrim(coalesce(p_name, '')), 80);
  rid uuid;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if nm = '' then raise exception 'Name the tool'; end if;
  if (select count(*) from app_requests where user_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That''s a lot of requests today. Try again tomorrow.';
  end if;
  insert into app_requests (workspace_id, user_id, name, note) values (p_ws, auth.uid(), nm, nullif(left(btrim(coalesce(p_note, '')), 1000), ''))
  returning app_requests.id into rid;
  return rid;
end;
$$;
revoke execute on function public.app_request_save(uuid, text, text) from public, anon;
grant execute on function public.app_request_save(uuid, text, text) to authenticated, service_role;

-- Setup's two new steps, Connect your tools and Send from your own domain, are counted like the others (169).
create or replace function public.setup_step(p_ws uuid, p_step text, p_data jsonb default '{}') returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can set it up'; end if;
  if p_step is null or p_step !~ '^(team|calendar|tools|domain|form|invite|done)(\.skip)?$' then raise exception 'Unknown setup step'; end if;
  if exists (select 1 from audit_log a where a.workspace_id = p_ws and a.action = 'setup.' || p_step) then return; end if;
  insert into audit_log (workspace_id, actor, action, data)
  values (p_ws, auth.uid(), 'setup.' || p_step, coalesce(p_data, '{}') - 'user');
  if p_step = 'done' then
    perform enqueue_job(p_ws, 'welcome_email', p_ws::text,
                        jsonb_build_object('user', auth.uid(), 'form', nullif(p_data->>'form', '')), 0, 5);
  end if;
end;
$$;
revoke execute on function public.setup_step(uuid, text, jsonb) from public, anon;
grant execute on function public.setup_step(uuid, text, jsonb) to authenticated;

notify pgrst, 'reload schema';
