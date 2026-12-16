-- Landing pages on your own site (docs/landing-sites-plan.md sections 1 to 3). A page is published to one place:
--   claritia   app.tryclaritia.com/l/<slug> only (every live page keeps that address; target_url says so)
--   domain     the workspace's link domain, go.acme.com/<slug> (118)
--   path       a path on the team's own site, acme.com/spring, through their Cloudflare, Vercel, Netlify or Next.js
--              rewrite of /l/<slug>/html
--   wordpress  a real WordPress page, made and updated through its REST API (remote_id is the page's id)
--   shopify    a real Shopify page, made and updated through the Admin API (remote_id is the page's gid)
--   embed      an iframe on any page (target_url is the page it's embedded on, if the team gave it)
-- target_url is written without https://, host lower-case, no query and no trailing slash: go.acme.com/webinar.
-- target_checked_at, target_ok and target_error are the last Check (the server fetched the address and looked for the
-- page's <meta name="claritia-page">); only the server writes them.
--
-- site_connections: a workspace's WordPress site (an Application Password) and Shopify store (an Admin API token),
-- sealed with src/lib/seal.ts. Members read every column but secret (column grants, so even `select *` is refused);
-- the server writes them after checking the keys.
--
-- The sign-up trigger (197) keeps its rule (the fill's page is /l/<slug> on any host) and adds two: the fill's page,
-- as host and path, is the page's target_url (domain, path, WordPress, Shopify; a fill inside an embed is on
-- /l/<slug> already), or it is <the workspace's active link domain>/<slug>, since every live page answers there.

alter table public.landing_pages add column if not exists target text not null default 'claritia';
alter table public.landing_pages add column if not exists target_url text;
alter table public.landing_pages add column if not exists remote_id text;
alter table public.landing_pages add column if not exists target_checked_at timestamptz;
alter table public.landing_pages add column if not exists target_ok boolean;
alter table public.landing_pages add column if not exists target_error text;
alter table public.landing_pages drop constraint if exists landing_pages_target_check;
alter table public.landing_pages add constraint landing_pages_target_check
  check (target in ('claritia', 'domain', 'path', 'wordpress', 'shopify', 'embed'));
alter table public.landing_pages drop constraint if exists landing_pages_target_url_check;
alter table public.landing_pages add constraint landing_pages_target_url_check check (target_url is null or length(target_url) between 4 and 500);
alter table public.landing_pages drop constraint if exists landing_pages_remote_id_check;
alter table public.landing_pages add constraint landing_pages_remote_id_check check (remote_id is null or length(remote_id) between 1 and 200);
alter table public.landing_pages drop constraint if exists landing_pages_target_error_check;
alter table public.landing_pages add constraint landing_pages_target_error_check check (target_error is null or length(target_error) <= 300);
-- One page at an address in a workspace, so a fill there is one page's sign-up. An embed's address is only where it
-- shows (several pages may share it), so it's left out.
create unique index if not exists landing_pages_target_url on public.landing_pages (workspace_id, target_url)
  where target_url is not null and target in ('domain', 'path', 'wordpress', 'shopify');

-- An address as host and path: no scheme, query, fragment or trailing slash, the host lower-case. Null when there's
-- no host with a dot, or it's over 500 characters.
--   'HTTPS://Acme.com/Spring/?utm_source=x#top' → 'acme.com/Spring'
--   'go.acme.com'                               → 'go.acme.com'
--   'localhost/x', 'not a url'                  → null
create or replace function public.landing_page_clean_url(p_url text) returns text
language plpgsql immutable set search_path = public as $$
declare
  s text := trim(coalesce(p_url, ''));
  host text;
  path text;
begin
  -- A scheme: 'https://a.com' matches; 'a.com' doesn't. https://regex101.com/?regex=%5E%5Ba-z%5D%5Ba-z0-9%2B.-%5D*%3A%2F%2F&testString=https%3A%2F%2Fa.com
  s := regexp_replace(s, '^[a-z][a-z0-9+.-]*://', '', 'i');
  -- The query and fragment: '?a=1#b' in 'a.com/x?a=1#b' matches; 'a.com/x' has none. https://regex101.com/?regex=%5B%3F%23%5D.*%24&testString=a.com%2Fx%3Fa%3D1%23b
  s := regexp_replace(s, '[?#].*$', '');
  host := lower(split_part(s, '/', 1));
  path := substr(s, length(split_part(s, '/', 1)) + 1);
  -- Trailing dots and slashes: 'a.com.' and '/x//' match; 'a.com' and '/x' don't. https://regex101.com/?regex=%5C.%24&testString=a.com.
  host := regexp_replace(host, '\.$', '');
  -- https://regex101.com/?regex=%2F%2B%24&testString=%2Fx%2F%2F
  path := regexp_replace(path, '/+$', '');
  -- A host name: 'go.acme.com' matches; 'localhost', 'a.com:8080' and 'a..com' don't.
  -- https://regex101.com/?regex=%5E(%5Ba-z0-9%5D(%5Ba-z0-9-%5D%7B0%2C61%7D%5Ba-z0-9%5D)%3F%5C.)%2B%5Ba-z%5D%7B2%2C63%7D%24&testString=go.acme.com
  if length(host) > 253 or host !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' then return null; end if;
  -- No spaces or angle brackets in the path: '/spring-sale' matches; '/a b' and '/<x>' don't.
  -- https://regex101.com/?regex=%5E%5B%5E%5Cs%3C%3E%22%5D*%24&testString=%2Fspring-sale
  if path !~ '^[^\s<>"]*$' then return null; end if;
  if length(host || path) > 500 then return null; end if;
  return host || path;
end;
$$;

-- Where a page lives (member). p_url is cleaned (landing_page_clean_url); only WordPress and Shopify keep a remote
-- id. The server passes app.tryclaritia.com/l/<slug> for the claritia target. A new place or address clears the last Check. Returns the page's
-- target fields.
create or replace function public.landing_page_set_target(p_id uuid, p_target text, p_url text, p_remote text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p landing_pages;
  t text := lower(trim(coalesce(p_target, '')));
  raw text := trim(coalesce(p_url, ''));
  u text;
  r text := nullif(trim(coalesce(p_remote, '')), '');
  moved boolean;
begin
  select * into p from landing_pages where id = p_id for update;
  if p.id is null or not is_member(p.workspace_id) then raise exception 'Page not found'; end if;
  if t not in ('claritia', 'domain', 'path', 'wordpress', 'shopify', 'embed') then raise exception 'Pick where the page lives.'; end if;
  if raw <> '' then
    u := landing_page_clean_url(raw);
    if u is null then raise exception 'Enter the page''s address, like acme.com/spring.'; end if;
  end if;
  if t in ('domain', 'path', 'wordpress', 'shopify') and u is null then raise exception 'Enter the page''s address, like acme.com/spring.'; end if;
  if t not in ('wordpress', 'shopify') then r := null; end if;
  if r is not null and length(r) > 200 then raise exception 'That page id is too long.'; end if;
  if u is not null and t in ('domain', 'path', 'wordpress', 'shopify') and exists (
    select 1 from landing_pages o where o.workspace_id = p.workspace_id and o.id <> p.id and o.target_url = u
      and o.target in ('domain', 'path', 'wordpress', 'shopify')) then
    raise exception 'Another page already lives at that address.';
  end if;
  moved := p.target is distinct from t or p.target_url is distinct from u;
  update landing_pages set
    target = t,
    target_url = u,
    remote_id = r,
    target_checked_at = case when moved then null else target_checked_at end,
    target_ok = case when moved then null else target_ok end,
    target_error = case when moved then null else target_error end
  where id = p_id
  returning * into p;
  return jsonb_build_object('id', p.id, 'target', p.target, 'target_url', p.target_url, 'remote_id', p.remote_id,
    'target_checked_at', p.target_checked_at, 'target_ok', p.target_ok, 'target_error', p.target_error);
end;
$$;

create table if not exists public.site_connections (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('wordpress', 'shopify')),
  -- acme.com or acme.com/blog for WordPress (no scheme: always https), x.myshopify.com for Shopify.
  site text not null check (length(site) between 4 and 300),
  username text check (username is null or length(username) between 1 and 200),
  -- src/lib/seal.ts: v1:<iv>:<tag>:<ciphertext>.
  secret text not null check (secret like 'v1:%' and length(secret) <= 4000),
  created_at timestamptz not null default now(),
  primary key (workspace_id, kind)
);
alter table public.site_connections enable row level security;
drop policy if exists "members read" on public.site_connections;
create policy "members read" on public.site_connections for select using (is_member(workspace_id));
revoke all on public.site_connections from public, anon, authenticated;
-- Every column but secret: a member's `select secret` (or `select *`) is refused.
grant select (workspace_id, kind, site, username, created_at) on public.site_connections to authenticated;
grant all on public.site_connections to service_role;

-- 197's rule, plus the page's own address and its address on the workspace's link domain (see the top of this file).
create or replace function public.landing_page_signup() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s text;
  here text;
  pid uuid;
  n int;
begin
  if new.test or new.spam or new.form_id is null then return null; end if;
  if tg_op = 'UPDATE' and not old.spam then return null; end if;
  if coalesce(new.hidden->>'page', '') = '' then return null; end if;
  begin
    -- /l/<slug> on any host: 'https://a.com/l/spring?x=1' matches (spring); 'https://a.com/l/spring-x/more' doesn't.
    -- https://regex101.com/?regex=%5Ehttps%3F%3A%2F%2F%5B%5E%2F%3F%23%5D%2B%2Fl%2F(%5Ba-z0-9-%5D%7B3%2C60%7D)%2F%3F(%3F%3A%5B%3F%23%5D%7C%24)&testString=https%3A%2F%2Fa.com%2Fl%2Fspring%3Fx%3D1
    s := substring(new.hidden->>'page' from '^https?://[^/?#]+/l/([a-z0-9-]{3,60})/?(?:[?#]|$)');
    here := landing_page_clean_url(new.hidden->>'page');
    if s is null and here is null then return null; end if;
    select p.id into pid from landing_pages p
    where p.workspace_id = new.workspace_id and p.status = 'live'
      and (p.slug = s
        or (here is not null and p.target in ('domain', 'path', 'wordpress', 'shopify') and p.target_url = here)
        or (here is not null and exists (select 1 from link_domains d where d.workspace_id = p.workspace_id and d.status = 'active'
                                         and d.hostname || '/' || p.slug = here)))
      and exists (select 1 from jsonb_array_elements(coalesce(p.published->'blocks', '[]')) x
                  where x->>'type' = 'form' and x->>'formId' = new.form_id::text)
    order by (p.slug = s) desc nulls last, p.published_at desc nulls last
    limit 1;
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

-- The live page with this address in the workspace whose link name (booking_slug) is p_ws, for <link domain>/<slug>
-- (src/app/lp). Null for any other page. Server only.
create or replace function public.landing_page_on_host(p_ws text, p_slug text) returns text
language sql stable security definer set search_path = public as $$
  select p.slug from landing_pages p join workspaces w on w.id = p.workspace_id
  where w.booking_slug = lower(coalesce(p_ws, '')) and p.slug = lower(coalesce(p_slug, '')) and p.status = 'live';
$$;

-- 197's public answer, plus where the page lives (target, target_url), for the plain copy's canonical address.
create or replace function public.landing_page_public(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug,
    'team', w.name,
    'doc', p.published,
    'target', p.target,
    'target_url', p.target_url,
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

revoke execute on function public.landing_page_clean_url(text) from public, anon;
grant execute on function public.landing_page_clean_url(text) to authenticated, service_role;
revoke execute on function public.landing_page_set_target(uuid, text, text, text) from public, anon;
grant execute on function public.landing_page_set_target(uuid, text, text, text) to authenticated, service_role;
revoke execute on function public.landing_page_on_host(text, text) from public, anon, authenticated;
grant execute on function public.landing_page_on_host(text, text) to service_role;
revoke execute on function public.landing_page_signup() from public, anon, authenticated;
revoke execute on function public.landing_page_public(text) from public;
grant execute on function public.landing_page_public(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
