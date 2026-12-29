-- 265: Campaigns and Tia, put right.
--   campaign_task_shape   what a task points at is checked when it changes, not on every save, so a task that waited on a
--                         deleted one, or belongs to someone who left, can still be renamed and marked done.
--   campaign_task_gone    a deleted task is taken off the tasks that waited on it.
--   campaign_member_left  someone who leaves is taken off their unfinished tasks (beside 260's member_left).
--   campaign_copy         a template keeps subtasks, descriptions, what waits on what and which piece a task is for; a
--                         campaign from one gives Tia her tasks, and its times stay the same across a clock change.
--   workspace_day         today where the team is: an evening in the US isn't tomorrow, so nothing is late early.
--   agent_chat_turn       a turn of a chat is added to it, never written over what another tab added.
--   campaign_task_runs    how far Tia got on a task, so a retry goes on instead of making everything again.
-- Safe to run twice.

create or replace function public.campaign_task_shape() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
  fresh boolean := tg_op = 'INSERT';
begin
  if fresh then
    if new.status = 'done' or new.done then new.status := 'done'; new.done := true; end if;
  elsif new.status is distinct from old.status then
    new.done := new.status = 'done';
  elsif new.done is distinct from old.done then
    new.status := case when new.done then 'done' else 'todo' end;
  end if;
  if new.status = 'done' and (fresh or old.status <> 'done') then new.done_at := now(); end if;
  if new.status <> 'done' then new.done_at := null; end if;
  if new.id = any (new.waits_on) or new.parent_id = new.id then raise exception 'A task can''t wait on itself'; end if;
  -- In another campaign, everything it points at is checked again.
  fresh := fresh or new.plan_id is distinct from old.plan_id;
  if cardinality(new.waits_on) > 0 and (fresh or new.waits_on is distinct from old.waits_on) then
    select count(*) into n from campaign_tasks t where t.id = any (new.waits_on) and t.plan_id = new.plan_id;
    if n <> cardinality(new.waits_on) then raise exception 'A task can only wait on tasks in the same campaign'; end if;
  end if;
  if new.parent_id is not null and (fresh or new.parent_id is distinct from old.parent_id)
    and not exists (select 1 from campaign_tasks t where t.id = new.parent_id and t.plan_id = new.plan_id and t.parent_id is null) then
    raise exception 'A subtask''s parent must be a task in the same campaign';
  end if;
  if new.item_id is not null and (fresh or new.item_id is distinct from old.item_id)
    and not exists (select 1 from campaign_items i where i.id = new.item_id and i.plan_id = new.plan_id) then
    raise exception 'That piece isn''t in this campaign';
  end if;
  if new.assignee not in ('', 'tia') and (fresh or new.assignee is distinct from old.assignee)
    and not exists (select 1 from workspace_members m where m.workspace_id = new.workspace_id and m.user_id = new.assignee::uuid) then
    raise exception 'Assign the task to someone on the team';
  end if;
  return new;
end;
$$;

create or replace function public.campaign_task_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- The campaign itself is being deleted, and takes its tasks with it.
  if not exists (select 1 from campaign_plans where id = old.plan_id) then return null; end if;
  update campaign_tasks set waits_on = array_remove(waits_on, old.id) where plan_id = old.plan_id and old.id = any (waits_on);
  return null;
end;
$$;
drop trigger if exists campaign_tasks_gone on public.campaign_tasks;
create trigger campaign_tasks_gone after delete on public.campaign_tasks for each row execute function public.campaign_task_gone();

-- A finished task still says who did it.
create or replace function public.campaign_member_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from workspaces where id = old.workspace_id) then return null; end if;
  update campaign_tasks set assignee = '' where workspace_id = old.workspace_id and assignee = old.user_id::text and status <> 'done';
  return null;
end;
$$;
drop trigger if exists campaign_member_left on public.workspace_members;
create trigger campaign_member_left after delete on public.workspace_members for each row execute function public.campaign_member_left();

-- Tasks stuck before this.
update public.campaign_tasks t set waits_on = array(select w from unnest(t.waits_on) w where exists (select 1 from public.campaign_tasks x where x.id = w and x.plan_id = t.plan_id))
where exists (select 1 from unnest(t.waits_on) w where not exists (select 1 from public.campaign_tasks x where x.id = w and x.plan_id = t.plan_id));
update public.campaign_tasks t set assignee = ''
where t.assignee not in ('', 'tia') and t.status <> 'done'
  and not exists (select 1 from public.workspace_members m where m.workspace_id = t.workspace_id and m.user_id = t.assignee::uuid);

create or replace function public.workspace_day(p_ws uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone routing_zone((select timezone from send_settings where workspace_id = p_ws)))::date;
$$;

-- Everything inside a campaign, copied into another of the same workspace, `p_shift` days later: pieces as ideas, tasks
-- to do, and only Tia still on hers.
create or replace function public.campaign_copy(p_from uuid, p_to uuid, p_shift int) returns void
language plpgsql security definer set search_path = public as $$
declare
  ids jsonb;
  pieces jsonb;
  tz text;
begin
  select routing_zone(s.timezone) into tz from campaign_plans p left join send_settings s on s.workspace_id = p.workspace_id where p.id = p_from;
  select coalesce(jsonb_object_agg(id, gen_random_uuid()), '{}') into pieces from campaign_items where plan_id = p_from;
  select coalesce(jsonb_object_agg(id, gen_random_uuid()), '{}') into ids from campaign_tasks where plan_id = p_from;
  insert into campaign_items (id, plan_id, workspace_id, kind, app, title, channel, goes_out, status, note, made_by, position)
  select (pieces->>id::text)::uuid, p_to, workspace_id, kind, app, title, channel, ((goes_out at time zone tz) + make_interval(days => p_shift)) at time zone tz, 'idea', note, made_by, position
  from campaign_items where plan_id = p_from;
  insert into campaign_docs (plan_id, workspace_id, title, icon, doc, body, position, made_by, created_by)
  select p_to, workspace_id, title, icon, doc, body, position, made_by, auth.uid() from campaign_docs where plan_id = p_from;
  -- Parents first: a subtask's parent has to be there.
  insert into campaign_tasks (id, plan_id, workspace_id, text, starts_on, due, priority, labels, assignee, rank, position, made_by, doc, item_id, parent_id)
  select (ids->>id::text)::uuid, p_to, workspace_id, text, starts_on + p_shift, due + p_shift, priority, labels, case when assignee = 'tia' then 'tia' else '' end, rank, position, made_by, doc,
    (pieces->>item_id::text)::uuid, (ids->>parent_id::text)::uuid
  from campaign_tasks where plan_id = p_from order by parent_id is not null;
  update campaign_tasks c set waits_on = array(select (ids->>w::text)::uuid from unnest(s.waits_on) w where ids ? w::text)
  from campaign_tasks s where s.plan_id = p_from and cardinality(s.waits_on) > 0 and c.id = (ids->>s.id::text)::uuid;
end;
$$;

create or replace function public.campaign_template_save(p_plan uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  src campaign_plans;
  t uuid;
begin
  select * into src from campaign_plans where id = p_plan and (auth.uid() is null or is_member(workspace_id));
  if not found then raise exception 'Campaign not found'; end if;
  insert into campaign_plans (workspace_id, name, status, starts_on, ends_on, goal, goal_count, brief, doc, icon, cover, props, channels, audience, is_template, made_by, created_by)
  values (src.workspace_id, coalesce(nullif(btrim(p_name), ''), src.name), 'planning', coalesce(src.starts_on, workspace_day(src.workspace_id)), src.ends_on, src.goal, src.goal_count, src.brief, src.doc, src.icon, src.cover, src.props, src.channels, src.audience, true, 'person', auth.uid())
  returning id into t;
  perform campaign_copy(p_plan, t, 0);
  return t;
end;
$$;

create or replace function public.campaign_from_template(p_template uuid, p_start date, p_name text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  src campaign_plans;
  t uuid;
  shift int;
begin
  select * into src from campaign_plans where id = p_template and is_template and (auth.uid() is null or is_member(workspace_id));
  if not found then raise exception 'Template not found'; end if;
  if p_start is null then raise exception 'Pick a start date'; end if;
  shift := p_start - coalesce(src.starts_on, p_start);
  insert into campaign_plans (workspace_id, name, status, starts_on, ends_on, goal, goal_count, brief, doc, icon, cover, props, channels, audience, made_by, created_by, owner_id)
  values (src.workspace_id, coalesce(nullif(btrim(p_name), ''), src.name), 'planning', p_start, src.ends_on + shift, src.goal, src.goal_count, src.brief, src.doc, src.icon, src.cover, src.props, src.channels, src.audience, 'person', auth.uid(), auth.uid())
  returning id into t;
  perform campaign_copy(p_template, t, shift);
  -- Tia starts on hers: the job enqueueTiaTask (src/lib/campaigns/server.ts) makes, under the same key.
  perform enqueue_job(k.workspace_id, 'campaign_task_tia', 'task:' || k.id || ':' || k.rev, jsonb_build_object('task_id', k.id, 'rev', k.rev), 0, 3)
  from campaign_tasks k where k.plan_id = t and k.assignee = 'tia' and k.status = 'todo';
  return t;
end;
$$;

-- As in 219, with the team's own day.
create or replace function public.campaigns_home(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'icon', p.icon, 'status', p.status, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
      'owner_id', p.owner_id, 'goal', p.goal, 'goal_count', p.goal_count, 'tag', p.tag, 'channels', p.channels,
      'made_by', p.made_by, 'updated_at', p.updated_at, 'props', p.props,
      'starred', auth.uid() = any (p.starred_by),
      'items', (select count(*) from campaign_items i where i.plan_id = p.id),
      'open_tasks', (select count(*) from campaign_tasks t where t.plan_id = p.id and t.status <> 'done'),
      'late_tasks', (select count(*) from campaign_tasks t where t.plan_id = p.id and t.status <> 'done' and t.due < w.today),
      'next', (select jsonb_build_object('title', i.title, 'kind', i.kind, 'at', i.goes_out) from campaign_items i
        where i.plan_id = p.id and i.goes_out > now() and i.status not in ('done', 'failed') order by i.goes_out limit 1),
      'signups', case when p.tag = '' then 0 else (select count(*) from submissions x where x.workspace_id = p.workspace_id
        and not x.spam and not x.test and lower(btrim(x.hidden->>'utm_campaign')) = lower(p.tag)) end
    ) order by (auth.uid() = any (p.starred_by)) desc, p.updated_at desc), '[]'::jsonb)
  from campaign_plans p cross join (select workspace_day(p_ws) as today) w
  where p.workspace_id = p_ws and not p.is_template and (auth.uid() is null or is_member(p_ws));
$$;

create or replace function public.campaign_page(p_ws uuid, p_plan uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'plan', to_jsonb(p) - 'starred_by' || jsonb_build_object('starred', auth.uid() = any (p.starred_by)),
    'counts', jsonb_build_object(
      'tasks', (select count(*) from campaign_tasks t where t.plan_id = p.id and t.parent_id is null),
      'open_tasks', (select count(*) from campaign_tasks t where t.plan_id = p.id and t.status <> 'done'),
      'items', (select count(*) from campaign_items i where i.plan_id = p.id),
      'docs', (select count(*) from campaign_docs d where d.plan_id = p.id),
      'comments', (select count(*) from campaign_comments c where c.plan_id = p.id and c.resolved_at is null)),
    'needs', jsonb_build_object(
      'review', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'text', t.text, 'assignee', t.assignee, 'item_id', t.item_id, 'tia_note', t.tia_note) order by t.updated_at)
        from campaign_tasks t where t.plan_id = p.id and t.status = 'review'), '[]'::jsonb),
      'approve', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'kind', i.kind, 'goes_out', i.goes_out, 'approver', i.approver) order by i.goes_out nulls last)
        from campaign_items i where i.plan_id = p.id and i.approver is not null and i.approved_at is null and i.status not in ('done', 'failed')), '[]'::jsonb),
      'late', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'text', t.text, 'assignee', t.assignee, 'due', t.due) order by t.due)
        from campaign_tasks t where t.plan_id = p.id and t.status not in ('done', 'review') and t.due < w.today), '[]'::jsonb)))
  from campaign_plans p cross join (select workspace_day(p_ws) as today) w
  where p.id = p_plan and p.workspace_id = p_ws and (auth.uid() is null or is_member(p_ws));
$$;

create or replace function public.campaigns_late() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('workspace_id', p.workspace_id, 'plan_id', p.id, 'name', p.name, 'owner', coalesce(p.owner_id, p.created_by), 'late', l.late)), '[]'::jsonb)
  from campaign_plans p
  cross join lateral (select workspace_day(p.workspace_id) as today) w
  cross join lateral (select jsonb_agg(jsonb_build_object('id', t.id, 'text', t.text, 'assignee', t.assignee, 'due', t.due)) as late
    from campaign_tasks t where t.plan_id = p.id and t.status not in ('done', 'review') and t.due < w.today) l
  where p.status = 'running' and not p.is_template and l.late is not null;
$$;

-- Adds a turn's messages to a chat, in place of what the same turn saved while it ran. The last 400 are kept. `p_seen` is
-- the Confirm card the turn started with: it goes, but a card another tab got meanwhile stays. Null: the chat is gone.
create or replace function public.agent_chat_turn(p_chat uuid, p_turn text, p_messages jsonb, p_pending jsonb default null, p_seen text default null, p_plan uuid default null) returns jsonb
language sql security definer set search_path = public as $$
  update agent_chats c set
    messages = (select coalesce(jsonb_agg(x.m order by x.n), '[]') from (
      select m, n from jsonb_array_elements((select coalesce(jsonb_agg(o.m order by o.n), '[]') from jsonb_array_elements(c.messages) with ordinality o(m, n) where o.m->>'turn' is distinct from p_turn) || p_messages) with ordinality a(m, n)
      order by n desc limit 400) x),
    pending = case when jsonb_typeof(p_pending) = 'object' then p_pending when c.pending->>'token' = p_seen then null else c.pending end,
    plan_id = coalesce(p_plan, c.plan_id),
    updated_at = now()
  where c.id = p_chat
  returning jsonb_build_object('id', c.id, 'title', c.title, 'messages', c.messages, 'pending', c.pending, 'plan_id', c.plan_id);
$$;

-- `holder` is the run that has the task now: a retry takes it over, and the run before it stops. The row goes when the
-- task is handed over for review; one left behind tells the next run what's made already (`made`, from every try).
create table if not exists public.campaign_task_runs (
  task_id uuid primary key references public.campaign_tasks (id) on delete cascade,
  holder uuid not null,
  prompt text not null,
  state jsonb,
  made jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
alter table public.campaign_task_runs enable row level security;
revoke all on public.campaign_task_runs from anon, authenticated;
grant all on public.campaign_task_runs to service_role;

do $$
declare f text;
begin
  foreach f in array array['campaign_task_gone()', 'campaign_member_left()', 'campaign_copy(uuid, uuid, int)', 'workspace_day(uuid)', 'agent_chat_turn(uuid, text, jsonb, jsonb, text, uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.agent_chat_turn(uuid, text, jsonb, jsonb, text, uuid) to service_role;

notify pgrst, 'reload schema';
