-- Campaigns like Notion, with project management (docs/campaigns-notion-plan.md N1). A campaign becomes a page with
-- an icon, custom properties and a brief you type in; tasks get statuses, assignees (a teammate or Tia), dates,
-- priority, labels, subtasks and "waiting on"; pieces can need an approver; campaigns hold docs; people comment and
-- mention each other; every change lands in the activity; views are saved for the team; alerts reach people.
--
-- Rows are changed through the tables (row security, like 216) and read through a few RPCs that do the joins. A
-- change that carries an old `rev` is refused, so two people saving the same row never lose each other's work.
-- Writes with no signed-in user come from the server, which is Tia (her tools and jobs run with the service key).

-- 1. Campaigns: icon, cover, the brief as editor JSON, custom values, templates, stars, rev.
alter table public.campaign_plans add column if not exists icon text not null default 'megaphone' check (icon ~ '^[a-z0-9-]{1,30}$');
alter table public.campaign_plans add column if not exists cover text not null default '' check (cover in ('', 'rose', 'amber', 'green', 'blue', 'violet', 'gray'));
alter table public.campaign_plans add column if not exists doc jsonb check (doc is null or (jsonb_typeof(doc) = 'object' and pg_column_size(doc) <= 500000));
alter table public.campaign_plans add column if not exists props jsonb not null default '{}' check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 20000);
alter table public.campaign_plans add column if not exists is_template boolean not null default false;
alter table public.campaign_plans add column if not exists starred_by uuid[] not null default '{}';
alter table public.campaign_plans add column if not exists rev int not null default 0;
alter table public.campaign_plans add column if not exists launch_on date;

-- 2. Custom properties, defined once per workspace and shown on every campaign.
create table if not exists public.campaign_props (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('text', 'number', 'select', 'multi', 'person', 'date', 'checkbox', 'link')),
  options jsonb not null default '[]' check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) <= 50),
  position text not null default 'a0' check (length(position) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index if not exists campaign_props_name on public.campaign_props (workspace_id, lower(btrim(name)));

-- 3. Tasks: status, assignee, dates, priority, labels, piece, subtasks, waiting on, description.
alter table public.campaign_tasks add column if not exists status text not null default 'todo' check (status in ('todo', 'doing', 'review', 'blocked', 'done'));
alter table public.campaign_tasks add column if not exists assignee text not null default '' check (assignee = '' or assignee = 'tia' or assignee ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
alter table public.campaign_tasks add column if not exists starts_on date;
alter table public.campaign_tasks add column if not exists priority text not null default '' check (priority in ('', 'low', 'high', 'urgent'));
alter table public.campaign_tasks add column if not exists labels text[] not null default '{}' check (cardinality(labels) <= 10);
alter table public.campaign_tasks add column if not exists item_id uuid references public.campaign_items (id) on delete set null;
alter table public.campaign_tasks add column if not exists parent_id uuid references public.campaign_tasks (id) on delete cascade;
alter table public.campaign_tasks add column if not exists waits_on uuid[] not null default '{}' check (cardinality(waits_on) <= 20);
alter table public.campaign_tasks add column if not exists doc jsonb check (doc is null or (jsonb_typeof(doc) = 'object' and pg_column_size(doc) <= 200000));
alter table public.campaign_tasks add column if not exists done_at timestamptz;
alter table public.campaign_tasks add column if not exists made_by text not null default 'person' check (made_by in ('tia', 'person'));
alter table public.campaign_tasks add column if not exists rank text not null default 'a0' check (length(rank) between 1 and 40);
alter table public.campaign_tasks add column if not exists rev int not null default 0;
alter table public.campaign_tasks add column if not exists updated_at timestamptz not null default now();
alter table public.campaign_tasks add column if not exists tia_note text not null default '' check (length(tia_note) <= 2000);
create index if not exists campaign_tasks_ws_assignee on public.campaign_tasks (workspace_id, assignee, status);
create index if not exists campaign_tasks_parent on public.campaign_tasks (parent_id) where parent_id is not null;

-- 4. Pieces: an approver, and who approved and when.
alter table public.campaign_items add column if not exists approver uuid;
alter table public.campaign_items add column if not exists approved_at timestamptz;
alter table public.campaign_items add column if not exists approved_by uuid;
alter table public.campaign_items add column if not exists rev int not null default 0;

-- 5. Docs inside a campaign.
create table if not exists public.campaign_docs (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.campaign_plans (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null default 'Untitled' check (length(btrim(title)) between 1 and 200),
  icon text not null default 'doc' check (icon ~ '^[a-z0-9-]{1,30}$'),
  doc jsonb check (doc is null or (jsonb_typeof(doc) = 'object' and pg_column_size(doc) <= 500000)),
  body text not null default '' check (length(body) <= 100000),
  position text not null default 'a0' check (length(position) between 1 and 40),
  made_by text not null default 'person' check (made_by in ('tia', 'person')),
  created_by uuid,
  rev int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists campaign_docs_plan on public.campaign_docs (plan_id, position);

-- 6. Comments on a campaign, a block of its brief or a doc, a task or a piece.
create table if not exists public.campaign_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  plan_id uuid not null references public.campaign_plans (id) on delete cascade,
  target text not null check (target in ('plan', 'task', 'item', 'doc')),
  target_id uuid not null,
  block_id text not null default '' check (length(block_id) <= 64),
  parent_id uuid references public.campaign_comments (id) on delete cascade,
  author uuid,
  text text not null check (length(btrim(text)) between 1 and 4000),
  mentions uuid[] not null default '{}' check (cardinality(mentions) <= 20),
  mentions_tia boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists campaign_comments_target on public.campaign_comments (target, target_id, created_at);
create index if not exists campaign_comments_plan on public.campaign_comments (plan_id, created_at desc);

-- 7. Activity: one row per change.
create table if not exists public.campaign_activity (
  id bigserial primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  plan_id uuid not null references public.campaign_plans (id) on delete cascade,
  task_id uuid,
  item_id uuid,
  actor uuid,
  what text not null check (what in ('created', 'renamed', 'status', 'assigned', 'dates', 'done', 'reopened', 'deleted', 'approved', 'sent_back', 'commented', 'doc_added', 'added_task', 'added_piece')),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists campaign_activity_plan on public.campaign_activity (plan_id, id desc);
create index if not exists campaign_activity_task on public.campaign_activity (task_id, id desc) where task_id is not null;

-- 8. Saved views: the home, all tasks, or one campaign's tasks or pieces.
create table if not exists public.campaign_views (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  scope text not null check (scope in ('home', 'tasks', 'plan_tasks', 'plan_items')),
  plan_id uuid references public.campaign_plans (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('table', 'board', 'timeline', 'calendar')),
  config jsonb not null default '{}' check (jsonb_typeof(config) = 'object' and pg_column_size(config) <= 20000),
  position text not null default 'a0' check (length(position) between 1 and 40),
  ready text not null default '' check (length(ready) <= 30),
  created_at timestamptz not null default now(),
  check ((scope in ('plan_tasks', 'plan_items')) = (plan_id is not null))
);
create index if not exists campaign_views_scope on public.campaign_views (workspace_id, scope, plan_id, position);

-- 9. Alerts for one person: mentions, assignments, approvals, Tia finishing a task.
create table if not exists public.user_alerts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('mention', 'assigned', 'approve', 'review', 'late')),
  title text not null check (length(title) between 1 and 300),
  href text not null default '' check (length(href) <= 300),
  actor uuid,
  read_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists user_alerts_user on public.user_alerts (user_id, workspace_id, created_at desc);
create index if not exists user_alerts_unemailed on public.user_alerts (created_at) where emailed_at is null and read_at is null;

-- Children sit in their campaign's workspace.
drop trigger if exists campaign_docs_ws on public.campaign_docs;
create trigger campaign_docs_ws before insert or update of plan_id on public.campaign_docs for each row execute function public.campaign_child_ws();
drop trigger if exists campaign_comments_ws on public.campaign_comments;
create trigger campaign_comments_ws before insert or update of plan_id on public.campaign_comments for each row execute function public.campaign_child_ws();

-- Limits: 50 docs a campaign, 1,000 comments a campaign, 20 custom properties and 60 views a workspace.
create or replace function public.campaign_limits_219() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
  cap int;
  words text;
  row jsonb := to_jsonb(new);
begin
  case tg_table_name
    when 'campaign_docs' then
      select count(*) into n from campaign_docs where plan_id = (row->>'plan_id')::uuid;
      cap := 50; words := 'Up to 50 docs in a campaign';
    when 'campaign_comments' then
      select count(*) into n from campaign_comments where plan_id = (row->>'plan_id')::uuid;
      cap := 1000; words := 'Up to 1,000 comments in a campaign';
    when 'campaign_props' then
      select count(*) into n from campaign_props where workspace_id = (row->>'workspace_id')::uuid;
      cap := 20; words := 'Up to 20 properties';
    else
      select count(*) into n from campaign_views where workspace_id = (row->>'workspace_id')::uuid;
      cap := 200; words := 'Up to 200 views';
  end case;
  if n >= cap then raise exception '%', words; end if;
  return new;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['campaign_docs', 'campaign_comments', 'campaign_props', 'campaign_views'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_limit', t);
    execute format('create trigger %I before insert on public.%I for each row execute function public.campaign_limits_219()', t || '_limit', t);
  end loop;
end $$;

-- Every real change moves rev on by one. A save that must not overwrite someone else's filters on the rev it read
-- (`... where id = $1 and rev = $2`): when no row matches, someone saved first. Stars move nothing.
create or replace function public.campaign_rev() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (to_jsonb(new) - 'rev' - 'updated_at' - 'starred_by') is not distinct from (to_jsonb(old) - 'rev' - 'updated_at' - 'starred_by') then
    new.rev := old.rev;
    return new;
  end if;
  new.rev := old.rev + 1;
  new.updated_at := now();
  return new;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['campaign_plans', 'campaign_tasks', 'campaign_docs', 'campaign_items'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_rev', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.campaign_rev()', t || '_rev', t);
  end loop;
end $$;

-- A task's status and its done box stay in step; done_at is when it was finished. Waiting on and the parent must be
-- tasks of the same campaign, and a task can't wait on itself.
create or replace function public.campaign_task_shape() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if tg_op = 'INSERT' then
    if new.status = 'done' or new.done then new.status := 'done'; new.done := true; end if;
  elsif new.status is distinct from old.status then
    new.done := new.status = 'done';
  elsif new.done is distinct from old.done then
    new.status := case when new.done then 'done' else 'todo' end;
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.done_at := now(); end if;
  if new.status <> 'done' then new.done_at := null; end if;
  if new.id = any (new.waits_on) or new.parent_id = new.id then raise exception 'A task can''t wait on itself'; end if;
  if cardinality(new.waits_on) > 0 then
    select count(*) into n from campaign_tasks t where t.id = any (new.waits_on) and t.plan_id = new.plan_id;
    if n <> cardinality(new.waits_on) then raise exception 'A task can only wait on tasks in the same campaign'; end if;
  end if;
  if new.parent_id is not null and not exists (select 1 from campaign_tasks t where t.id = new.parent_id and t.plan_id = new.plan_id and t.parent_id is null) then
    raise exception 'A subtask''s parent must be a task in the same campaign';
  end if;
  if new.item_id is not null and not exists (select 1 from campaign_items i where i.id = new.item_id and i.plan_id = new.plan_id) then
    raise exception 'That piece isn''t in this campaign';
  end if;
  if new.assignee not in ('', 'tia') and not exists (select 1 from workspace_members m where m.workspace_id = new.workspace_id and m.user_id = new.assignee::uuid) then
    raise exception 'Assign the task to someone on the team';
  end if;
  return new;
end;
$$;
drop trigger if exists campaign_tasks_shape on public.campaign_tasks;
create trigger campaign_tasks_shape before insert or update on public.campaign_tasks for each row execute function public.campaign_task_shape();

-- A piece that needs approval can't be scheduled or go live until it's approved. Changing its approver or anything
-- but its status and dates after approval asks again.
create or replace function public.campaign_item_approval() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.approved_at is not null and (new.approver is distinct from old.approver or new.title is distinct from old.title or new.note is distinct from old.note) and new.approved_at = old.approved_at then
    new.approved_at := null; new.approved_by := null;
  end if;
  if new.approver is not null and new.approved_at is null and new.status in ('scheduled', 'live') then
    raise exception 'This piece needs approval first';
  end if;
  return new;
end;
$$;
drop trigger if exists campaign_items_approval on public.campaign_items;
create trigger campaign_items_approval before insert or update on public.campaign_items for each row execute function public.campaign_item_approval();

-- Activity from changes to tasks, pieces, campaigns and docs.
create or replace function public.campaign_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  ws uuid := (row->>'workspace_id')::uuid;
  plan uuid := (case when tg_table_name = 'campaign_plans' then row->>'id' else row->>'plan_id' end)::uuid;
  who uuid := auth.uid();
  add record;
begin
  if tg_table_name = 'campaign_tasks' then
    if tg_op = 'INSERT' then
      insert into campaign_activity (workspace_id, plan_id, task_id, actor, what, detail) values (ws, plan, new.id, who, 'added_task', jsonb_build_object('title', new.text));
    elsif tg_op = 'DELETE' then
      if exists (select 1 from campaign_plans where id = plan) then
        insert into campaign_activity (workspace_id, plan_id, task_id, actor, what, detail) values (ws, plan, null, who, 'deleted', jsonb_build_object('title', old.text));
      end if;
    else
      if new.status is distinct from old.status then
        insert into campaign_activity (workspace_id, plan_id, task_id, actor, what, detail) values (ws, plan, new.id, who,
          case when new.status = 'done' then 'done' when old.status = 'done' then 'reopened' else 'status' end,
          jsonb_build_object('title', new.text, 'from', old.status, 'to', new.status));
      end if;
      if new.assignee is distinct from old.assignee then
        insert into campaign_activity (workspace_id, plan_id, task_id, actor, what, detail) values (ws, plan, new.id, who, 'assigned', jsonb_build_object('title', new.text, 'to', new.assignee));
        if new.assignee not in ('', 'tia') and new.assignee::uuid is distinct from who then
          insert into user_alerts (workspace_id, user_id, kind, title, href, actor) values (ws, new.assignee::uuid, 'assigned', new.text, '/campaigns/' || plan || '/task/' || new.id, who);
        end if;
      end if;
      if new.due is distinct from old.due or new.starts_on is distinct from old.starts_on then
        insert into campaign_activity (workspace_id, plan_id, task_id, actor, what, detail) values (ws, plan, new.id, who, 'dates', jsonb_build_object('title', new.text, 'starts_on', new.starts_on, 'due', new.due));
      end if;
      if new.text is distinct from old.text then
        insert into campaign_activity (workspace_id, plan_id, task_id, actor, what, detail) values (ws, plan, new.id, who, 'renamed', jsonb_build_object('from', old.text, 'to', new.text));
      end if;
      -- Tia handing a task back for review tells whoever asked for it (the campaign's owner).
      if new.status = 'review' and old.status <> 'review' and who is null and new.assignee = 'tia' then
        select owner_id, created_by into add from campaign_plans where id = plan;
        if coalesce(add.owner_id, add.created_by) is not null then
          insert into user_alerts (workspace_id, user_id, kind, title, href) values (ws, coalesce(add.owner_id, add.created_by), 'review', new.text, '/campaigns/' || plan || '/task/' || new.id);
        end if;
      end if;
    end if;
  elsif tg_table_name = 'campaign_items' then
    if tg_op = 'INSERT' then
      insert into campaign_activity (workspace_id, plan_id, item_id, actor, what, detail) values (ws, plan, new.id, who, 'added_piece', jsonb_build_object('title', new.title, 'kind', new.kind));
      if new.approver is not null and new.approver is distinct from who then
        insert into user_alerts (workspace_id, user_id, kind, title, href, actor) values (ws, new.approver, 'approve', new.title, '/campaigns/' || plan || '/pieces', who);
      end if;
    elsif tg_op = 'UPDATE' then
      if new.approved_at is not null and old.approved_at is null then
        insert into campaign_activity (workspace_id, plan_id, item_id, actor, what, detail) values (ws, plan, new.id, who, 'approved', jsonb_build_object('title', new.title));
      elsif new.status is distinct from old.status then
        insert into campaign_activity (workspace_id, plan_id, item_id, actor, what, detail) values (ws, plan, new.id, who, 'status', jsonb_build_object('title', new.title, 'from', old.status, 'to', new.status));
      end if;
      if new.approver is not null and new.approver is distinct from old.approver and new.approver is distinct from who then
        insert into user_alerts (workspace_id, user_id, kind, title, href, actor) values (ws, new.approver, 'approve', new.title, '/campaigns/' || plan || '/pieces', who);
      end if;
    end if;
  elsif tg_table_name = 'campaign_plans' then
    if tg_op = 'INSERT' then
      insert into campaign_activity (workspace_id, plan_id, actor, what, detail) values (ws, plan, who, 'created', jsonb_build_object('title', new.name));
    elsif new.status is distinct from old.status then
      insert into campaign_activity (workspace_id, plan_id, actor, what, detail) values (ws, plan, who, 'status', jsonb_build_object('from', old.status, 'to', new.status));
    elsif new.name is distinct from old.name then
      insert into campaign_activity (workspace_id, plan_id, actor, what, detail) values (ws, plan, who, 'renamed', jsonb_build_object('from', old.name, 'to', new.name));
    elsif new.starts_on is distinct from old.starts_on or new.ends_on is distinct from old.ends_on then
      insert into campaign_activity (workspace_id, plan_id, actor, what, detail) values (ws, plan, who, 'dates', jsonb_build_object('starts_on', new.starts_on, 'ends_on', new.ends_on));
    end if;
  elsif tg_table_name = 'campaign_docs' then
    insert into campaign_activity (workspace_id, plan_id, actor, what, detail) values (ws, plan, who, 'doc_added', jsonb_build_object('title', new.title, 'doc', new.id));
  end if;
  return null;
end;
$$;
drop trigger if exists campaign_tasks_log on public.campaign_tasks;
create trigger campaign_tasks_log after insert or update or delete on public.campaign_tasks for each row execute function public.campaign_log();
drop trigger if exists campaign_items_log on public.campaign_items;
create trigger campaign_items_log after insert or update on public.campaign_items for each row execute function public.campaign_log();
drop trigger if exists campaign_plans_log on public.campaign_plans;
create trigger campaign_plans_log after insert or update on public.campaign_plans for each row execute function public.campaign_log();
drop trigger if exists campaign_docs_log on public.campaign_docs;
create trigger campaign_docs_log after insert on public.campaign_docs for each row execute function public.campaign_log();

-- A comment: written by the signed-in person (or Tia from the server), mentions only teammates, and alerts them.
create or replace function public.campaign_comment_in() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m uuid;
  href text;
  tname text;
begin
  new.author := auth.uid();
  select coalesce(array_agg(distinct x), '{}') into new.mentions
  from unnest(new.mentions) x where exists (select 1 from workspace_members w where w.workspace_id = new.workspace_id and w.user_id = x);
  href := '/campaigns/' || new.plan_id || case new.target when 'task' then '/task/' || new.target_id when 'doc' then '/doc/' || new.target_id when 'item' then '/pieces' else '' end;
  tname := case new.target
    when 'task' then (select text from campaign_tasks where id = new.target_id and plan_id = new.plan_id)
    when 'doc' then (select title from campaign_docs where id = new.target_id and plan_id = new.plan_id)
    when 'item' then (select title from campaign_items where id = new.target_id and plan_id = new.plan_id)
    else (select name from campaign_plans where id = new.plan_id and id = new.target_id) end;
  if tname is null then raise exception 'That isn''t in this campaign'; end if;
  foreach m in array new.mentions loop
    if m is distinct from new.author then
      insert into user_alerts (workspace_id, user_id, kind, title, href, actor) values (new.workspace_id, m, 'mention', tname, href, new.author);
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists campaign_comments_in on public.campaign_comments;
create trigger campaign_comments_in before insert on public.campaign_comments for each row execute function public.campaign_comment_in();

create or replace function public.campaign_comment_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into campaign_activity (workspace_id, plan_id, task_id, item_id, actor, what, detail)
  values (new.workspace_id, new.plan_id, case when new.target = 'task' then new.target_id end, case when new.target = 'item' then new.target_id end,
    new.author, 'commented', jsonb_build_object('target', new.target, 'id', new.target_id, 'text', left(new.text, 140)));
  return null;
end;
$$;
drop trigger if exists campaign_comments_log on public.campaign_comments;
create trigger campaign_comments_log after insert on public.campaign_comments for each row execute function public.campaign_comment_log();

-- Only the author changes or deletes their comment text; anyone on the team resolves.
create or replace function public.campaign_comment_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.author is distinct from auth.uid() and (new.text is distinct from old.text or new.mentions is distinct from old.mentions) then
    raise exception 'Only the person who wrote a comment can change it';
  end if;
  new.author := old.author; new.target := old.target; new.target_id := old.target_id; new.plan_id := old.plan_id;
  return new;
end;
$$;
drop trigger if exists campaign_comments_change on public.campaign_comments;
create trigger campaign_comments_change before update on public.campaign_comments for each row execute function public.campaign_comment_change();
create or replace function public.campaign_comment_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.author is distinct from auth.uid() then raise exception 'Only the person who wrote a comment can delete it'; end if;
  return old;
end;
$$;
drop trigger if exists campaign_comments_delete on public.campaign_comments;
create trigger campaign_comments_delete before delete on public.campaign_comments for each row execute function public.campaign_comment_delete();

-- Row security: members read and write their workspace's rows; activity is read-only; alerts are each person's own.
do $$
declare t text;
begin
  foreach t in array array['campaign_props', 'campaign_docs', 'campaign_comments', 'campaign_views'] loop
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
alter table public.campaign_activity enable row level security;
drop policy if exists "members read" on public.campaign_activity;
create policy "members read" on public.campaign_activity for select using (is_member(workspace_id));
revoke all on public.campaign_activity from anon;
grant select on public.campaign_activity to authenticated;
alter table public.user_alerts enable row level security;
drop policy if exists "own read" on public.user_alerts;
create policy "own read" on public.user_alerts for select using (user_id = auth.uid() and is_member(workspace_id));
drop policy if exists "own change" on public.user_alerts;
create policy "own change" on public.user_alerts for update using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.user_alerts from anon;
grant select, update (read_at) on public.user_alerts to authenticated;

-- Backfill from 216: status from done, Tia's tasks, the brief as a document, ranks in order.
update public.campaign_tasks set status = case when done then 'done' else 'todo' end where status = 'todo' and done;
update public.campaign_tasks set assignee = 'tia', who = '' where lower(btrim(who)) = 'tia' and assignee = '';
update public.campaign_tasks set labels = array[btrim(who)] where btrim(who) <> '' and labels = '{}';
update public.campaign_tasks t set rank = 'a' || lpad(r.n::text, 4, '0')
from (select id, row_number() over (partition by plan_id order by position, created_at) as n from public.campaign_tasks) r
where r.id = t.id and t.rank = 'a0';
update public.campaign_plans set doc = jsonb_build_object('type', 'doc', 'content', coalesce((
    select jsonb_agg(case when btrim(line) = '' then jsonb_build_object('type', 'paragraph')
      else jsonb_build_object('type', 'paragraph', 'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', line))) end order by n)
    from unnest(string_to_array(brief, E'\n')) with ordinality as l(line, n)), '[]'::jsonb))
where doc is null and brief <> '';

-- The ready-made views, made the first time someone looks.
create or replace function public.campaign_views_seed(p_ws uuid, p_scope text, p_plan uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_member(p_ws) then raise exception 'Not allowed'; end if;
  if exists (select 1 from campaign_views where workspace_id = p_ws and scope = p_scope and plan_id is not distinct from p_plan) then return; end if;
  if p_plan is not null and not exists (select 1 from campaign_plans where id = p_plan and workspace_id = p_ws) then raise exception 'Campaign not found'; end if;
  if p_scope = 'home' then
    insert into campaign_views (workspace_id, scope, name, kind, config, position, ready) values
      (p_ws, 'home', 'All campaigns', 'table', '{"group":"status"}', 'a1', 'all'),
      (p_ws, 'home', 'By status', 'board', '{"group":"status"}', 'a2', 'board'),
      (p_ws, 'home', 'Timeline', 'timeline', '{}', 'a3', 'timeline');
  elsif p_scope = 'tasks' then
    insert into campaign_views (workspace_id, scope, name, kind, config, position, ready) values
      (p_ws, 'tasks', 'My tasks', 'table', '{"filters":[{"field":"assignee","op":"is","value":"me"}],"group":"status"}', 'a1', 'mine'),
      (p_ws, 'tasks', 'Due this week', 'table', '{"filters":[{"field":"due","op":"within","value":"week"},{"field":"status","op":"not","value":"done"}],"sort":[{"field":"due","dir":"asc"}]}', 'a2', 'week'),
      (p_ws, 'tasks', 'Tia''s tasks', 'board', '{"filters":[{"field":"assignee","op":"is","value":"tia"}],"group":"status"}', 'a3', 'tia'),
      (p_ws, 'tasks', 'All tasks', 'table', '{"group":"campaign"}', 'a4', 'all');
  elsif p_scope = 'plan_tasks' then
    insert into campaign_views (workspace_id, scope, plan_id, name, kind, config, position) values
      (p_ws, 'plan_tasks', p_plan, 'Board', 'board', '{"group":"status"}', 'a1'),
      (p_ws, 'plan_tasks', p_plan, 'Table', 'table', '{}', 'a2'),
      (p_ws, 'plan_tasks', p_plan, 'Timeline', 'timeline', '{}', 'a3');
  elsif p_scope = 'plan_items' then
    insert into campaign_views (workspace_id, scope, plan_id, name, kind, config, position) values
      (p_ws, 'plan_items', p_plan, 'Table', 'table', '{"sort":[{"field":"goes_out","dir":"asc"}]}', 'a1'),
      (p_ws, 'plan_items', p_plan, 'Board', 'board', '{"group":"status"}', 'a2'),
      (p_ws, 'plan_items', p_plan, 'Calendar', 'calendar', '{}', 'a3');
  else
    raise exception 'Unknown view scope';
  end if;
end;
$$;

-- The home: every campaign (not templates) with what each row shows.
create or replace function public.campaigns_home(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'icon', p.icon, 'status', p.status, 'starts_on', p.starts_on, 'ends_on', p.ends_on,
      'owner_id', p.owner_id, 'goal', p.goal, 'goal_count', p.goal_count, 'tag', p.tag, 'channels', p.channels,
      'made_by', p.made_by, 'updated_at', p.updated_at, 'props', p.props,
      'starred', auth.uid() = any (p.starred_by),
      'items', (select count(*) from campaign_items i where i.plan_id = p.id),
      'open_tasks', (select count(*) from campaign_tasks t where t.plan_id = p.id and t.status <> 'done'),
      'late_tasks', (select count(*) from campaign_tasks t where t.plan_id = p.id and t.status <> 'done' and t.due < current_date),
      'next', (select jsonb_build_object('title', i.title, 'kind', i.kind, 'at', i.goes_out) from campaign_items i
        where i.plan_id = p.id and i.goes_out > now() and i.status not in ('done', 'failed') order by i.goes_out limit 1),
      'signups', case when p.tag = '' then 0 else (select count(*) from submissions x where x.workspace_id = p.workspace_id
        and not x.spam and not x.test and lower(btrim(x.hidden->>'utm_campaign')) = lower(p.tag)) end
    ) order by (auth.uid() = any (p.starred_by)) desc, p.updated_at desc), '[]'::jsonb)
  from campaign_plans p
  where p.workspace_id = p_ws and not p.is_template and (auth.uid() is null or is_member(p_ws));
$$;

-- Tasks for one campaign, or across every campaign, with the campaign's name and the piece's title.
create or replace function public.campaign_tasks_list(p_ws uuid, p_plan uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'plan_id', t.plan_id, 'plan_name', p.name, 'text', t.text, 'status', t.status, 'assignee', t.assignee,
      'starts_on', t.starts_on, 'due', t.due, 'priority', t.priority, 'labels', t.labels, 'item_id', t.item_id,
      'item_title', i.title, 'item_kind', i.kind, 'parent_id', t.parent_id, 'waits_on', t.waits_on, 'rank', t.rank,
      'rev', t.rev, 'made_by', t.made_by, 'done_at', t.done_at, 'updated_at', t.updated_at, 'tia_note', t.tia_note,
      'subtasks', (select count(*) from campaign_tasks s where s.parent_id = t.id),
      'subtasks_done', (select count(*) from campaign_tasks s where s.parent_id = t.id and s.status = 'done'),
      'comments', (select count(*) from campaign_comments c where c.target = 'task' and c.target_id = t.id)
    ) order by p.name, t.rank, t.created_at), '[]'::jsonb)
  from campaign_tasks t
  join campaign_plans p on p.id = t.plan_id
  left join campaign_items i on i.id = t.item_id
  where t.workspace_id = p_ws and not p.is_template and (p_plan is null or t.plan_id = p_plan)
    and (auth.uid() is null or is_member(p_ws));
$$;

-- One campaign's page: the campaign, its Needs you, and the counts on its tabs.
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
        from campaign_tasks t where t.plan_id = p.id and t.status not in ('done', 'review') and t.due < current_date), '[]'::jsonb)))
  from campaign_plans p
  where p.id = p_plan and p.workspace_id = p_ws and (auth.uid() is null or is_member(p_ws));
$$;

-- Star or unstar a campaign for yourself.
create or replace function public.campaign_star(p_plan uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update campaign_plans set starred_by = case when p_on then array(select distinct x from unnest(starred_by || auth.uid()) x) else array_remove(starred_by, auth.uid()) end
  where id = p_plan and is_member(workspace_id);
  if not found then raise exception 'Campaign not found'; end if;
end;
$$;

-- Approve a piece (only its approver, or anyone when it has none) or send it back with a note.
create or replace function public.campaign_item_approve(p_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i campaign_items;
begin
  select * into i from campaign_items where id = p_item and (auth.uid() is null or is_member(workspace_id));
  if not found then raise exception 'Piece not found'; end if;
  if i.approver is not null and auth.uid() is not null and i.approver <> auth.uid() then raise exception 'Only the approver can approve this'; end if;
  update campaign_items set approved_at = now(), approved_by = auth.uid(), status = case when status in ('idea', 'draft') then 'ready' else status end where id = p_item;
end;
$$;
create or replace function public.campaign_item_send_back(p_item uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare i campaign_items;
begin
  select * into i from campaign_items where id = p_item and (auth.uid() is null or is_member(workspace_id));
  if not found then raise exception 'Piece not found'; end if;
  update campaign_items set approved_at = null, approved_by = null, status = 'draft' where id = p_item;
  if btrim(coalesce(p_note, '')) <> '' then
    insert into campaign_comments (workspace_id, plan_id, target, target_id, text) values (i.workspace_id, i.plan_id, 'item', i.id, btrim(p_note));
  end if;
  insert into campaign_activity (workspace_id, plan_id, item_id, actor, what, detail) values (i.workspace_id, i.plan_id, i.id, auth.uid(), 'sent_back', jsonb_build_object('title', i.title));
end;
$$;

-- Save a campaign as a template: its properties, brief, docs, pieces (as ideas) and tasks (not done), with every
-- date kept as days from the start. Starting from a template lays the dates out from a new start.
create or replace function public.campaign_template_save(p_plan uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  src campaign_plans;
  t uuid;
  base date;
begin
  select * into src from campaign_plans where id = p_plan and (auth.uid() is null or is_member(workspace_id));
  if not found then raise exception 'Campaign not found'; end if;
  base := coalesce(src.starts_on, current_date);
  insert into campaign_plans (workspace_id, name, status, starts_on, ends_on, goal, goal_count, brief, doc, icon, cover, props, channels, audience, is_template, made_by, created_by)
  values (src.workspace_id, coalesce(nullif(btrim(p_name), ''), src.name), 'planning', base, src.ends_on, src.goal, src.goal_count, src.brief, src.doc, src.icon, src.cover, src.props, src.channels, src.audience, true, 'person', auth.uid())
  returning id into t;
  insert into campaign_items (plan_id, workspace_id, kind, app, title, channel, goes_out, status, note, made_by, position)
  select t, src.workspace_id, kind, app, title, channel, goes_out, 'idea', note, made_by, position from campaign_items where plan_id = p_plan;
  insert into campaign_docs (plan_id, workspace_id, title, icon, doc, body, position, made_by, created_by)
  select t, src.workspace_id, title, icon, doc, body, position, made_by, auth.uid() from campaign_docs where plan_id = p_plan;
  insert into campaign_tasks (plan_id, workspace_id, text, starts_on, due, priority, labels, assignee, rank, made_by)
  select t, src.workspace_id, text, starts_on, due, priority, labels, case when assignee = 'tia' then 'tia' else '' end, rank, made_by
  from campaign_tasks where plan_id = p_plan and parent_id is null;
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
  insert into campaign_items (plan_id, workspace_id, kind, app, title, channel, goes_out, status, note, made_by, position)
  select t, src.workspace_id, kind, app, title, channel, goes_out + make_interval(days => shift), 'idea', note, made_by, position from campaign_items where plan_id = p_template;
  insert into campaign_docs (plan_id, workspace_id, title, icon, doc, body, position, made_by, created_by)
  select t, src.workspace_id, title, icon, doc, body, position, made_by, auth.uid() from campaign_docs where plan_id = p_template;
  insert into campaign_tasks (plan_id, workspace_id, text, starts_on, due, priority, labels, assignee, rank, made_by)
  select t, src.workspace_id, text, starts_on + shift, due + shift, priority, labels, assignee, rank, made_by from campaign_tasks where plan_id = p_template;
  return t;
end;
$$;

-- Activity, 50 at a time, newest first.
create or replace function public.campaign_activity_list(p_ws uuid, p_plan uuid, p_task uuid default null, p_before bigint default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'actor', a.actor, 'what', a.what, 'detail', a.detail, 'task_id', a.task_id, 'item_id', a.item_id, 'at', a.created_at) order by a.id desc), '[]'::jsonb)
  from (select * from campaign_activity a where a.workspace_id = p_ws and a.plan_id = p_plan
    and (p_task is null or a.task_id = p_task) and (p_before is null or a.id < p_before)
    and (auth.uid() is null or is_member(p_ws)) order by a.id desc limit 50) a;
$$;

-- Alerts: your newest 30 and how many are unread; mark them read.
create or replace function public.alerts_list(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'unread', (select count(*) from user_alerts where user_id = auth.uid() and workspace_id = p_ws and read_at is null),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'title', a.title, 'href', a.href, 'actor', a.actor, 'read', a.read_at is not null, 'at', a.created_at) order by a.created_at desc)
      from (select * from user_alerts where user_id = auth.uid() and workspace_id = p_ws order by created_at desc limit 30) a), '[]'::jsonb))
  where auth.uid() is not null and is_member(p_ws);
$$;
create or replace function public.alerts_read(p_ws uuid, p_ids uuid[] default null) returns void
language sql security definer set search_path = public as $$
  update user_alerts set read_at = now() where user_id = auth.uid() and workspace_id = p_ws and read_at is null and (p_ids is null or id = any (p_ids));
$$;

-- For the alert email job: unread alerts older than 15 minutes that weren't emailed, grouped by person.
create or replace function public.alerts_to_email() returns jsonb
language sql security definer set search_path = public as $$
  with picked as (
    update user_alerts a set emailed_at = now()
    where a.id in (select id from user_alerts where emailed_at is null and read_at is null and created_at < now() - interval '15 minutes'
      and kind in ('mention', 'assigned', 'approve', 'review') order by created_at limit 500 for update skip locked)
    returning a.*)
  select coalesce(jsonb_agg(jsonb_build_object('user_id', g.user_id, 'workspace_id', g.workspace_id, 'email', u.email, 'alerts', g.alerts)), '[]'::jsonb)
  from (select user_id, workspace_id, jsonb_agg(jsonb_build_object('kind', kind, 'title', title, 'href', href) order by created_at) as alerts from picked group by 1, 2) g
  join auth.users u on u.id = g.user_id;
$$;

-- For Tia's daily check: running campaigns with late tasks.
create or replace function public.campaigns_late() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('workspace_id', p.workspace_id, 'plan_id', p.id, 'name', p.name, 'owner', coalesce(p.owner_id, p.created_by),
      'late', (select jsonb_agg(jsonb_build_object('id', t.id, 'text', t.text, 'assignee', t.assignee, 'due', t.due)) from campaign_tasks t where t.plan_id = p.id and t.status not in ('done', 'review') and t.due < current_date))), '[]'::jsonb)
  from campaign_plans p
  where p.status = 'running' and not p.is_template and exists (select 1 from campaign_tasks t where t.plan_id = p.id and t.status not in ('done', 'review') and t.due < current_date);
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'campaign_views_seed(uuid, text, uuid)', 'campaigns_home(uuid)', 'campaign_tasks_list(uuid, uuid)', 'campaign_page(uuid, uuid)',
    'campaign_star(uuid, boolean)', 'campaign_item_approve(uuid)', 'campaign_item_send_back(uuid, text)',
    'campaign_template_save(uuid, text)', 'campaign_from_template(uuid, date, text)', 'campaign_activity_list(uuid, uuid, uuid, bigint)',
    'alerts_list(uuid)', 'alerts_read(uuid, uuid[])'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  foreach f in array array['alerts_to_email()', 'campaigns_late()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['campaign_limits_219()', 'campaign_rev()', 'campaign_task_shape()', 'campaign_item_approval()', 'campaign_log()',
    'campaign_comment_in()', 'campaign_comment_log()', 'campaign_comment_change()', 'campaign_comment_delete()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
