-- Newsletters v4, stage K-D (docs/transactional-newsletter-v4-plan.md K11 and K12, docs/v4-kd.md): signup forms and
-- the newsletter's website.
--   Signup forms: a newsletter's own forms in four shapes (inline, modal, slide-in, sticky bar), with their fields,
--   a hidden tag, what happens after joining (a message, a page, a download) and a count of views and joins per day.
--   A download is a file in the private newsletter-files bucket, handed out through a signed address that lasts 7 days.
--   The website: a theme, colors, a font pair, Custom CSS (Pro), a cover, a menu of up to 5 links, up to 3 pages, up
--   to 20 categories (3 per post), a featured post, SEO per post with the old addresses kept, a custom domain checked
--   by DNS and served through Caddy's on-demand certificates, and visits counted by day, referrer and UTM tags.
-- Safe to run twice.

-- The website's look -----------------------------------------------------------------------------------------------

alter table public.publications add column if not exists theme text not null default 'letter'
  check (theme in ('letter', 'magazine', 'minimal', 'studio', 'notebook'));
alter table public.publications add column if not exists colors jsonb not null default '{}'
  check (jsonb_typeof(colors) = 'object' and length(colors::text) <= 400);
alter table public.publications add column if not exists fonts text not null default 'clean'
  check (fonts in ('clean', 'classic', 'warm', 'editorial', 'bookish', 'news', 'modern', 'tech', 'code', 'friendly', 'literary', 'studio'));
alter table public.publications add column if not exists css text not null default '' check (length(css) <= 20480);
alter table public.publications add column if not exists menu jsonb not null default '[]'
  check (jsonb_typeof(menu) = 'array' and jsonb_array_length(menu) <= 5 and length(menu::text) <= 4000);
alter table public.publications add column if not exists cover_url text
  check (cover_url is null or (cover_url ~ '^https://' and length(cover_url) <= 2000));
alter table public.publications add column if not exists domain text
  check (domain is null or (length(domain) <= 253 and domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'));
alter table public.publications add column if not exists domain_status text not null default 'none'
  check (domain_status in ('none', 'pending', 'verified', 'failed'));
alter table public.publications add column if not exists domain_added_at timestamptz;
alter table public.publications add column if not exists domain_checked_at timestamptz;
alter table public.publications add column if not exists featured_email_id uuid references public.emails (id) on delete set null;
create unique index if not exists publications_domain on public.publications (domain) where domain is not null;

-- Posts: SEO (title, slug, description, image), the old slugs, and Subscribers only.
alter table public.posts add column if not exists seo jsonb not null default '{}'
  check (jsonb_typeof(seo) = 'object' and length(seo::text) <= 3000);
alter table public.posts add column if not exists slug_history text[] not null default '{}' check (cardinality(slug_history) <= 50);
alter table public.posts drop constraint if exists posts_web_read_check;
alter table public.posts add constraint posts_web_read_check check (web_read in ('everyone', 'subscribers', 'paid'));

-- Pages: About, Sponsor us, Start here. Written in the writer (doc is an email doc), up to 3 a newsletter.
create table if not exists public.publication_pages (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'),
  title text not null check (length(title) between 1 and 120),
  doc jsonb not null default '{}' check (jsonb_typeof(doc) = 'object' and length(doc::text) <= 200000),
  seo jsonb not null default '{}' check (jsonb_typeof(seo) = 'object' and length(seo::text) <= 3000),
  position int not null default 0,
  rev int not null default 0,
  updated_at timestamptz not null default now(),
  unique (topic_id, slug)
);
alter table public.publication_pages enable row level security;
drop policy if exists "members read" on public.publication_pages;
create policy "members read" on public.publication_pages for select using (is_member(workspace_id));
revoke all on public.publication_pages from anon;
revoke insert, update, delete on public.publication_pages from authenticated;

-- Categories, up to 20 a newsletter, up to 3 a post.
create table if not exists public.post_categories (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$'),
  name text not null check (length(name) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (topic_id, slug)
);
alter table public.post_categories enable row level security;
drop policy if exists "members read" on public.post_categories;
create policy "members read" on public.post_categories for select using (is_member(workspace_id));
revoke all on public.post_categories from anon;
revoke insert, update, delete on public.post_categories from authenticated;

create table if not exists public.post_category_links (
  email_id uuid not null references public.emails (id) on delete cascade,
  category_id uuid not null references public.post_categories (id) on delete cascade,
  primary key (email_id, category_id)
);
create index if not exists post_category_links_category on public.post_category_links (category_id);
alter table public.post_category_links enable row level security;
drop policy if exists "members read" on public.post_category_links;
create policy "members read" on public.post_category_links for select
  using (exists (select 1 from post_categories c where c.id = category_id and is_member(c.workspace_id)));
revoke all on public.post_category_links from anon;
revoke insert, update, delete on public.post_category_links from authenticated;

-- Visits to the website, by day, where they came from (the referrer's host) and UTM tags.
create table if not exists public.publication_visits (
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  day date not null,
  referrer text not null default '' check (length(referrer) <= 120),
  utm_source text not null default '' check (length(utm_source) <= 80),
  utm_medium text not null default '' check (length(utm_medium) <= 80),
  utm_campaign text not null default '' check (length(utm_campaign) <= 80),
  n int not null default 0,
  primary key (topic_id, day, referrer, utm_source, utm_medium, utm_campaign)
);
alter table public.publication_visits enable row level security;
drop policy if exists "members read" on public.publication_visits;
create policy "members read" on public.publication_visits for select
  using (exists (select 1 from publications p where p.topic_id = publication_visits.topic_id and is_member(p.workspace_id)));
revoke all on public.publication_visits from anon;
revoke insert, update, delete on public.publication_visits from authenticated;

-- Signup forms -----------------------------------------------------------------------------------------------------

create table if not exists public.newsletter_forms (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  shape text not null default 'inline' check (shape in ('inline', 'modal', 'slidein', 'sticky')),
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object' and length(settings::text) <= 20000),
  file_path text check (file_path is null or length(file_path) <= 300),
  file_name text check (file_name is null or length(file_name) <= 200),
  file_size int check (file_size is null or file_size between 1 and 26214400),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists newsletter_forms_topic on public.newsletter_forms (topic_id, created_at);
alter table public.newsletter_forms enable row level security;
drop policy if exists "members read" on public.newsletter_forms;
create policy "members read" on public.newsletter_forms for select using (is_member(workspace_id));
revoke all on public.newsletter_forms from anon;
revoke insert, update, delete on public.newsletter_forms from authenticated;

create table if not exists public.newsletter_form_stats (
  form_id uuid not null references public.newsletter_forms (id) on delete cascade,
  day date not null,
  views int not null default 0,
  joins int not null default 0,
  primary key (form_id, day)
);
alter table public.newsletter_form_stats enable row level security;
drop policy if exists "members read" on public.newsletter_form_stats;
create policy "members read" on public.newsletter_form_stats for select
  using (exists (select 1 from newsletter_forms f where f.id = form_id and is_member(f.workspace_id)));
revoke all on public.newsletter_form_stats from anon;
revoke insert, update, delete on public.newsletter_form_stats from authenticated;

-- Who joined through which form: the download after confirming is that form's file.
create table if not exists public.newsletter_form_joins (
  form_id uuid not null references public.newsletter_forms (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (form_id, contact_id)
);
create index if not exists newsletter_form_joins_contact on public.newsletter_form_joins (contact_id, at desc);
alter table public.newsletter_form_joins enable row level security;
revoke all on public.newsletter_form_joins from anon, authenticated;

insert into storage.buckets (id, name, public) values ('newsletter-files', 'newsletter-files', false) on conflict (id) do nothing;

-- Helpers ----------------------------------------------------------------------------------------------------------

-- A color as the site stores it: "#1f8a5b" or "#fff".
create or replace function public.site_color_ok(p text) returns boolean
language sql immutable set search_path = public as $$
  select p is not null and p ~ '^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$';
$$;

-- Custom CSS the database refuses whatever the app sent: no imports, no scripts, no javascript: addresses, no old IE
-- expressions, no bindings and nothing that closes the style tag. The app removes these first (src/lib/newsletters/site.ts).
create or replace function public.site_css_ok(p text) returns boolean
language sql immutable set search_path = public as $$
  select p is not null and length(p) <= 20480 and p !~* '(@import|<\s*/?\s*(script|style)|javascript\s*:|expression\s*\(|-moz-binding|behavior\s*:)';
$$;

-- The SEO a post or page keeps: title, slug, description and a share picture, each checked.
create or replace function public.site_seo_clean(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  v jsonb := coalesce(p, '{}');
  s text := lower(btrim(coalesce(v->>'slug', '')));
  img text := btrim(coalesce(v->>'image', ''));
begin
  if jsonb_typeof(v) <> 'object' then raise exception 'SEO must be an object'; end if;
  if length(coalesce(v->>'title', '')) > 120 then raise exception 'Keep the SEO title under 120 characters'; end if;
  if length(coalesce(v->>'description', '')) > 300 then raise exception 'Keep the description under 300 characters'; end if;
  if s <> '' and s !~ '^[a-z0-9]([a-z0-9-]{0,78}[a-z0-9])?$' then raise exception 'Use lowercase letters, numbers and dashes for the address'; end if;
  if img <> '' and (img !~ '^https://' or length(img) > 2000) then raise exception 'Use an https picture'; end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'title', nullif(btrim(coalesce(v->>'title', '')), ''),
    'slug', nullif(s, ''),
    'description', nullif(btrim(coalesce(v->>'description', '')), ''),
    'image', nullif(img, '')));
end;
$$;

-- Design, menu, featured post ----------------------------------------------------------------------------------------

-- Theme, colors, font pair, logo, cover, Custom CSS (Pro), menu and featured post. The owner.
create or replace function public.publication_site_save(p_topic uuid, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  v jsonb := coalesce(p_values, '{}');
  c jsonb;
  k text;
  item jsonb;
  nmenu jsonb := '[]'::jsonb;
  feat uuid;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(p.workspace_id) then raise exception 'Only the workspace owner can change newsletters'; end if;
  if v ? 'theme' and v->>'theme' not in ('letter', 'magazine', 'minimal', 'studio', 'notebook') then raise exception 'Pick a theme'; end if;
  if v ? 'fonts' and v->>'fonts' not in ('clean', 'classic', 'warm', 'editorial', 'bookish', 'news', 'modern', 'tech', 'code', 'friendly', 'literary', 'studio') then
    raise exception 'Pick fonts';
  end if;
  if v ? 'colors' then
    c := coalesce(v->'colors', '{}');
    if jsonb_typeof(c) <> 'object' then raise exception 'Pick colors'; end if;
    for k in select jsonb_object_keys(c) loop
      if k not in ('bg', 'text', 'link', 'button') then raise exception 'Unknown color'; end if;
      if not site_color_ok(c->>k) then raise exception 'Use a color like #1f8a5b'; end if;
    end loop;
  end if;
  if v ? 'css' then
    if not site_css_ok(coalesce(v->>'css', '')) then raise exception 'Custom CSS can''t import files, run scripts or go past 20 KB'; end if;
    if coalesce(v->>'css', '') <> '' and coalesce(v->>'css', '') is distinct from p.css and plan_rank(workspace_plan(p.workspace_id)) < 2 then
      raise exception 'Custom CSS is on Pro and up.';
    end if;
  end if;
  if v ? 'logo_url' and coalesce(v->>'logo_url', '') <> '' and (v->>'logo_url' !~ '^https://' or length(v->>'logo_url') > 2000) then raise exception 'Use an https picture'; end if;
  if v ? 'cover_url' and coalesce(v->>'cover_url', '') <> '' and (v->>'cover_url' !~ '^https://' or length(v->>'cover_url') > 2000) then raise exception 'Use an https picture'; end if;
  if v ? 'menu' then
    if jsonb_typeof(v->'menu') <> 'array' or jsonb_array_length(v->'menu') > 5 then raise exception 'Up to 5 links'; end if;
    for item in select x from jsonb_array_elements(v->'menu') x loop
      if btrim(coalesce(item->>'label', '')) = '' or length(item->>'label') > 40 then raise exception 'Give each link a name under 40 characters'; end if;
      if coalesce(item->>'page', '') <> '' then
        if not exists (select 1 from publication_pages g where g.topic_id = p_topic and g.slug = item->>'page') then raise exception 'That page isn''t here'; end if;
        nmenu := nmenu || jsonb_build_object('label', btrim(item->>'label'), 'page', item->>'page');
      else
        if coalesce(item->>'url', '') !~ '^https?://[^\s<>"]+$' or length(item->>'url') > 2000 then raise exception 'Use a web address for each link'; end if;
        nmenu := nmenu || jsonb_build_object('label', btrim(item->>'label'), 'url', item->>'url');
      end if;
    end loop;
  end if;
  if v ? 'featured_email_id' and coalesce(v->>'featured_email_id', '') <> '' then
    feat := case when v->>'featured_email_id' ~ '^[0-9a-f-]{36}$' then (v->>'featured_email_id')::uuid end;
    if feat is null or not exists (select 1 from emails e where e.id = feat and e.topic_id = p_topic and e.kind = 'broadcast') then raise exception 'Pick one of this newsletter''s posts'; end if;
  end if;
  update publications set
    theme = coalesce(v->>'theme', theme),
    fonts = coalesce(v->>'fonts', fonts),
    colors = case when v ? 'colors' then c else colors end,
    css = case when v ? 'css' then coalesce(v->>'css', '') else css end,
    logo_url = case when v ? 'logo_url' then nullif(v->>'logo_url', '') else logo_url end,
    cover_url = case when v ? 'cover_url' then nullif(v->>'cover_url', '') else cover_url end,
    menu = case when v ? 'menu' then nmenu else publications.menu end,
    featured_email_id = case when v ? 'featured_email_id' then feat else featured_email_id end
  where topic_id = p_topic;
end;
$$;

-- What the Website tab reads: the look, the pages, the categories and the domain. Members.
create or replace function public.publication_site(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'theme', p.theme, 'colors', p.colors, 'fonts', p.fonts, 'css', p.css, 'menu', p.menu, 'logo_url', p.logo_url,
    'cover_url', p.cover_url, 'featured_email_id', p.featured_email_id, 'pro', plan_rank(workspace_plan(p.workspace_id)) >= 2,
    'domain', p.domain, 'domain_status', p.domain_status, 'domain_added_at', p.domain_added_at, 'domain_checked_at', p.domain_checked_at,
    'pages', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'slug', g.slug, 'title', g.title, 'seo', g.seo, 'updated_at', g.updated_at)
                                        order by g.position, g.title) from publication_pages g where g.topic_id = p_topic), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name,
                                                                 'posts', (select count(*) from post_category_links l where l.category_id = c.id)) order by c.name)
                            from post_categories c where c.topic_id = p_topic), '[]'::jsonb)
  );
end;
$$;

-- Pages ------------------------------------------------------------------------------------------------------------

-- A new page (p_id null) or a change to one: title, slug, doc and SEO. Up to 3 a newsletter. Members.
create or replace function public.publication_page_save(p_topic uuid, p_id uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  v jsonb := coalesce(p_values, '{}');
  g publication_pages;
  s text := lower(btrim(coalesce(v->>'slug', '')));
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  if v ? 'title' and (btrim(coalesce(v->>'title', '')) = '' or length(v->>'title') > 120) then raise exception 'Give the page a title under 120 characters'; end if;
  if v ? 'slug' and s !~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$' then raise exception 'Use lowercase letters, numbers and dashes for the address'; end if;
  if v ? 'doc' and jsonb_typeof(v->'doc') <> 'object' then raise exception 'Page not saved'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(hashtextextended('publication_pages:' || p_topic::text, 0));
    if (select count(*) from publication_pages where topic_id = p_topic) >= 3 then raise exception 'Up to 3 pages'; end if;
    if s = '' then raise exception 'Use lowercase letters, numbers and dashes for the address'; end if;
    if exists (select 1 from publication_pages where topic_id = p_topic and slug = s) then raise exception 'Another page has that address'; end if;
    insert into publication_pages (topic_id, workspace_id, slug, title, doc, seo, position)
    values (p_topic, p.workspace_id, s, btrim(coalesce(v->>'title', 'Untitled')), coalesce(v->'doc', '{}'), site_seo_clean(v->'seo'),
            (select coalesce(max(position), -1) + 1 from publication_pages where topic_id = p_topic))
    returning * into g;
  else
    select * into g from publication_pages where id = p_id and topic_id = p_topic for update;
    if g.id is null then raise exception 'Page not found'; end if;
    if v ? 'rev' and (v->>'rev')::int <> g.rev then raise exception 'Changed elsewhere'; end if;
    if v ? 'slug' and s <> g.slug and exists (select 1 from publication_pages where topic_id = p_topic and slug = s) then raise exception 'Another page has that address'; end if;
    -- A menu link to the page follows its new address.
    if v ? 'slug' and s <> g.slug then
      update publications set menu = coalesce((
        select jsonb_agg(case when m->>'page' = g.slug then m || jsonb_build_object('page', s) else m end order by i)
        from jsonb_array_elements(menu) with ordinality x(m, i)), '[]'::jsonb)
      where topic_id = p_topic;
    end if;
    update publication_pages set
      title = case when v ? 'title' then btrim(v->>'title') else title end,
      slug = case when v ? 'slug' then s else slug end,
      doc = case when v ? 'doc' then v->'doc' else doc end,
      seo = case when v ? 'seo' then site_seo_clean(v->'seo') else seo end,
      rev = rev + 1,
      updated_at = now()
    where id = p_id returning * into g;
  end if;
  return jsonb_build_object('id', g.id, 'slug', g.slug, 'title', g.title, 'rev', g.rev, 'doc', g.doc, 'seo', g.seo);
end;
$$;

-- A page goes, and so does any menu link to it. Members.
create or replace function public.publication_page_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  g publication_pages;
begin
  select * into g from publication_pages where id = p_id;
  if g.id is null or not is_member(g.workspace_id) then raise exception 'Page not found'; end if;
  update publications set menu = coalesce((select jsonb_agg(m) from jsonb_array_elements(menu) m where coalesce(m->>'page', '') <> g.slug), '[]'::jsonb)
  where topic_id = g.topic_id;
  delete from publication_pages where id = p_id;
end;
$$;

-- Categories -------------------------------------------------------------------------------------------------------

create or replace function public.post_category_save(p_topic uuid, p_id uuid, p_values jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  v jsonb := coalesce(p_values, '{}');
  nm text := btrim(coalesce(v->>'name', ''));
  s text := lower(btrim(coalesce(v->>'slug', '')));
  r uuid;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  if nm = '' or length(nm) > 40 then raise exception 'Give the category a name under 40 characters'; end if;
  if s !~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$' then raise exception 'Use lowercase letters, numbers and dashes for the address'; end if;
  if exists (select 1 from post_categories where topic_id = p_topic and slug = s and id is distinct from p_id) then raise exception 'Another category has that address'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(hashtextextended('post_categories:' || p_topic::text, 0));
    if (select count(*) from post_categories where topic_id = p_topic) >= 20 then raise exception 'Up to 20 categories'; end if;
    insert into post_categories (topic_id, workspace_id, slug, name) values (p_topic, p.workspace_id, s, nm) returning id into r;
  else
    update post_categories set name = nm, slug = s where id = p_id and topic_id = p_topic returning id into r;
    if r is null then raise exception 'Category not found'; end if;
  end if;
  return r;
end;
$$;

create or replace function public.post_category_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from post_categories where id = p_id);
begin
  if ws is null or not is_member(ws) then raise exception 'Category not found'; end if;
  delete from post_categories where id = p_id;
end;
$$;

-- A post's website settings: SEO, categories and who can read it. A slug changed after the post went live keeps the
-- old one in slug_history (the address still carries the post's id, so the old address redirects). Members.
create or replace function public.post_site(p_email uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails;
  ps posts;
begin
  select * into e from emails where id = p_email;
  if e.id is null or not is_member(e.workspace_id) or e.topic_id is null then raise exception 'Post not found'; end if;
  select * into ps from posts where email_id = p_email;
  return jsonb_build_object(
    'seo', coalesce(ps.seo, '{}'), 'slug_history', coalesce(to_jsonb(ps.slug_history), '[]'::jsonb), 'web_read', coalesce(ps.web_read, 'everyone'),
    'published', post_at(p_email) is not null and post_at(p_email) <= now(),
    'categories', coalesce((select jsonb_agg(l.category_id) from post_category_links l where l.email_id = p_email), '[]'::jsonb));
end;
$$;

create or replace function public.post_site_save(p_email uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  v jsonb := coalesce(p_values, '{}');
  nseo jsonb;
  old_slug text;
  live boolean;
  cats uuid[];
begin
  select * into e from emails where id = p_email;
  if e.id is null or not is_member(e.workspace_id) or e.topic_id is null or not exists (select 1 from publications where topic_id = e.topic_id) then
    raise exception 'Post not found';
  end if;
  if v ? 'web_read' and v->>'web_read' not in ('everyone', 'subscribers', 'paid') then raise exception 'Pick who can read it'; end if;
  insert into posts (email_id, workspace_id, topic_id) values (e.id, e.workspace_id, e.topic_id) on conflict (email_id) do nothing;
  if v ? 'seo' then
    nseo := site_seo_clean(v->'seo');
    select ps.seo->>'slug' into old_slug from posts ps where ps.email_id = p_email;
    live := post_at(p_email) is not null and post_at(p_email) <= now();
    update posts set
      seo = nseo,
      slug_history = case when live and old_slug is not null and old_slug is distinct from nseo->>'slug' and not (old_slug = any (posts.slug_history))
                          then (posts.slug_history || old_slug)[greatest(1, cardinality(posts.slug_history) - 48):] else posts.slug_history end,
      updated_at = now()
    where email_id = p_email;
  end if;
  if v ? 'web_read' then update posts set web_read = v->>'web_read', updated_at = now() where email_id = p_email; end if;
  if v ? 'categories' then
    if jsonb_typeof(v->'categories') <> 'array' or jsonb_array_length(v->'categories') > 3 then raise exception 'Up to 3 categories a post'; end if;
    select coalesce(array_agg(distinct (x)::uuid), '{}') into cats from jsonb_array_elements_text(v->'categories') x where x ~ '^[0-9a-f-]{36}$';
    if exists (select 1 from unnest(cats) c where not exists (select 1 from post_categories pc where pc.id = c and pc.topic_id = e.topic_id)) then
      raise exception 'Category not found';
    end if;
    delete from post_category_links where email_id = p_email and not (category_id = any (cats));
    insert into post_category_links (email_id, category_id) select p_email, c from unnest(cats) c on conflict do nothing;
  end if;
  return post_site(p_email);
end;
$$;

-- The custom domain ------------------------------------------------------------------------------------------------

-- Add, change or remove (null) the domain. It's checked by DNS every 10 minutes for 48 hours. The owner.
create or replace function public.publication_domain_save(p_topic uuid, p_domain text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  d text := nullif(lower(btrim(coalesce(p_domain, ''))), '');
begin
  select * into p from publications where topic_id = p_topic for update;
  if p.topic_id is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(p.workspace_id) then raise exception 'Only the workspace owner can change newsletters'; end if;
  if d is not null and (length(d) > 253 or d !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$') then raise exception 'Enter a domain like news.acme.com'; end if;
  if d is not null and exists (select 1 from publications where domain = d and topic_id <> p_topic) then raise exception 'Another newsletter uses that domain'; end if;
  if d is not null and to_regclass('public.link_domains') is not null and exists (select 1 from link_domains where hostname = d) then
    raise exception 'That domain is in use for links';
  end if;
  if d is not distinct from p.domain then return publication_site(p_topic); end if;
  update publications set domain = d, domain_status = case when d is null then 'none' else 'pending' end,
    domain_added_at = case when d is null then null else now() end, domain_checked_at = null
  where topic_id = p_topic;
  return publication_site(p_topic);
end;
$$;

-- The domains to check now: pending, added in the last 48 hours, not checked in the last 10 minutes. Service only.
create or replace function public.publication_domains_due(p_limit int default 50) returns table (topic_id uuid, domain text)
language sql stable security definer set search_path = public as $$
  select p.topic_id, p.domain from publications p
  where p.domain is not null and p.domain_status = 'pending'
    and (p.domain_checked_at is null or p.domain_checked_at < now() - interval '10 minutes')
  order by p.domain_checked_at nulls first limit greatest(1, least(coalesce(p_limit, 50), 200));
$$;

-- A check's answer: pointing at Claritia → verified; still pending after 48 hours → failed. A domain changed since
-- the check started (p_domain no longer matches) is left alone. Service only.
create or replace function public.publication_domain_mark(p_topic uuid, p_domain text, p_ok boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  r text;
begin
  update publications set
    domain_status = case when p_ok then 'verified'
                         when domain_status = 'pending' and domain_added_at < now() - interval '48 hours' then 'failed'
                         when domain_status = 'verified' then 'verified'
                         else domain_status end,
    domain_checked_at = now()
  where topic_id = p_topic and domain = lower(p_domain)
  returning domain_status into r;
  return r;
end;
$$;

-- Which newsletter a host is: its slug when the domain is verified, for serving. With p_any, pending too (Caddy's
-- question before it asks for a certificate: the DNS already points here, or the handshake couldn't reach us).
create or replace function public.publication_by_domain(p_host text, p_any boolean default false) returns text
language sql stable security definer set search_path = public as $$
  select slug from publications
  where domain = lower(btrim(coalesce(p_host, ''))) and archive_on
    and (domain_status = 'verified' or (p_any and domain_status = 'pending'))
  limit 1;
$$;

-- The public website -----------------------------------------------------------------------------------------------

-- Everything the website draws besides the list of posts (newsletter_public): look, menu, pages, categories, the
-- featured post, and each live post's SEO, categories and who can read it. Null when the site is off. Service only.
create or replace function public.newsletter_site(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
begin
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  if p.topic_id is null or not p.archive_on then return null; end if;
  return jsonb_build_object(
    'theme', p.theme, 'colors', p.colors, 'fonts', p.fonts, 'css', p.css, 'menu', p.menu, 'cover_url', p.cover_url,
    'domain', case when p.domain_status = 'verified' then p.domain end,
    'featured', case when p.featured_email_id is not null and post_at(p.featured_email_id) <= now()
                       and exists (select 1 from emails e where e.id = p.featured_email_id and not e.archive_hidden and e.status <> 'archived')
                     then p.featured_email_id end,
    'pages', coalesce((select jsonb_agg(jsonb_build_object('slug', g.slug, 'title', g.title) order by g.position, g.title)
                       from publication_pages g where g.topic_id = p.topic_id), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'name', c.name) order by c.name)
                            from post_categories c where c.topic_id = p.topic_id), '[]'::jsonb),
    'posts', coalesce((
      select jsonb_object_agg(e.id, jsonb_build_object(
               'seo', coalesce(ps.seo, '{}'), 'web_read', coalesce(ps.web_read, 'everyone'),
               'image', coalesce(ps.seo->>'image', jsonb_path_query_first(e.doc,
                 '$.sections[*].columns[*].blocks[*] ? (@.type == "image" && @.src starts with "https://").src') #>> '{}'),
               'categories', coalesce((select jsonb_agg(l.category_id) from post_category_links l where l.email_id = e.id), '[]'::jsonb)))
      from emails e left join posts ps on ps.email_id = e.id
      where e.topic_id = p.topic_id and e.kind = 'broadcast' and not e.archive_hidden and e.status <> 'archived' and post_at(e.id) <= now()), '{}'::jsonb)
  );
end;
$$;

-- One page of the website, by its address. Service only.
create or replace function public.newsletter_page_public(p_slug text, p_page text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('slug', g.slug, 'title', g.title, 'doc', g.doc, 'seo', g.seo, 'updated_at', g.updated_at)
  from publication_pages g join publications p on p.topic_id = g.topic_id
  where p.slug = lower(btrim(coalesce(p_slug, ''))) and p.archive_on and g.slug = lower(btrim(coalesce(p_page, '')));
$$;

-- A post's website extras for its page: SEO, its categories and its first picture. Service only.
create or replace function public.newsletter_issue_site(p_email uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'seo', coalesce(ps.seo, '{}'), 'web_read', coalesce(ps.web_read, 'everyone'),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by c.name)
                            from post_category_links l join post_categories c on c.id = l.category_id where l.email_id = e.id), '[]'::jsonb))
  from emails e left join posts ps on ps.email_id = e.id where e.id = p_email;
$$;

-- One visit to the website. Bots are kept out before this is called. Service only.
create or replace function public.publication_visit(p_slug text, p_from jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  t uuid := (select topic_id from publications where slug = lower(btrim(coalesce(p_slug, ''))) and archive_on);
  f jsonb := coalesce(p_from, '{}');
begin
  if t is null then return; end if;
  insert into publication_visits (topic_id, day, referrer, utm_source, utm_medium, utm_campaign, n)
  values (t, current_date, left(lower(coalesce(f->>'referrer', '')), 120), left(coalesce(f->>'utm_source', ''), 80),
          left(coalesce(f->>'utm_medium', ''), 80), left(coalesce(f->>'utm_campaign', ''), 80), 1)
  on conflict (topic_id, day, referrer, utm_source, utm_medium, utm_campaign) do update set n = publication_visits.n + 1;
end;
$$;

-- The website report: visits and joins a day for 90 days, and where visitors came from. Members.
create or replace function public.publication_site_report(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d::date,
               'visits', coalesce((select sum(n) from publication_visits v where v.topic_id = p_topic and v.day = d::date), 0),
               'joins', (select count(*) from subscription_events s where s.topic_id = p_topic and s.kind = 'joined' and s.at >= d and s.at < d + interval '1 day'))
             order by d)
      from generate_series(current_date - 89, current_date, interval '1 day') d), '[]'::jsonb),
    'referrers', coalesce((
      select jsonb_agg(jsonb_build_object('referrer', r.referrer, 'visits', r.n) order by r.n desc)
      from (select referrer, sum(n)::int n from publication_visits where topic_id = p_topic and day > current_date - 90 group by referrer order by 2 desc limit 20) r), '[]'::jsonb),
    'utm', coalesce((
      select jsonb_agg(jsonb_build_object('source', u.utm_source, 'medium', u.utm_medium, 'campaign', u.utm_campaign, 'visits', u.n) order by u.n desc)
      from (select utm_source, utm_medium, utm_campaign, sum(n)::int n from publication_visits
            where topic_id = p_topic and day > current_date - 90 and (utm_source <> '' or utm_medium <> '' or utm_campaign <> '')
            group by 1, 2, 3 order by 4 desc limit 20) u), '[]'::jsonb)
  );
end;
$$;

-- Signup forms -----------------------------------------------------------------------------------------------------

-- A form's settings as the database keeps them: the shape's rules and the words checked, the rest kept as sent
-- (src/lib/newsletters/forms.ts cleans them first; the public script escapes every word it shows).
create or replace function public.newsletter_form_settings_ok(p jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  v jsonb := coalesce(p, '{}');
  a jsonb := coalesce(v->'after', '{}');
begin
  if jsonb_typeof(v) <> 'object' or length(v::text) > 20000 then return false; end if;
  if coalesce(v->>'returning', 'show') not in ('show', 'hide', 'message') then return false; end if;
  if coalesce(a->>'kind', 'message') not in ('message', 'redirect', 'download') then return false; end if;
  if a->>'kind' = 'redirect' and (coalesce(a->>'url', '') !~ '^https?://[^\s<>"]+$' or length(a->>'url') > 2000) then return false; end if;
  if length(coalesce(v->>'tag', '')) > 60 then return false; end if;
  if v ? 'fields' and jsonb_typeof(v->'fields') <> 'array' then return false; end if;
  if jsonb_array_length(coalesce(v->'fields', '[]')) > 6 then return false; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(v->'fields', '[]')) f where coalesce(f->>'key', '') !~ '^[a-z][a-z0-9_]{0,39}$') then return false; end if;
  return true;
end;
$$;

create or replace function public.newsletter_form_save(p_topic uuid, p_id uuid, p_values jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  v jsonb := coalesce(p_values, '{}');
  r uuid;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  if v ? 'name' and (btrim(coalesce(v->>'name', '')) = '' or length(v->>'name') > 80) then raise exception 'Give the form a name under 80 characters'; end if;
  if v ? 'shape' and v->>'shape' not in ('inline', 'modal', 'slidein', 'sticky') then raise exception 'Pick a shape'; end if;
  if v ? 'settings' and not newsletter_form_settings_ok(v->'settings') then raise exception 'Check the form''s settings'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(hashtextextended('newsletter_forms:' || p_topic::text, 0));
    if (select count(*) from newsletter_forms where topic_id = p_topic and archived_at is null) >= 50 then raise exception 'Up to 50 forms'; end if;
    insert into newsletter_forms (topic_id, workspace_id, name, shape, settings)
    values (p_topic, p.workspace_id, btrim(coalesce(v->>'name', 'Signup form')), coalesce(v->>'shape', 'inline'), coalesce(v->'settings', '{}'))
    returning id into r;
  else
    update newsletter_forms set
      name = case when v ? 'name' then btrim(v->>'name') else name end,
      shape = coalesce(v->>'shape', shape),
      settings = coalesce(v->'settings', settings),
      updated_at = now()
    where id = p_id and topic_id = p_topic and archived_at is null returning id into r;
    if r is null then raise exception 'Form not found'; end if;
  end if;
  return r;
end;
$$;

create or replace function public.newsletter_form_archive(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from newsletter_forms where id = p_id);
begin
  if ws is null or not is_member(ws) then raise exception 'Form not found'; end if;
  update newsletter_forms set archived_at = coalesce(archived_at, now()), updated_at = now() where id = p_id;
end;
$$;

-- The file a form hands out, set after the upload route checked it (p_path null removes it). Service only.
create or replace function public.newsletter_form_file_set(p_ws uuid, p_id uuid, p_path text, p_name text, p_size int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_path is not null and (p_path not like p_ws::text || '/' || p_id::text || '/%' or length(p_path) > 300) then raise exception 'File not saved'; end if;
  update newsletter_forms set file_path = p_path, file_name = case when p_path is null then null else left(p_name, 200) end,
    file_size = case when p_path is null then null else p_size end, updated_at = now()
  where id = p_id and workspace_id = p_ws and archived_at is null;
  if not found then raise exception 'Form not found'; end if;
end;
$$;

-- The gallery: every live form with its views, joins and join rate over 90 days. Members.
create or replace function public.newsletter_forms_list(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'shape', f.shape, 'settings', f.settings, 'file_name', f.file_name,
                                        'file_size', f.file_size, 'updated_at', f.updated_at,
                                        'views', coalesce(s.views, 0), 'joins', coalesce(s.joins, 0)) order by f.created_at)
    from newsletter_forms f
    left join lateral (select sum(views)::int views, sum(joins)::int joins from newsletter_form_stats st
                       where st.form_id = f.id and st.day > current_date - 90) s on true
    where f.topic_id = p_topic and f.archived_at is null), '[]'::jsonb);
end;
$$;

-- One form's report: views and joins a day for 90 days. Members.
create or replace function public.newsletter_form_report(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from newsletter_forms where id = p_id);
begin
  if ws is null or not is_member(ws) then raise exception 'Form not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('day', d::date, 'views', coalesce(s.views, 0), 'joins', coalesce(s.joins, 0)) order by d)
    from generate_series(current_date - 89, current_date, interval '1 day') d
    left join newsletter_form_stats s on s.form_id = p_id and s.day = d::date), '[]'::jsonb);
end;
$$;

-- What the public script needs to draw a form. Null for an archived form or a newsletter that's gone. Service only.
create or replace function public.newsletter_form_public(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', f.id, 'shape', f.shape, 'settings', f.settings, 'slug', p.slug, 'name', t.name,
                            'topic_id', p.topic_id, 'has_file', f.file_path is not null, 'double_opt_in', p.double_opt_in)
  from newsletter_forms f join publications p on p.topic_id = f.topic_id join topics t on t.id = p.topic_id
  where f.id = p_id and f.archived_at is null;
$$;

-- One view of a form (it was drawn on a page). Service only.
create or replace function public.newsletter_form_seen(p_id uuid) returns void
language sql security definer set search_path = public as $$
  insert into newsletter_form_stats (form_id, day, views) select id, current_date, 1 from newsletter_forms where id = p_id and archived_at is null
  on conflict (form_id, day) do update set views = newsletter_form_stats.views + 1;
$$;

-- A tag on a contact: the tags table when there is one (v4 K9), else contacts.fields.tags (188's place for them).
create or replace function public.newsletter_form_tag(p_ws uuid, p_contact uuid, p_tag text) returns void
language plpgsql security definer set search_path = public as $$
declare
  t text := left(btrim(coalesce(p_tag, '')), 60);
begin
  if t = '' then return; end if;
  if to_regclass('public.contact_tags') is not null and to_regclass('public.tags') is not null then
    begin
      execute 'insert into tags (workspace_id, name) select $1, $2 where not exists (select 1 from tags where workspace_id = $1 and lower(name) = lower($2))' using p_ws, t;
      execute 'insert into contact_tags (contact_id, tag_id, source) select $1, id, ''form'' from tags where workspace_id = $2 and lower(name) = lower($3) limit 1 on conflict do nothing' using p_contact, p_ws, t;
      return;
    exception when others then
      null;
    end;
  end if;
  update contacts set fields = jsonb_set(fields, '{tags}',
    case when jsonb_typeof(fields->'tags') = 'array' then
      case when fields->'tags' ? t then fields->'tags' else (fields->'tags') || to_jsonb(t) end
    else jsonb_build_array(t) end)
  where id = p_contact and workspace_id = p_ws;
end;
$$;

-- A signup through a form: newsletter_subscribe (source embed), then the form's fields on the contact, its hidden tag,
-- the join counted (not for someone already subscribed) and remembered for the download. Service only.
create or replace function public.newsletter_form_join(p_id uuid, p_email jsonb, p_fields jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f newsletter_forms;
  slug text;
  r jsonb;
  cid uuid;
  extra jsonb := '{}'::jsonb;
  k text;
begin
  select * into f from newsletter_forms where id = p_id and archived_at is null;
  if f.id is null then raise exception 'Form not found'; end if;
  select p.slug into slug from publications p where p.topic_id = f.topic_id;
  r := newsletter_subscribe(slug, p_email, 'embed', '{}'::jsonb);
  cid := (r->>'contact_id')::uuid;
  for k in select f2->>'key' from jsonb_array_elements(coalesce(f.settings->'fields', '[]')) f2 loop
    if k <> 'first_name' and coalesce(p_fields->>k, '') <> '' then extra := extra || jsonb_build_object(k, left(p_fields->>k, 500)); end if;
  end loop;
  if extra <> '{}'::jsonb then update contacts set fields = fields || extra where id = cid and workspace_id = f.workspace_id; end if;
  perform newsletter_form_tag(f.workspace_id, cid, f.settings->>'tag');
  if r->>'status' <> 'already' then
    insert into newsletter_form_stats (form_id, day, joins) values (f.id, current_date, 1)
    on conflict (form_id, day) do update set joins = newsletter_form_stats.joins + 1;
  end if;
  insert into newsletter_form_joins (form_id, contact_id) values (f.id, cid) on conflict (form_id, contact_id) do update set at = now();
  return r || jsonb_build_object('form_id', f.id, 'has_file', f.file_path is not null);
end;
$$;

-- The download for a reader who joined through a form with a file, once subscribed (confirmed). With p_form, that
-- form only (the signed link names it). Service only.
create or replace function public.newsletter_form_download(p_topic uuid, p_contact uuid, p_form uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('form_id', f.id, 'file_path', f.file_path, 'file_name', f.file_name)
  from newsletter_form_joins j join newsletter_forms f on f.id = j.form_id
  where j.contact_id = p_contact and f.topic_id = p_topic and f.file_path is not null and f.archived_at is null
    and (p_form is null or f.id = p_form)
    and exists (select 1 from subscriptions s where s.contact_id = p_contact and s.topic_id = p_topic and s.status = 'subscribed')
  order by j.at desc limit 1;
$$;

-- Grants -----------------------------------------------------------------------------------------------------------


-- The newsletter signup forms a Live landing page may draw (its Newsletter signup blocks): the page's own workspace's
-- forms that aren't archived. Service only (/l/<slug>).
create or replace function public.newsletter_forms_on_page(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(f.id), '[]'::jsonb)
  from landing_pages p join newsletter_forms f on f.workspace_id = p.workspace_id and f.archived_at is null
  where p.slug = lower(coalesce(p_slug, '')) and p.status = 'live' and jsonb_typeof(p.published->'blocks') = 'array'
    and f.id::text in (select x->>'formId' from jsonb_array_elements(p.published->'blocks') x where x->>'type' = 'newsletter');
$$;

revoke execute on function public.site_color_ok(text) from public, anon;
revoke execute on function public.site_css_ok(text) from public, anon;
revoke execute on function public.site_seo_clean(jsonb) from public, anon;
revoke execute on function public.publication_site_save(uuid, jsonb) from public, anon;
revoke execute on function public.publication_site(uuid) from public, anon;
revoke execute on function public.publication_page_save(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.publication_page_delete(uuid) from public, anon;
revoke execute on function public.post_category_save(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.post_category_delete(uuid) from public, anon;
revoke execute on function public.post_site(uuid) from public, anon;
revoke execute on function public.post_site_save(uuid, jsonb) from public, anon;
revoke execute on function public.publication_domain_save(uuid, text) from public, anon;
revoke execute on function public.publication_domains_due(int) from public, anon, authenticated;
revoke execute on function public.publication_domain_mark(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.publication_by_domain(text, boolean) from public, anon, authenticated;
revoke execute on function public.newsletter_site(text) from public, anon, authenticated;
revoke execute on function public.newsletter_page_public(text, text) from public, anon, authenticated;
revoke execute on function public.newsletter_issue_site(uuid) from public, anon, authenticated;
revoke execute on function public.publication_visit(text, jsonb) from public, anon, authenticated;
revoke execute on function public.publication_site_report(uuid) from public, anon;
revoke execute on function public.newsletter_form_settings_ok(jsonb) from public, anon;
revoke execute on function public.newsletter_form_save(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.newsletter_form_archive(uuid) from public, anon;
revoke execute on function public.newsletter_form_file_set(uuid, uuid, text, text, int) from public, anon, authenticated;
revoke execute on function public.newsletter_forms_list(uuid) from public, anon;
revoke execute on function public.newsletter_form_report(uuid) from public, anon;
revoke execute on function public.newsletter_form_public(uuid) from public, anon, authenticated;
revoke execute on function public.newsletter_form_seen(uuid) from public, anon, authenticated;
revoke execute on function public.newsletter_form_tag(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.newsletter_form_join(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.newsletter_form_download(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.newsletter_forms_on_page(text) from public, anon, authenticated;

grant execute on function public.site_color_ok(text) to authenticated, service_role;
grant execute on function public.site_css_ok(text) to authenticated, service_role;
grant execute on function public.site_seo_clean(jsonb) to authenticated, service_role;
grant execute on function public.publication_site_save(uuid, jsonb) to authenticated, service_role;
grant execute on function public.publication_site(uuid) to authenticated, service_role;
grant execute on function public.publication_page_save(uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.publication_page_delete(uuid) to authenticated, service_role;
grant execute on function public.post_category_save(uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.post_category_delete(uuid) to authenticated, service_role;
grant execute on function public.post_site(uuid) to authenticated, service_role;
grant execute on function public.post_site_save(uuid, jsonb) to authenticated, service_role;
grant execute on function public.publication_domain_save(uuid, text) to authenticated, service_role;
grant execute on function public.publication_domains_due(int) to service_role;
grant execute on function public.publication_domain_mark(uuid, text, boolean) to service_role;
grant execute on function public.publication_by_domain(text, boolean) to service_role;
grant execute on function public.newsletter_site(text) to service_role;
grant execute on function public.newsletter_page_public(text, text) to service_role;
grant execute on function public.newsletter_issue_site(uuid) to service_role;
grant execute on function public.publication_visit(text, jsonb) to service_role;
grant execute on function public.publication_site_report(uuid) to authenticated, service_role;
grant execute on function public.newsletter_form_settings_ok(jsonb) to authenticated, service_role;
grant execute on function public.newsletter_form_save(uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.newsletter_form_archive(uuid) to authenticated, service_role;
grant execute on function public.newsletter_form_file_set(uuid, uuid, text, text, int) to service_role;
grant execute on function public.newsletter_forms_list(uuid) to authenticated, service_role;
grant execute on function public.newsletter_form_report(uuid) to authenticated, service_role;
grant execute on function public.newsletter_form_public(uuid) to service_role;
grant execute on function public.newsletter_form_seen(uuid) to service_role;
grant execute on function public.newsletter_form_tag(uuid, uuid, text) to service_role;
grant execute on function public.newsletter_form_join(uuid, jsonb, jsonb) to service_role;
grant execute on function public.newsletter_form_download(uuid, uuid, uuid) to service_role;
grant execute on function public.newsletter_forms_on_page(text) to service_role;
