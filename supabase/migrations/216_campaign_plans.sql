-- 216: Campaigns that Tia plans and people finish (docs/tia-campaigns-plan.md).
--   campaign_plans   one campaign: name, status, dates, owner, goal, brief, the link tag (utm_campaign) every piece
--                    carries, who it's for and its channels.
--   campaign_items   its pieces on one calendar: emails, social posts (kept in Capybaroar), blog posts (kept in
--                    Arrowsterr), forms, landing pages, workflows and meetings, each with the id it has in its own app.
--   campaign_tasks   its checklist, for a person or for Tia.
--   tia_notes        what Tia remembers about the team (goals, audiences, lessons), shown in every chat.
--   agent_chats.plan_id  a chat that belongs to one campaign (its Tia panel).
--   campaign_plans_overview  every campaign with its pieces, next date and sign-ups, for the table.
--   campaign_plan_signups    one campaign's form fills carrying its tag, by source and by day, for Results.
--   plan_tool              Capybaroar and Arrowsterr connect on every plan.
-- Members read and write their workspace's rows; the server's tools write with the service key, which has no
-- auth.uid(), so the two read functions let it through and check membership for everyone else.

create table if not exists public.campaign_plans (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  status text not null default 'planning' check (status in ('planning', 'running', 'done')),
  starts_on date,
  ends_on date,
  owner_id uuid,
  goal text not null default '' check (length(goal) <= 300),
  goal_count int check (goal_count is null or goal_count between 0 and 100000000),
  brief text not null default '' check (length(brief) <= 20000),
  tag text not null default '' check (length(tag) <= 80),
  audience jsonb not null default '[]' check (jsonb_typeof(audience) = 'array'),
  channels text[] not null default '{}',
  made_by text not null default 'person' check (made_by in ('tia', 'person')),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create index if not exists campaign_plans_ws on public.campaign_plans (workspace_id, updated_at desc);

create table if not exists public.campaign_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.campaign_plans (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('email', 'social', 'blog', 'form', 'page', 'workflow', 'meeting', 'other')),
  app text not null default 'claritia' check (app in ('claritia', 'capybaroar', 'arrowsterr')),
  title text not null check (length(btrim(title)) between 1 and 200),
  channel text not null default '' check (length(channel) <= 40),
  goes_out timestamptz,
  status text not null default 'draft' check (status in ('idea', 'draft', 'ready', 'scheduled', 'live', 'done', 'failed')),
  ref text not null default '' check (length(ref) <= 200),
  note text not null default '' check (length(note) <= 4000),
  made_by text not null default 'person' check (made_by in ('tia', 'person')),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists campaign_items_plan on public.campaign_items (plan_id, goes_out nulls last, position);
create index if not exists campaign_items_ws on public.campaign_items (workspace_id, kind);

create table if not exists public.campaign_tasks (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.campaign_plans (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  text text not null check (length(btrim(text)) between 1 and 300),
  done boolean not null default false,
  who text not null default '' check (length(who) <= 60),
  due date,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists campaign_tasks_plan on public.campaign_tasks (plan_id, position);

create table if not exists public.tia_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null default 'fact' check (kind in ('goal', 'audience', 'lesson', 'fact')),
  text text not null check (length(btrim(text)) between 1 and 500),
  made_by text not null default 'tia' check (made_by in ('tia', 'person')),
  created_at timestamptz not null default now()
);
create index if not exists tia_notes_ws on public.tia_notes (workspace_id, created_at desc);

alter table public.agent_chats add column if not exists plan_id uuid references public.campaign_plans (id) on delete set null;
create index if not exists agent_chats_plan on public.agent_chats (workspace_id, user_id, plan_id, updated_at desc);

-- A piece or task always sits in its campaign's workspace.
create or replace function public.campaign_child_ws() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select p.workspace_id into new.workspace_id from campaign_plans p where p.id = new.plan_id;
  if new.workspace_id is null then raise exception 'Campaign not found'; end if;
  return new;
end;
$$;
drop trigger if exists campaign_items_ws on public.campaign_items;
create trigger campaign_items_ws before insert or update of plan_id on public.campaign_items for each row execute function public.campaign_child_ws();
drop trigger if exists campaign_tasks_ws on public.campaign_tasks;
create trigger campaign_tasks_ws before insert or update of plan_id on public.campaign_tasks for each row execute function public.campaign_child_ws();

-- Up to 200 campaigns, 300 pieces and 200 tasks a campaign, and 60 notes a workspace.
create or replace function public.campaign_limits() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
  cap int;
  words text;
  row jsonb := to_jsonb(new);
begin
  case tg_table_name
    when 'campaign_plans' then
      select count(*) into n from campaign_plans where workspace_id = (row->>'workspace_id')::uuid;
      cap := 200; words := 'Up to 200 campaigns';
    when 'campaign_items' then
      select count(*) into n from campaign_items where plan_id = (row->>'plan_id')::uuid;
      cap := 300; words := 'Up to 300 pieces in a campaign';
    when 'campaign_tasks' then
      select count(*) into n from campaign_tasks where plan_id = (row->>'plan_id')::uuid;
      cap := 200; words := 'Up to 200 tasks in a campaign';
    else
      select count(*) into n from tia_notes where workspace_id = (row->>'workspace_id')::uuid;
      cap := 60; words := 'Tia keeps up to 60 notes. Delete one first';
  end case;
  if n >= cap then raise exception '%', words; end if;
  return new;
end;
$$;
drop trigger if exists campaign_plans_limit on public.campaign_plans;
create trigger campaign_plans_limit before insert on public.campaign_plans for each row execute function public.campaign_limits();
drop trigger if exists campaign_items_limit on public.campaign_items;
create trigger campaign_items_limit before insert on public.campaign_items for each row execute function public.campaign_limits();
drop trigger if exists campaign_tasks_limit on public.campaign_tasks;
create trigger campaign_tasks_limit before insert on public.campaign_tasks for each row execute function public.campaign_limits();
drop trigger if exists tia_notes_limit on public.tia_notes;
create trigger tia_notes_limit before insert on public.tia_notes for each row execute function public.campaign_limits();

-- The campaign changed when any of its pieces or tasks did.
create or replace function public.campaign_touch() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update campaign_plans set updated_at = now() where id = coalesce(new.plan_id, old.plan_id);
  return null;
end;
$$;
drop trigger if exists campaign_items_touch on public.campaign_items;
create trigger campaign_items_touch after insert or update or delete on public.campaign_items for each row execute function public.campaign_touch();
drop trigger if exists campaign_tasks_touch on public.campaign_tasks;
create trigger campaign_tasks_touch after insert or update or delete on public.campaign_tasks for each row execute function public.campaign_touch();

do $$
declare t text;
begin
  foreach t in array array['campaign_plans', 'campaign_items', 'campaign_tasks', 'tia_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select using (is_member(workspace_id))', t);
    execute format('drop policy if exists "members write" on public.%I', t);
    execute format('create policy "members write" on public.%I for insert with check (is_member(workspace_id))', t);
    execute format('drop policy if exists "members change" on public.%I', t);
    execute format('create policy "members change" on public.%I for update using (is_member(workspace_id)) with check (is_member(workspace_id))', t);
    execute format('drop policy if exists "members delete" on public.%I', t);
    execute format('create policy "members delete" on public.%I for delete using (is_member(workspace_id))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Capybaroar and Arrowsterr connect on every plan, like the webhook (toolFeature in src/lib/plans.ts).
create or replace function public.plan_tool(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind is null or p_kind in ('api', 'google_forms', 'capybaroar', 'arrowsterr') then null when p_kind = 'salesforce' then 'salesforce' else 'integrations' end;
$$;

-- Every campaign with its piece count, the next piece to go out and sign-ups so far (fills whose utm_campaign is
-- the campaign's tag, leaving out spam and tests).
create or replace function public.campaign_plans_overview(p_ws uuid) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'status', p.status, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
      'owner_id', p.owner_id, 'goal', p.goal, 'goal_count', p.goal_count, 'tag', p.tag, 'channels', p.channels,
      'made_by', p.made_by, 'updated_at', p.updated_at,
      'items', (select count(*) from campaign_items i where i.plan_id = p.id),
      'next', (select min(i.goes_out) from campaign_items i where i.plan_id = p.id and i.goes_out > now() and i.status not in ('done', 'failed')),
      'signups', case when p.tag = '' then 0 else (select count(*) from submissions x where x.workspace_id = p.workspace_id
        and not x.spam and not x.test and lower(btrim(x.hidden->>'utm_campaign')) = lower(p.tag)) end
    ) order by p.updated_at desc), '[]'::jsonb)
  from campaign_plans p where p.workspace_id = p_ws and (auth.uid() is null or is_member(p_ws));
$$;

-- One campaign's sign-ups: in all, by utm_source and utm_content, and by day.
create or replace function public.campaign_plan_signups(p_ws uuid, p_plan uuid) returns jsonb
language sql stable set search_path = public as $$
  with p as (select * from campaign_plans where id = p_plan and workspace_id = p_ws and tag <> ''
    and (auth.uid() is null or is_member(p_ws))),
  f as (
    select lower(coalesce(nullif(btrim(x.hidden->>'utm_source'), ''), '')) as src,
           lower(coalesce(nullif(btrim(x.hidden->>'utm_content'), ''), '')) as content,
           (x.created_at at time zone 'utc')::date as day
    from submissions x, p
    where x.workspace_id = p_ws and not x.spam and not x.test and lower(btrim(x.hidden->>'utm_campaign')) = lower(p.tag)
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'by_source', coalesce((select jsonb_agg(jsonb_build_object('source', s.src, 'content', s.content, 'n', s.n) order by s.n desc)
      from (select src, content, count(*) as n from f group by 1, 2) s), '[]'::jsonb),
    'by_day', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'n', d.n) order by d.day)
      from (select day, count(*) as n from f group by 1) d), '[]'::jsonb));
$$;

revoke execute on function public.campaign_plans_overview(uuid) from public, anon;
revoke execute on function public.campaign_plan_signups(uuid, uuid) from public, anon;
grant execute on function public.campaign_plans_overview(uuid) to authenticated, service_role;
grant execute on function public.campaign_plan_signups(uuid, uuid) to authenticated, service_role;
revoke execute on function public.campaign_child_ws() from public, anon, authenticated;
revoke execute on function public.campaign_limits() from public, anon, authenticated;
revoke execute on function public.campaign_touch() from public, anon, authenticated;

notify pgrst, 'reload schema';
