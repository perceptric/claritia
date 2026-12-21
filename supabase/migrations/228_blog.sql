-- Blog (docs/blog-plan.md), in place of Landing pages: posts written with Tia and published to the team's own CMS.
--   blog_posts: one post a row. The body is the editor's JSON (Tiptap, like campaign docs); words are counted by the
--     server on each save. `rev` goes up by one on every save, and a save that names an older rev is refused, so two
--     people editing at once never write over each other. Once published, cms is the CMS it went to (a
--     site_connections kind), remote_id its id there, url its address and live whether it's live or a draft there.
--   site_connections (213) now holds Webflow, HubSpot and Ghost too, with `config` for what isn't secret: Webflow's
--     collection, HubSpot's blog, Shopify's blog and Ghost's site address. Keys stay sealed in `secret`.
-- Members read their workspace's posts; the server writes them after checking membership (src/lib/blog/server.ts).
-- Safe to run twice.

create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title text not null default '' check (length(title) <= 200),
  description text not null default '' check (length(description) <= 400),
  slug text not null default '' check (slug = '' or slug ~ '^[a-z0-9]([a-z0-9-]{0,78}[a-z0-9])?$'),
  tags text[] not null default '{}' check (cardinality(tags) <= 10),
  authors uuid[] not null default '{}' check (cardinality(authors) <= 10),
  publish_date date,
  body jsonb not null default '{"type":"doc","content":[]}' check (jsonb_typeof(body) = 'object' and length(body::text) <= 400000),
  words int not null default 0 check (words >= 0),
  rev int not null default 0 check (rev >= 0),
  cms text check (cms is null or cms in ('wordpress', 'shopify', 'webflow', 'hubspot', 'ghost')),
  remote_id text check (remote_id is null or length(remote_id) <= 200),
  url text check (url is null or length(url) <= 2000),
  live boolean not null default false,
  published_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists blog_posts_ws on public.blog_posts (workspace_id, updated_at desc);
create unique index if not exists blog_posts_slug on public.blog_posts (workspace_id, slug) where slug <> '';
alter table public.blog_posts enable row level security;
drop policy if exists "members read" on public.blog_posts;
create policy "members read" on public.blog_posts for select using (is_member(workspace_id));
revoke all on public.blog_posts from public, anon, authenticated;
grant select on public.blog_posts to authenticated;
grant all on public.blog_posts to service_role;

alter table public.site_connections drop constraint if exists site_connections_kind_check;
alter table public.site_connections add constraint site_connections_kind_check
  check (kind in ('wordpress', 'shopify', 'webflow', 'hubspot', 'ghost'));
alter table public.site_connections add column if not exists config jsonb not null default '{}'
  check (jsonb_typeof(config) = 'object' and length(config::text) <= 2000);
grant select (config) on public.site_connections to authenticated;
