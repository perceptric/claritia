-- Things the app makes by itself are made once, however many tabs open together.
--
-- Signing in with an email link opens a second tab, and the first one signs in too. Both call app_start, which looked for
-- a workspace, found none, and made one: some people started with two or three, all with the same name. Looking first and
-- then making can't hold when two calls run at once, so the rule moves into the table:
--
--   starter_for   whose first workspace this is. Unique, so a person can never have a second one, whatever the code does.
--                 Only first sign-in sets it; workspaces joined, claimed or made any other way leave it empty.
--
-- Campaigns' ready-made views and the Meetings folder are made on first open in the same way. People can name their own
-- alike, so those can't be a rule of the table: the calls take turns.
--
-- Workspaces made twice before this stay as they are. Some may hold work.

alter table public.workspaces add column if not exists starter_for uuid references auth.users (id) on delete set null;
create unique index if not exists workspaces_starter_for on public.workspaces (starter_for);

-- As before (133), with the first workspace made once.
create or replace function public.ensure_workspace() returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  v_email text;
  inv record;
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  select u.email into v_email from auth.users u where u.id = auth.uid();
  for inv in select * from invites i where lower(i.email) = lower(v_email) and i.accepted_at is null and i.expires_at > now() order by i.created_at loop
    insert into workspace_members (workspace_id, user_id, role) values (inv.workspace_id, auth.uid(), 'member') on conflict do nothing;
    update invites set accepted_at = now() where id = inv.id;
  end loop;
  select workspace_id into ws from workspace_members where user_id = auth.uid() order by created_at limit 1;
  if ws is not null then
    return ws;
  end if;
  -- A first workspace they've since left stops counting as theirs.
  update workspaces w set starter_for = null
  where w.starter_for = auth.uid() and not exists (select 1 from workspace_members m where m.workspace_id = w.id and m.user_id = auth.uid());
  -- Two tabs signing in together both get here. The second waits on the index for the first, makes nothing, and reads
  -- the first one's workspace.
  insert into workspaces (name, named, starter_for)
  values (coalesce(nullif(split_part(coalesce(v_email, ''), '@', 1), ''), 'My') || '''s workspace', false, auth.uid())
  on conflict (starter_for) do nothing
  returning id into ws;
  if ws is null then
    select workspace_id into ws from workspace_members where user_id = auth.uid() order by created_at limit 1;
    if ws is null then raise exception 'Could not open your workspace. Try again.'; end if;
    return ws;
  end if;
  insert into workspace_members (workspace_id, user_id, role) values (ws, auth.uid(), 'owner');
  return ws;
end;
$$;

-- As before (219), one at a time.
create or replace function public.campaign_views_seed(p_ws uuid, p_scope text, p_plan uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_member(p_ws) then raise exception 'Not allowed'; end if;
  -- One at a time: two tabs opening Campaigns together each added the views.
  perform pg_advisory_xact_lock(hashtextextended('campaign_views_seed:' || p_ws || ':' || p_scope || ':' || coalesce(p_plan::text, ''), 0));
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

-- As before (218), one at a time.
create or replace function public.meeting_folder(p_ws uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  fid uuid;
begin
  -- One at a time: two calls together each made the folder.
  perform pg_advisory_xact_lock(hashtextextended('meeting_folder:' || p_ws, 0));
  select id into fid from workflow_folders where workspace_id = p_ws and name = 'Meetings' order by position limit 1;
  if fid is null then
    update workflow_folders set position = position + 1 where workspace_id = p_ws;
    insert into workflow_folders (workspace_id, name, position) values (p_ws, 'Meetings', 0) returning id into fid;
  end if;
  return fid;
end;
$$;

notify pgrst, 'reload schema';
