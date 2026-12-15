-- Landing pages (docs/conversion-layout-plan.md Part 5): a page made of blocks (hero, text, picture, three points,
-- quote, form, booking, button, footer; src/lib/pages/blocks.ts), published at /l/<slug>.
--   landing_pages: the blocks being edited (doc), the copy the public sees (published), Draft or Live, and the
--     page's visits and sign-ups. The address is unique across every workspace, since every page lives at /l/<slug>.
--   landing_page_visitors: who opened a page today, as a one-way hash the server makes, so a reload counts once.
--     Rows from before yesterday go on the page's next visit.
-- Members read their workspace's pages and write them through landing_page_save, _publish and _delete, which check
-- membership. landing_page_public and landing_page_visit serve the public page (anon may call them) and only see
-- Live pages. A form fill on a Live page is a sign-up (the trigger on submissions): the fill's page address is
-- /l/<slug> and its form is on that page's published copy. Spam, tests and repeats don't count; a fill let out of
-- Spam counts then, and each fill counts once (landing_page_signups). The count never stops a fill from being saved.

create table if not exists public.landing_pages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),
  doc jsonb not null default '{"v":1,"blocks":[]}' check (jsonb_typeof(doc) = 'object' and length(doc::text) <= 200000),
  published jsonb check (published is null or (jsonb_typeof(published) = 'object' and length(published::text) <= 200000)),
  status text not null default 'draft' check (status in ('draft', 'live')),
  visits int not null default 0 check (visits >= 0),
  signups int not null default 0 check (signups >= 0),
  published_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists landing_pages_ws on public.landing_pages (workspace_id, updated_at desc);
alter table public.landing_pages enable row level security;
drop policy if exists "members read" on public.landing_pages;
create policy "members read" on public.landing_pages for select
  using (workspace_id = any ((select public.my_workspaces())::uuid[]));
revoke all on public.landing_pages from anon;
revoke insert, update, delete on public.landing_pages from authenticated;
grant select on public.landing_pages to authenticated;

create table if not exists public.landing_page_visitors (
  page_id uuid not null references public.landing_pages (id) on delete cascade,
  day date not null,
  visitor text not null check (visitor ~ '^[0-9a-f]{16,64}$'),
  primary key (page_id, day, visitor)
);
alter table public.landing_page_visitors enable row level security;
revoke all on public.landing_page_visitors from anon, authenticated;

-- Each fill counted as a page's sign-up, so a fill counts once however often it goes in and out of Spam.
create table if not exists public.landing_page_signups (
  page_id uuid not null references public.landing_pages (id) on delete cascade,
  submission_id uuid not null references public.submissions (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (page_id, submission_id)
);
create index if not exists landing_page_signups_submission on public.landing_page_signups (submission_id);
alter table public.landing_page_signups enable row level security;
revoke all on public.landing_page_signups from anon, authenticated;

-- Save a page (member). A new page with no address gets one made from its name, with -2, -3 and on when taken; an
-- update with no address keeps its own. Returns { id, slug, updated_at }.
create or replace function public.landing_page_save(p_ws uuid, p_id uuid, p_name text, p_slug text, p_doc jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  nm text := left(trim(coalesce(p_name, '')), 120);
  s text := lower(trim(coalesce(p_slug, '')));
  base text;
  i int := 1;
  pid uuid;
  at timestamptz;
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Page not found'; end if;
  if nm = '' then raise exception 'Name the page.'; end if;
  if p_doc is null or jsonb_typeof(p_doc) <> 'object' or jsonb_typeof(p_doc->'blocks') is distinct from 'array' then
    raise exception 'This page can''t be saved. Reload and try again.';
  end if;
  if jsonb_array_length(p_doc->'blocks') > 60 then raise exception 'A page holds up to 60 blocks.'; end if;
  if s = '' and p_id is not null then
    select slug into s from landing_pages where id = p_id and workspace_id = p_ws;
    if s is null then raise exception 'Page not found'; end if;
  end if;
  if s = '' then
    base := left(trim(both '-' from regexp_replace(lower(nm), '[^a-z0-9]+', '-', 'g')), 50);
    if length(base) < 3 then base := 'page-' || substr(md5(gen_random_uuid()::text), 1, 6); end if;
    s := base;
    loop
      perform pg_advisory_xact_lock(hashtextextended('landing-slug:' || s, 0));
      exit when not exists (select 1 from landing_pages where slug = s);
      i := i + 1;
      s := base || '-' || i;
    end loop;
  end if;
  if s !~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$' then
    raise exception 'Use 3 to 60 lowercase letters, numbers and dashes for the address.';
  end if;
  if exists (select 1 from landing_pages where slug = s and id is distinct from p_id) then
    raise exception 'That address is taken. Try another.';
  end if;
  begin
    if p_id is null then
      if (select count(*) from landing_pages where workspace_id = p_ws) >= 200 then raise exception 'A workspace holds up to 200 pages.'; end if;
      insert into landing_pages (workspace_id, name, slug, doc, created_by)
      values (p_ws, nm, s, p_doc, auth.uid())
      returning id, updated_at into pid, at;
    else
      update landing_pages set name = nm, slug = s, doc = p_doc, updated_at = now()
      where id = p_id and workspace_id = p_ws
      returning id, updated_at into pid, at;
      if pid is null then raise exception 'Page not found'; end if;
    end if;
  exception when unique_violation then
    raise exception 'That address is taken. Try another.';
  end;
  return jsonb_build_object('id', pid, 'slug', s, 'updated_at', at);
end;
$$;

-- Publish (the page as it is now becomes the public copy) or unpublish (the public page goes away; the copy is kept).
-- Every form and meeting on the page must be the workspace's own. A page with a booking block gets the workspace's
-- booking address now, so its links work at once.
create or replace function public.landing_page_publish(p_id uuid, p_live boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p landing_pages;
  b jsonb;
begin
  select * into p from landing_pages where id = p_id for update;
  if p.id is null or not is_member(p.workspace_id) then raise exception 'Page not found'; end if;
  if not coalesce(p_live, false) then
    update landing_pages set status = 'draft' where id = p_id;
    return jsonb_build_object('status', 'draft', 'published_at', p.published_at);
  end if;
  b := coalesce(p.doc->'blocks', '[]');
  if jsonb_typeof(b) <> 'array' or jsonb_array_length(b) = 0 then raise exception 'Add a block before you publish.'; end if;
  if exists (select 1 from jsonb_array_elements(b) x where x->>'type' = 'form'
             and not exists (select 1 from forms f where f.id::text = x->>'formId' and f.workspace_id = p.workspace_id)) then
    raise exception 'Pick a form for each form block.';
  end if;
  if exists (select 1 from jsonb_array_elements(b) x where x->>'type' = 'booking'
             and not exists (select 1 from meeting_types t where t.id::text = x->>'meetingTypeId' and t.workspace_id = p.workspace_id)) then
    raise exception 'Pick a meeting for each booking block.';
  end if;
  if exists (select 1 from jsonb_array_elements(b) x where x->>'type' = 'booking') then
    perform booking_slug_ensure(p.workspace_id);
  end if;
  update landing_pages set status = 'live', published = p.doc, published_at = now() where id = p_id;
  return jsonb_build_object('status', 'live', 'published_at', now());
end;
$$;

create or replace function public.landing_page_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
begin
  select workspace_id into ws from landing_pages where id = p_id;
  if ws is null or not is_member(ws) then raise exception 'Page not found'; end if;
  delete from landing_pages where id = p_id;
end;
$$;

-- What the public page draws: the published copy of a Live page, the live forms on it (built in Claritia), and the booking address of
-- each meeting on it (the workspace's booking name and the meeting's). Null for a missing or draft page.
create or replace function public.landing_page_public(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug,
    'team', w.name,
    'doc', p.published,
    'forms', coalesce((
      select jsonb_agg(f.id) from forms f
      where f.workspace_id = p.workspace_id and f.status = 'live' and f.kind = 'built'
        and f.id::text in (select x->>'formId' from jsonb_array_elements(p.published->'blocks') x where x->>'type' = 'form')), '[]'::jsonb),
    'booking', w.booking_slug,
    'meetings', coalesce((
      select jsonb_object_agg(t.id, t.slug) from meeting_types t
      where t.workspace_id = p.workspace_id and t.active
        and t.id::text in (select x->>'meetingTypeId' from jsonb_array_elements(p.published->'blocks') x where x->>'type' = 'booking')), '{}'::jsonb))
  from landing_pages p join workspaces w on w.id = p.workspace_id
  where p.slug = lower(coalesce(p_slug, '')) and p.status = 'live' and jsonb_typeof(p.published->'blocks') = 'array';
$$;

-- Count a visit to a Live page, once per visitor a day. p_visitor is a hash the server makes from the visitor's
-- address, browser and the day; nothing that names a person is kept. True when it counted.
create or replace function public.landing_page_visit(p_slug text, p_visitor text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
  n int;
begin
  if p_visitor is null or p_visitor !~ '^[0-9a-f]{16,64}$' then return false; end if;
  select id into pid from landing_pages where slug = lower(coalesce(p_slug, '')) and status = 'live';
  if pid is null then return false; end if;
  insert into landing_page_visitors (page_id, day, visitor) values (pid, current_date, p_visitor) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  delete from landing_page_visitors where page_id = pid and day < current_date - 1;
  update landing_pages set visits = visits + 1 where id = pid;
  return true;
end;
$$;

-- A fill from a landing page is a sign-up: the page address the form saw (hidden.page, src/lib/forms/submit.ts) is
-- /l/<slug> on any host, the page is Live in the same workspace, and the fill's form is on its published copy.
create or replace function public.landing_page_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s text;
  pid uuid;
  n int;
begin
  if new.test or new.spam or new.form_id is null then return null; end if;
  if tg_op = 'UPDATE' and not old.spam then return null; end if;
  s := substring(coalesce(new.hidden->>'page', '') from '^https?://[^/?#]+/l/([a-z0-9-]{3,60})/?(?:[?#]|$)');
  if s is null then return null; end if;
  begin
    select p.id into pid from landing_pages p
    where p.slug = s and p.workspace_id = new.workspace_id and p.status = 'live'
      and exists (select 1 from jsonb_array_elements(coalesce(p.published->'blocks', '[]')) x
                  where x->>'type' = 'form' and x->>'formId' = new.form_id::text);
    if pid is null then return null; end if;
    insert into landing_page_signups (page_id, submission_id) values (pid, new.id) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then update landing_pages set signups = signups + 1 where id = pid; end if;
  exception when others then
    raise warning 'landing_page_signup: %', sqlerrm;
  end;
  return null;
end;
$$;
drop trigger if exists landing_page_signup on public.submissions;
create trigger landing_page_signup after insert or update of spam on public.submissions
  for each row execute function public.landing_page_signup();

revoke execute on function public.landing_page_save(uuid, uuid, text, text, jsonb) from public, anon;
revoke execute on function public.landing_page_publish(uuid, boolean) from public, anon;
revoke execute on function public.landing_page_delete(uuid) from public, anon;
grant execute on function public.landing_page_save(uuid, uuid, text, text, jsonb) to authenticated, service_role;
grant execute on function public.landing_page_publish(uuid, boolean) to authenticated, service_role;
grant execute on function public.landing_page_delete(uuid) to authenticated, service_role;
revoke execute on function public.landing_page_public(text) from public;
revoke execute on function public.landing_page_visit(text, text) from public;
grant execute on function public.landing_page_public(text) to anon, authenticated, service_role;
grant execute on function public.landing_page_visit(text, text) to anon, authenticated, service_role;
revoke execute on function public.landing_page_signup() from public, anon, authenticated;
