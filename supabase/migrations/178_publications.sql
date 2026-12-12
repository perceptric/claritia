-- Newsletters, part N1 (docs/newsletter-plan.md): a publication is a topic people subscribe to, with a web address,
-- a description, a logo and its own group of issues on the email canvas.
--   publications: one row per topic that is a newsletter. Its issues are the broadcast emails sent on that topic; its
--   drafts sit in its email group. Each gets a list of its subscribers, kept in step with subscriptions by a trigger,
--   so "Added to list" starts its Welcome workflow (153) however someone subscribes: the archive, a form, the API.
--   Deleting a publication leaves the topic, its subscribers, the group and the list as they are.
--   Only the workspace owner changes publications, as with topics (039). Any member starts an issue.

create table if not exists public.publications (
  topic_id uuid primary key references public.topics (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$' and slug not in ('confirm', 'api', 'new')),
  description text not null default '' check (length(description) <= 500),
  logo_url text check (logo_url is null or (logo_url ~ '^https://' and length(logo_url) <= 1000)),
  archive_on boolean not null default true,
  double_opt_in boolean not null default false,
  group_id uuid references public.email_groups (id) on delete set null,
  list_id uuid references public.lists (id) on delete set null,
  welcome_workflow uuid references public.workflows (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists publications_ws on public.publications (workspace_id, created_at);
alter table public.publications enable row level security;
drop policy if exists "members read" on public.publications;
create policy "members read" on public.publications for select using (is_member(workspace_id));
revoke all on public.publications from anon;
revoke insert, update, delete on public.publications from authenticated;

-- Hidden issues stay out of the archive (N2).
alter table public.emails add column if not exists archive_hidden boolean not null default false;
create index if not exists emails_topic on public.emails (topic_id) where topic_id is not null;

-- A web address from a name: lowercase letters, digits and hyphens, made unique with -2, -3...
create or replace function public.publication_slug(p_name text, p_skip uuid default null) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  root text := left(btrim(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g'), '-'), 44);
  s text;
  n int := 1;
begin
  root := btrim(root, '-');
  if root = '' or root in ('confirm', 'api', 'new') then root := 'news'; end if;
  s := root;
  while exists (select 1 from publications where slug = s and topic_id is distinct from p_skip) loop
    n := n + 1;
    if n > 200 then raise exception 'Pick another web address'; end if;
    s := root || '-' || n;
  end loop;
  return s;
end;
$$;

-- Keeps each publication's list in step with who is subscribed: subscribe adds them (a 'list.joined' event, which
-- starts the Welcome workflow), unsubscribe takes them off. A repeat subscribe changes nothing.
create or replace function public.publication_list_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  l uuid;
begin
  select list_id into l from publications where topic_id = new.topic_id;
  if l is null then return new; end if;
  if new.status = 'subscribed' then
    insert into list_members (list_id, contact_id, workspace_id) values (l, new.contact_id, new.workspace_id)
    on conflict (list_id, contact_id) do nothing;
  else
    delete from list_members where list_id = l and contact_id = new.contact_id;
  end if;
  return new;
end;
$$;
drop trigger if exists subscriptions_publication_list on public.subscriptions;
create trigger subscriptions_publication_list after insert or update of status on public.subscriptions
for each row execute function public.publication_list_sync();

-- Make or change a publication. p_topic null makes a new topic; an existing topic that isn't one yet becomes one,
-- and its subscribers join its list. p_values: name, slug, description, logo_url, archive_on, double_opt_in,
-- welcome_workflow. Returns the topic id.
create or replace function public.publication_save(p_ws uuid, p_topic uuid, p_values jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  nm text := btrim(coalesce(v->>'name', ''));
  tid uuid := p_topic;
  p publications;
  s text;
  gid uuid;
  lid uuid;
  lname text;
  n int := 1;
  wf uuid := case when v->>'welcome_workflow' ~ '^[0-9a-f-]{36}$' then (v->>'welcome_workflow')::uuid end;
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can change newsletters'; end if;
  if length(nm) > 80 then raise exception 'Keep the name under 80 characters'; end if;
  if v ? 'description' and length(coalesce(v->>'description', '')) > 500 then raise exception 'Keep the description under 500 characters'; end if;
  if nullif(v->>'logo_url', '') is not null and (v->>'logo_url' !~ '^https://' or length(v->>'logo_url') > 1000) then
    raise exception 'Use a logo address that starts with https://';
  end if;
  if wf is not null and not exists (select 1 from workflows where id = wf and workspace_id = p_ws) then raise exception 'Workflow not found'; end if;

  if tid is not null then
    if not exists (select 1 from topics where id = tid and workspace_id = p_ws) then raise exception 'Newsletter not found'; end if;
    select * into p from publications where topic_id = tid;
  end if;

  -- A new one: its topic (new or given), group and list.
  if p.topic_id is null then
    if tid is null then
      if nm = '' then raise exception 'Name the newsletter'; end if;
      if (select count(*) from topics where workspace_id = p_ws) >= 50 then raise exception 'Up to 50 topics'; end if;
      if exists (select 1 from topics where workspace_id = p_ws and lower(name) = lower(nm)) then raise exception 'A topic has that name'; end if;
      insert into topics (workspace_id, name, default_on) values (p_ws, nm, false) returning id into tid;
    elsif nm <> '' then
      update topics set name = nm where id = tid;
    end if;
    select name into nm from topics where id = tid;
    s := case when nullif(v->>'slug', '') is null then publication_slug(nm) else lower(btrim(v->>'slug')) end;
    insert into email_groups (workspace_id, name, created_by) values (p_ws, nm, auth.uid()) returning id into gid;
    lname := left(nm, 68) || ' subscribers';
    while exists (select 1 from lists where workspace_id = p_ws and lower(name) = lower(lname)) loop
      n := n + 1;
      lname := left(nm, 64) || ' subscribers ' || n;
    end loop;
    insert into lists (workspace_id, name, created_by) values (p_ws, lname, auth.uid()) returning id into lid;
    begin
      insert into publications (topic_id, workspace_id, slug, description, logo_url, archive_on, double_opt_in, group_id, list_id, welcome_workflow)
      values (tid, p_ws, s, left(coalesce(v->>'description', ''), 500), nullif(v->>'logo_url', ''),
              coalesce((v->>'archive_on')::boolean, true), coalesce((v->>'double_opt_in')::boolean, false), gid, lid, wf);
    exception
      when unique_violation then raise exception 'That web address is taken';
      when check_violation then raise exception 'Use lowercase letters, numbers and hyphens for the web address';
    end;
    -- Someone already subscribed to an existing topic joins the list. Workflows only start on events after they go
    -- live, so this sends no welcome email.
    insert into list_members (list_id, contact_id, workspace_id)
    select lid, sub.contact_id, p_ws from subscriptions sub join contacts c on c.id = sub.contact_id and c.deleted_at is null
    where sub.topic_id = tid and sub.status = 'subscribed'
    on conflict (list_id, contact_id) do nothing;
    return tid;
  end if;

  -- A change.
  if nm <> '' then
    if exists (select 1 from topics where workspace_id = p_ws and lower(name) = lower(nm) and id <> tid) then raise exception 'A topic has that name'; end if;
    update topics set name = nm where id = tid;
    update email_groups set name = nm where id = p.group_id;
  end if;
  begin
    update publications set
      slug = case when nullif(v->>'slug', '') is null then slug else lower(btrim(v->>'slug')) end,
      description = case when v ? 'description' then left(coalesce(v->>'description', ''), 500) else description end,
      logo_url = case when v ? 'logo_url' then nullif(v->>'logo_url', '') else logo_url end,
      archive_on = coalesce((v->>'archive_on')::boolean, archive_on),
      double_opt_in = coalesce((v->>'double_opt_in')::boolean, double_opt_in),
      welcome_workflow = case when v ? 'welcome_workflow' then wf else welcome_workflow end
    where topic_id = tid;
  exception
    when unique_violation then raise exception 'That web address is taken';
    when check_violation then raise exception 'Use lowercase letters, numbers and hyphens for the web address';
  end;
  return tid;
end;
$$;

-- Stop being a newsletter: the topic, its subscribers, the group of issues and the list stay.
create or replace function public.publication_delete(p_topic uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(ws) then raise exception 'Only the workspace owner can change newsletters'; end if;
  delete from publications where topic_id = p_topic;
end;
$$;

-- A new issue: a draft in the publication's group, on its topic, so Send starts with its subscribers.
create or replace function public.publication_issue_new(p_topic uuid, p_doc jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  nm text;
  eid uuid;
  pos int;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  if p_doc is null or jsonb_typeof(p_doc) <> 'object' then raise exception 'The email is empty'; end if;
  if p.group_id is null or not exists (select 1 from email_groups where id = p.group_id) then
    insert into email_groups (workspace_id, name, created_by) values (p.workspace_id, (select name from topics where id = p_topic), auth.uid())
    returning id into p.group_id;
    update publications set group_id = p.group_id where topic_id = p_topic;
  end if;
  select 'Issue ' || (count(*) + 1) into nm from emails where workspace_id = p.workspace_id and kind = 'broadcast' and (topic_id = p_topic or group_id = p.group_id) and status <> 'archived';
  select coalesce(max(group_position) + 1, 0) into pos from emails where group_id = p.group_id;
  insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, created_by, group_id, group_position, topic_id)
  values (p.workspace_id, nm, 'broadcast', '', '', '', '', p_doc, 'draft', auth.uid(), p.group_id, pos, p_topic)
  returning id into eid;
  return eid;
end;
$$;

-- When an issue went out: its first sent message.
create or replace function public.issue_sent_at(p_email uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select min(sent_at) from email_messages where email_id = p_email and sent_at is not null;
$$;

-- The Newsletters page: each publication with its subscribers, issues and drafts.
create or replace function public.publications_overview(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'created_at')
    from (
      select jsonb_build_object(
        'topic_id', p.topic_id, 'name', t.name, 'slug', p.slug, 'description', p.description, 'logo_url', p.logo_url,
        'archive_on', p.archive_on, 'double_opt_in', p.double_opt_in, 'group_id', p.group_id, 'list_id', p.list_id,
        'welcome_workflow', p.welcome_workflow, 'welcome_status', (select status from workflows where id = p.welcome_workflow),
        'created_at', p.created_at,
        'subscribers', (select count(*) from subscriptions s join contacts c on c.id = s.contact_id and c.deleted_at is null
                        where s.topic_id = p.topic_id and s.status = 'subscribed'),
        'issues', (select count(*) from emails e where e.topic_id = p.topic_id and e.kind = 'broadcast'
                   and exists (select 1 from email_messages m where m.email_id = e.id and m.sent_at is not null)),
        'drafts', (select count(*) from emails e where e.group_id = p.group_id and e.kind = 'broadcast' and e.status = 'draft'),
        'last_issue_at', (select max(m.sent_at) from email_messages m join emails e on e.id = m.email_id
                          where e.topic_id = p.topic_id and e.kind = 'broadcast' and m.sent_at is not null)
      ) x
      from publications p join topics t on t.id = p.topic_id
      where p.workspace_id = p_ws
    ) q
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.publication_slug(text, uuid) from public, anon;
revoke execute on function public.publication_list_sync() from public, anon, authenticated;
revoke execute on function public.publication_save(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.publication_delete(uuid) from public, anon;
revoke execute on function public.publication_issue_new(uuid, jsonb) from public, anon;
revoke execute on function public.issue_sent_at(uuid) from public, anon;
revoke execute on function public.publications_overview(uuid) from public, anon;
grant execute on function public.publication_slug(text, uuid) to authenticated, service_role;
grant execute on function public.publication_save(uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.publication_delete(uuid) to authenticated, service_role;
grant execute on function public.publication_issue_new(uuid, jsonb) to authenticated, service_role;
grant execute on function public.issue_sent_at(uuid) to authenticated, service_role;
grant execute on function public.publications_overview(uuid) to authenticated, service_role;
