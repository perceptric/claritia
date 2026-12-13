-- Newsletters v3, part S1 (docs/newsletter-v3-plan.md): posts, readers, likes, comments and views.
--   A post is a newsletter issue (an emails row, kind broadcast, on the publication's topic) with web settings: who
--   gets the email (everyone, paid readers, nobody: web only), who can read it on the website, and who can comment.
--   published_at says when it went live on the website: the send time for an emailed post, now for a web-only one.
--   Readers sign in on the public pages with a one-time email link or from a link in an issue; their session is a
--   random token kept only as its hash. Likes and comments belong to a signed-in reader. Views count by post and day.
--   Joins carry where they came from: a post (email_id), a referral (referrer) or a recommendation (via_topic).

-- Publications: the byline on posts and the question after signup ({ q, options[] } or null).
alter table public.publications add column if not exists byline text not null default '' check (length(byline) <= 80);
alter table public.publications add column if not exists signup_question jsonb
  check (signup_question is null or (jsonb_typeof(signup_question) = 'object' and length(signup_question::text) <= 2000));

create table if not exists public.posts (
  email_id uuid primary key references public.emails (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  audience text not null default 'everyone' check (audience in ('everyone', 'paid', 'web')),
  web_read text not null default 'everyone' check (web_read in ('everyone', 'paid')),
  comments text not null default 'everyone' check (comments in ('everyone', 'paid', 'off')),
  published_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists posts_topic on public.posts (topic_id, published_at desc);
alter table public.posts enable row level security;
drop policy if exists "members read" on public.posts;
create policy "members read" on public.posts for select using (is_member(workspace_id));
revoke all on public.posts from anon;
revoke insert, update, delete on public.posts from authenticated;

create table if not exists public.post_views (
  email_id uuid not null references public.emails (id) on delete cascade,
  day date not null default current_date,
  n int not null default 0,
  primary key (email_id, day)
);
alter table public.post_views enable row level security;
drop policy if exists "members read" on public.post_views;
create policy "members read" on public.post_views for select using (exists (select 1 from emails e where e.id = email_id and is_member(e.workspace_id)));
revoke all on public.post_views from anon;
revoke insert, update, delete on public.post_views from authenticated;

create table if not exists public.post_likes (
  email_id uuid not null references public.emails (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (email_id, contact_id)
);
alter table public.post_likes enable row level security;
drop policy if exists "members read" on public.post_likes;
create policy "members read" on public.post_likes for select using (is_member(workspace_id));
revoke all on public.post_likes from anon;
revoke insert, update, delete on public.post_likes from authenticated;

-- A comment is a reader's (contact_id) or the team's reply (author_user, contact_id null). Replies go one level deep.
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  email_id uuid not null references public.emails (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete cascade,
  author_user uuid references auth.users (id) on delete set null,
  parent_id uuid references public.post_comments (id) on delete cascade,
  body text not null check (length(btrim(body)) between 1 and 4000),
  hidden boolean not null default false,
  at timestamptz not null default now(),
  check (contact_id is not null or author_user is not null)
);
create index if not exists post_comments_email on public.post_comments (email_id, at);
create index if not exists post_comments_topic on public.post_comments (topic_id, at desc);
create index if not exists post_comments_contact on public.post_comments (contact_id, at desc);
alter table public.post_comments enable row level security;
drop policy if exists "members read" on public.post_comments;
create policy "members read" on public.post_comments for select using (is_member(workspace_id));
revoke all on public.post_comments from anon;
revoke insert, update, delete on public.post_comments from authenticated;

-- Answers to the publication's question after signup: one per reader.
create table if not exists public.newsletter_answers (
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  answer text not null check (length(answer) between 1 and 100),
  at timestamptz not null default now(),
  primary key (topic_id, contact_id)
);
alter table public.newsletter_answers enable row level security;
drop policy if exists "members read" on public.newsletter_answers;
create policy "members read" on public.newsletter_answers for select using (is_member(workspace_id));
revoke all on public.newsletter_answers from anon;
revoke insert, update, delete on public.newsletter_answers from authenticated;

-- Reader sign-in: a one-time link (15 minutes) and the sessions it starts (90 days). Only hashes are kept.
create table if not exists public.reader_links (
  hash text primary key,
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  next text check (next is null or length(next) <= 300),
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index if not exists reader_links_contact on public.reader_links (contact_id, created_at);
create table if not exists public.reader_sessions (
  hash text primary key,
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create index if not exists reader_sessions_contact on public.reader_sessions (contact_id);
alter table public.reader_links enable row level security;
alter table public.reader_sessions enable row level security;
revoke all on public.reader_links from anon, authenticated;
revoke all on public.reader_sessions from anon, authenticated;

-- Where a join came from, beyond its source word.
alter table public.subscription_events add column if not exists email_id uuid references public.emails (id) on delete set null;
alter table public.subscription_events add column if not exists referrer uuid references public.contacts (id) on delete set null;
alter table public.subscription_events add column if not exists via_topic uuid references public.topics (id) on delete set null;
create index if not exists subscription_events_email on public.subscription_events (email_id) where email_id is not null;
create index if not exists subscription_events_referrer on public.subscription_events (topic_id, referrer) where referrer is not null;
alter table public.newsletter_pending add column if not exists email_id uuid references public.emails (id) on delete set null;
alter table public.newsletter_pending add column if not exists referrer uuid references public.contacts (id) on delete set null;
alter table public.newsletter_pending add column if not exists via_topic uuid references public.topics (id) on delete set null;

create or replace function public.subscription_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  src text := nullif(current_setting('clr.sub_source', true), '');
  em uuid := nullif(current_setting('clr.sub_email', true), '')::uuid;
  ref uuid := nullif(current_setting('clr.sub_referrer', true), '')::uuid;
  via uuid := nullif(current_setting('clr.sub_via', true), '')::uuid;
  c text;
begin
  if new.status = 'subscribed' and (tg_op = 'INSERT' or old.status is distinct from 'subscribed') then
    if src is null then
      select source into c from consents where contact_id = new.contact_id and at = now() order by at desc limit 1;
      src := case when c = 'form' then 'form' when c like 'newsletter:%' then substr(c, 12) when c = 'import' then 'import' else 'manual' end;
    end if;
    -- Nobody refers themselves.
    if ref = new.contact_id then ref := null; end if;
    insert into subscription_events (workspace_id, topic_id, contact_id, kind, source, email_id, referrer, via_topic)
    values (new.workspace_id, new.topic_id, new.contact_id, 'joined', left(src, 40), em, ref, via);
  elsif new.status <> 'subscribed' and tg_op = 'UPDATE' and old.status = 'subscribed' then
    insert into subscription_events (workspace_id, topic_id, contact_id, kind, source) values (new.workspace_id, new.topic_id, new.contact_id, 'left', 'unsubscribed');
  end if;
  return new;
end;
$$;

-- A join with where it came from: p_from { email_id, referrer, via_topic }, each checked against the publication.
create or replace function public.newsletter_join_from(p_topic uuid, p_contact uuid, p_source text, p_from jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  f jsonb := coalesce(p_from, '{}');
  em uuid := case when f->>'email_id' ~ '^[0-9a-f-]{36}$' then (f->>'email_id')::uuid end;
  ref uuid := case when f->>'referrer' ~ '^[0-9a-f-]{36}$' then (f->>'referrer')::uuid end;
  via uuid := case when f->>'via_topic' ~ '^[0-9a-f-]{36}$' then (f->>'via_topic')::uuid end;
  r boolean;
begin
  if em is not null and not exists (select 1 from emails where id = em and topic_id = p_topic) then em := null; end if;
  if ref is not null and not exists (select 1 from subscriptions where contact_id = ref and topic_id = p_topic) then ref := null; end if;
  if via is not null and not exists (select 1 from publications where topic_id = via) then via := null; end if;
  perform set_config('clr.sub_email', coalesce(em::text, ''), true);
  perform set_config('clr.sub_referrer', coalesce(ref::text, ''), true);
  perform set_config('clr.sub_via', coalesce(via::text, ''), true);
  r := newsletter_join(p_topic, p_contact, p_source);
  perform set_config('clr.sub_email', '', true);
  perform set_config('clr.sub_referrer', '', true);
  perform set_config('clr.sub_via', '', true);
  return r;
end;
$$;

-- Signup, with where it came from (180 plus p_from). Sources: archive, embed, api, post, referral, recommendation.
drop function if exists public.newsletter_subscribe(text, jsonb, text);
create or replace function public.newsletter_subscribe(p_slug text, p_email jsonb, p_source text, p_from jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  nm text;
  ec text := lower(btrim(coalesce(p_email->>'email_clean', '')));
  up jsonb;
  cid uuid;
  tok text;
  base jsonb;
  f jsonb := coalesce(p_from, '{}');
begin
  if p_source not in ('archive', 'embed', 'api', 'post', 'referral', 'recommendation') then raise exception 'Unknown source'; end if;
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  if p.topic_id is null then raise exception 'Newsletter not found'; end if;
  if ec = '' or length(ec) > 320 then raise exception 'Enter a valid email address'; end if;
  select name into nm from topics where id = p.topic_id;

  perform pg_advisory_xact_lock(hashtextextended('newsletter:' || p.topic_id::text || ':' || ec, 0));
  cid := (select id from contacts where workspace_id = p.workspace_id and email_clean = ec and deleted_at is null limit 1);
  if cid is null then
    up := contacts_upsert(p.workspace_id, 'form', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'email', left(coalesce(p_email->>'email', ec), 320), 'email_clean', ec, 'email_class', case when p_email->>'email_class' in ('work', 'free', 'role', 'own', 'partner') then p_email->>'email_class' end,
      'first_name', nullif(left(btrim(coalesce(p_email->>'first_name', '')), 100), '')))));
    cid := (up->'ids'->>0)::uuid;
  end if;
  if cid is null then raise exception 'Enter a valid email address'; end if;
  base := jsonb_build_object('contact_id', cid, 'workspace_id', p.workspace_id, 'topic_id', p.topic_id, 'name', nm, 'slug', p.slug);

  if exists (select 1 from subscriptions where contact_id = cid and topic_id = p.topic_id and status = 'subscribed') then
    return base || jsonb_build_object('status', 'already');
  end if;
  if not p.double_opt_in then
    perform newsletter_join_from(p.topic_id, cid, p_source, f);
    return base || jsonb_build_object('status', 'subscribed');
  end if;

  select token into tok from newsletter_pending
  where topic_id = p.topic_id and contact_id = cid and confirmed_at is null and created_at > now() - interval '1 day'
  order by created_at desc limit 1;
  if tok is not null then
    return base || jsonb_build_object('status', 'pending', 'token', tok, 'send', false);
  end if;
  tok := left(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 40);
  insert into newsletter_pending (token, topic_id, workspace_id, contact_id, source, email_id, referrer, via_topic)
  values (tok, p.topic_id, p.workspace_id, cid, p_source,
          case when f->>'email_id' ~ '^[0-9a-f-]{36}$' then (f->>'email_id')::uuid end,
          case when f->>'referrer' ~ '^[0-9a-f-]{36}$' then (f->>'referrer')::uuid end,
          case when f->>'via_topic' ~ '^[0-9a-f-]{36}$' then (f->>'via_topic')::uuid end);
  return base || jsonb_build_object('status', 'pending', 'token', tok, 'send', true);
end;
$$;

create or replace function public.newsletter_confirm(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n newsletter_pending;
begin
  select * into n from newsletter_pending where token = p_token for update;
  if n.token is null or n.created_at < now() - interval '7 days' then return jsonb_build_object('ok', false); end if;
  if n.confirmed_at is null then
    perform newsletter_join_from(n.topic_id, n.contact_id, n.source,
      jsonb_build_object('email_id', n.email_id, 'referrer', n.referrer, 'via_topic', n.via_topic));
    update newsletter_pending set confirmed_at = now() where token = n.token;
  end if;
  return newsletter_pending_read(p_token) || jsonb_build_object('ok', true, 'contact_id', n.contact_id, 'topic_id', n.topic_id);
end;
$$;

-- When a post went live: its published_at, or for an issue sent before posts, its first send.
create or replace function public.post_at(p_email uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce((select published_at from posts where email_id = p_email), issue_sent_at(p_email));
$$;

-- Whether a contact pays for a publication now (194 fills paid_subscriptions; until then, nobody).
create or replace function public.reader_paid(p_topic uuid, p_contact uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if to_regclass('public.paid_subscriptions') is null then return false; end if;
  return exists (select 1 from paid_subscriptions where topic_id = p_topic and contact_id = p_contact
                   and status in ('active', 'trialing', 'past_due') and (current_period_end is null or current_period_end > now()));
end;
$$;

-- A post's settings, saved from the writer or the publish page. Members, drafts and live posts alike.
create or replace function public.post_settings_save(p_email uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  v jsonb := coalesce(p_values, '{}');
  r posts;
begin
  select * into e from emails where id = p_email;
  if e.id is null or not is_member(e.workspace_id) or e.topic_id is null or not exists (select 1 from publications where topic_id = e.topic_id) then
    raise exception 'Post not found';
  end if;
  if v ? 'audience' and v->>'audience' not in ('everyone', 'paid', 'web') then raise exception 'Pick who gets it'; end if;
  if v ? 'web_read' and v->>'web_read' not in ('everyone', 'paid') then raise exception 'Pick who can read it'; end if;
  if v ? 'comments' and v->>'comments' not in ('everyone', 'paid', 'off') then raise exception 'Pick who can comment'; end if;
  if e.status <> 'draft' and v ? 'audience' and v->>'audience' is distinct from (select audience from posts where email_id = p_email) then
    raise exception 'This post is already out';
  end if;
  insert into posts (email_id, workspace_id, topic_id) values (e.id, e.workspace_id, e.topic_id) on conflict (email_id) do nothing;
  update posts set
    audience = coalesce(v->>'audience', audience),
    web_read = coalesce(v->>'web_read', web_read),
    comments = coalesce(v->>'comments', comments),
    updated_at = now()
  where email_id = p_email returning * into r;
  return to_jsonb(r);
end;
$$;

-- Live on the website: an emailed post at its send time (p_at), a web-only post now. Service only (the publish API).
create or replace function public.post_mark_published(p_email uuid, p_at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
declare
  e emails;
begin
  select * into e from emails where id = p_email;
  if e.id is null or e.topic_id is null then raise exception 'Post not found'; end if;
  insert into posts (email_id, workspace_id, topic_id, published_at) values (e.id, e.workspace_id, e.topic_id, coalesce(p_at, now()))
  on conflict (email_id) do update set published_at = coalesce(posts.published_at, excluded.published_at), updated_at = now();
end;
$$;

-- A web-only post: frozen with its html, live now, never sent. Service only, after the API checks the member.
create or replace function public.post_publish_web(p_ws uuid, p_email uuid, p_values jsonb) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  v jsonb := coalesce(p_values, '{}');
begin
  select * into e from emails where id = p_email and workspace_id = p_ws for update;
  if e.id is null or e.topic_id is null or not exists (select 1 from publications where topic_id = e.topic_id) then raise exception 'Post not found'; end if;
  if e.status <> 'draft' then raise exception 'This post is already out'; end if;
  if btrim(coalesce(v->>'subject', '')) = '' then raise exception 'Add a title'; end if;
  update emails set subject = left(v->>'subject', 300), preheader = left(coalesce(v->>'preheader', ''), 300), html = coalesce(v->>'html', ''),
                    text = coalesce(v->>'text', ''), status = 'sent', updated_at = now()
  where id = p_email;
  insert into posts (email_id, workspace_id, topic_id, audience, published_at) values (e.id, e.workspace_id, e.topic_id, 'web', now())
  on conflict (email_id) do update set audience = 'web', published_at = now(), updated_at = now();
  return now();
end;
$$;

-- One view of a post page. Bots are kept out before this is called.
create or replace function public.post_view(p_email uuid) returns void
language sql security definer set search_path = public as $$
  insert into post_views (email_id, day, n) values (p_email, current_date, 1)
  on conflict (email_id, day) do update set n = post_views.n + 1;
$$;

-- Reader sign-in -------------------------------------------------------------------------------------------------------

create or replace function public.reader_hash(p_token text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;

-- A one-time link for a subscriber of this publication, or null for anyone else (the page says the same either way).
-- Three a day per reader. p_token is made by the caller (random, 32 bytes); only its hash is kept.
create or replace function public.reader_link_make(p_slug text, p_email_clean text, p_token text, p_next text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  cid uuid;
begin
  if length(coalesce(p_token, '')) < 32 then raise exception 'Bad token'; end if;
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  if p.topic_id is null then return null; end if;
  select c.id into cid from contacts c join subscriptions s on s.contact_id = c.id and s.topic_id = p.topic_id and s.status = 'subscribed'
  where c.workspace_id = p.workspace_id and c.email_clean = lower(btrim(coalesce(p_email_clean, ''))) and c.deleted_at is null limit 1;
  if cid is null then return null; end if;
  if (select count(*) from reader_links where contact_id = cid and topic_id = p.topic_id and created_at > now() - interval '1 day') >= 3 then return null; end if;
  insert into reader_links (hash, topic_id, contact_id, next) values (reader_hash(p_token), p.topic_id, cid, nullif(left(coalesce(p_next, ''), 300), ''));
  return jsonb_build_object('contact_id', cid, 'workspace_id', p.workspace_id, 'name', (select name from topics where id = p.topic_id));
end;
$$;

-- A session for a contact on a topic (after a link, a new signup, a confirm or a click from an issue).
create or replace function public.reader_session_start(p_topic uuid, p_contact uuid, p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if length(coalesce(p_token, '')) < 32 then raise exception 'Bad token'; end if;
  if not exists (select 1 from contacts c join topics t on t.workspace_id = c.workspace_id where c.id = p_contact and t.id = p_topic and c.deleted_at is null) then
    raise exception 'Reader not found';
  end if;
  insert into reader_sessions (hash, topic_id, contact_id) values (reader_hash(p_token), p_topic, p_contact);
  -- Old sessions go: 20 per reader at most.
  delete from reader_sessions where hash in (select hash from reader_sessions where contact_id = p_contact and topic_id = p_topic order by created_at desc offset 20);
end;
$$;

-- Use a one-time link: good once, for 15 minutes. Starts the session p_session. Returns { slug, next } or null.
create or replace function public.reader_link_use(p_token text, p_session text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  l reader_links;
begin
  select * into l from reader_links where hash = reader_hash(p_token) for update;
  if l.hash is null or l.used_at is not null or l.created_at < now() - interval '15 minutes' then return null; end if;
  update reader_links set used_at = now() where hash = l.hash;
  perform reader_session_start(l.topic_id, l.contact_id, p_session);
  return jsonb_build_object('slug', (select slug from publications where topic_id = l.topic_id), 'next', l.next);
end;
$$;

-- Who a session is, for this publication only: first name, whether subscribed and paid. Never the email.
create or replace function public.reader_read(p_slug text, p_session text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s reader_sessions;
  t uuid := (select topic_id from publications where slug = lower(btrim(coalesce(p_slug, ''))));
begin
  if t is null or length(coalesce(p_session, '')) < 32 then return null; end if;
  select * into s from reader_sessions where hash = reader_hash(p_session) and topic_id = t;
  if s.hash is null or s.created_at < now() - interval '90 days' then return null; end if;
  if s.seen_at < now() - interval '1 hour' then update reader_sessions set seen_at = now() where hash = s.hash; end if;
  return (
    select jsonb_build_object('contact_id', c.id, 'first_name', coalesce(nullif(btrim(c.first_name), ''), split_part(c.email, '@', 1)),
                              'subscribed', exists (select 1 from subscriptions x where x.contact_id = c.id and x.topic_id = t and x.status = 'subscribed'),
                              'paid', reader_paid(t, c.id))
    from contacts c where c.id = s.contact_id and c.deleted_at is null
  );
end;
$$;

create or replace function public.reader_sign_out(p_session text) returns void
language sql security definer set search_path = public as $$
  delete from reader_sessions where hash = reader_hash(p_session);
$$;

-- Likes and comments from the website ------------------------------------------------------------------------------

-- The post a page shows: by publication and the first 8 characters of its id, live on the website now.
create or replace function public.post_find(p_slug text, p_issue text) returns emails
language sql stable security definer set search_path = public as $$
  select e.* from emails e join publications p on p.topic_id = e.topic_id
  where p.slug = lower(btrim(coalesce(p_slug, ''))) and p.archive_on and coalesce(p_issue, '') ~ '^[0-9a-f]{8}$'
    and e.kind = 'broadcast' and not e.archive_hidden and e.status <> 'archived' and e.id::text like p_issue || '%'
    and post_at(e.id) <= now()
  order by e.created_at limit 1;
$$;

create or replace function public.post_like(p_slug text, p_issue text, p_session text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails := post_find(p_slug, p_issue);
  r jsonb := reader_read(p_slug, p_session);
  cid uuid := (r->>'contact_id')::uuid;
begin
  if e.id is null then raise exception 'Post not found'; end if;
  if cid is null then raise exception 'Sign in to like this post'; end if;
  if p_on then
    insert into post_likes (email_id, contact_id, workspace_id) values (e.id, cid, e.workspace_id) on conflict do nothing;
  else
    delete from post_likes where email_id = e.id and contact_id = cid;
  end if;
  return jsonb_build_object('likes', (select count(*) from post_likes where email_id = e.id), 'liked', p_on);
end;
$$;

-- A comment or a reply from a reader. Posts with comments off take none; paid-only comments need a paid reader.
-- 20 a day per reader.
create or replace function public.post_comment_add(p_slug text, p_issue text, p_session text, p_body text, p_parent uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e emails := post_find(p_slug, p_issue);
  r jsonb := reader_read(p_slug, p_session);
  cid uuid := (r->>'contact_id')::uuid;
  mode text;
  par uuid := p_parent;
  b text := btrim(coalesce(p_body, ''));
  new_id uuid;
begin
  if e.id is null then raise exception 'Post not found'; end if;
  if cid is null then raise exception 'Sign in to comment'; end if;
  mode := coalesce((select comments from posts where email_id = e.id), 'everyone');
  if mode = 'off' then raise exception 'Comments are off for this post'; end if;
  if mode = 'paid' and not (r->>'paid')::boolean then raise exception 'Comments are for paid subscribers'; end if;
  if b = '' then raise exception 'Write a comment first'; end if;
  if length(b) > 4000 then raise exception 'Keep comments under 4,000 characters'; end if;
  if (select count(*) from post_comments where contact_id = cid and at > now() - interval '1 day') >= 20 then raise exception 'That''s a lot of comments today. Try again tomorrow.'; end if;
  if par is not null then
    select coalesce(x.parent_id, x.id) into par from post_comments x where x.id = par and x.email_id = e.id and not x.hidden;
    if par is null then raise exception 'That comment is gone'; end if;
  end if;
  insert into post_comments (email_id, workspace_id, topic_id, contact_id, parent_id, body)
  values (e.id, e.workspace_id, e.topic_id, cid, par, b) returning post_comments.id into new_id;
  return new_id;
end;
$$;

-- The team: reply to a comment, hide or show one.
create or replace function public.post_comment_reply(p_comment uuid, p_body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c post_comments;
  b text := btrim(coalesce(p_body, ''));
  new_id uuid;
begin
  select * into c from post_comments x where x.id = p_comment;
  if c.id is null or not is_member(c.workspace_id) then raise exception 'Comment not found'; end if;
  if b = '' then raise exception 'Write a reply first'; end if;
  if length(b) > 4000 then raise exception 'Keep replies under 4,000 characters'; end if;
  insert into post_comments (email_id, workspace_id, topic_id, author_user, parent_id, body)
  values (c.email_id, c.workspace_id, c.topic_id, auth.uid(), coalesce(c.parent_id, c.id), b) returning post_comments.id into new_id;
  return new_id;
end;
$$;

create or replace function public.post_comment_hide(p_comment uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from post_comments where id = p_comment);
begin
  if ws is null or not is_member(ws) then raise exception 'Comment not found'; end if;
  update post_comments set hidden = coalesce(p_hidden, true) where id = p_comment or parent_id = p_comment;
end;
$$;

-- Comments as a page shows them: shown ones only, oldest thread first, replies under each. Names are first names; the
-- team's replies carry the publication's byline.
create or replace function public.post_comments_public(p_email uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (
    select x.id, x.parent_id, x.body, x.at, x.contact_id is null team,
           case when x.contact_id is null then coalesce(nullif(p.byline, ''), t.name)
                else coalesce(nullif(btrim(ct.first_name), ''), 'A reader') ||
                     coalesce(' ' || left(nullif(btrim(ct.last_name), ''), 1) || '.', '') end who
    from post_comments x
    join publications p on p.topic_id = x.topic_id join topics t on t.id = x.topic_id
    left join contacts ct on ct.id = x.contact_id
    where x.email_id = p_email and not x.hidden
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'who', a.who, 'team', a.team, 'body', a.body, 'at', a.at,
           'replies', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'who', r.who, 'team', r.team, 'body', r.body, 'at', r.at) order by r.at)
                                from c r where r.parent_id = a.id), '[]'::jsonb)) order by a.at desc), '[]'::jsonb)
  from c a where a.parent_id is null;
$$;

-- The answer to the publication's question after signup. p_answer must be one of its options.
create or replace function public.newsletter_answer(p_slug text, p_session text, p_answer text) returns void
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  r jsonb := reader_read(p_slug, p_session);
  a text := btrim(coalesce(p_answer, ''));
begin
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  if p.topic_id is null or r is null then raise exception 'Sign in first'; end if;
  if p.signup_question is null or not exists (select 1 from jsonb_array_elements_text(coalesce(p.signup_question->'options', '[]')) o where o = a) then
    raise exception 'Pick one of the answers';
  end if;
  insert into newsletter_answers (topic_id, contact_id, workspace_id, answer) values (p.topic_id, (r->>'contact_id')::uuid, p.workspace_id, a)
  on conflict (topic_id, contact_id) do update set answer = excluded.answer, at = now();
end;
$$;

-- Public reads, now with posts (182 plus web-only and scheduled posts, likes, comments, paid flags, byline) ---------------

create or replace function public.newsletter_public(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  nm text;
begin
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  if p.topic_id is null or not p.archive_on then return null; end if;
  select name into nm from topics where id = p.topic_id;
  return jsonb_build_object(
    'topic_id', p.topic_id,
    'slug', p.slug, 'name', nm, 'description', p.description, 'logo_url', p.logo_url, 'double_opt_in', p.double_opt_in,
    'noindex', p.noindex, 'rss_on', p.rss_on, 'byline', coalesce(nullif(p.byline, ''), nm), 'signup_question', p.signup_question,
    'issues', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'subject', i.subject, 'preheader', i.preheader, 'at', i.at, 'paid', i.paid,
                                          'likes', i.likes, 'comments', i.comments) order by i.at desc)
      from (
        select e.id, coalesce((select v.subject from email_variants v where v.email_id = e.id and v.key = e.ab->>'winner'), e.subject) subject,
               coalesce(e.preheader, '') preheader, post_at(e.id) at,
               coalesce((select web_read = 'paid' from posts where email_id = e.id), false) paid,
               (select count(*) from post_likes l where l.email_id = e.id) likes,
               (select count(*) from post_comments c where c.email_id = e.id and not c.hidden) comments
        from emails e
        where e.topic_id = p.topic_id and e.kind = 'broadcast' and not e.archive_hidden and e.status <> 'archived'
        order by e.created_at desc
        limit 500
      ) i
      where i.at is not null and i.at <= now()
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.newsletter_issue_public(p_slug text, p_issue text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  e emails := post_find(p_slug, p_issue);
  ps posts;
begin
  if e.id is null then return null; end if;
  select * into p from publications where topic_id = e.topic_id;
  select * into ps from posts where email_id = e.id;
  return jsonb_build_object(
    'publication', jsonb_build_object('topic_id', p.topic_id, 'slug', p.slug, 'name', (select name from topics where id = p.topic_id), 'description', p.description,
                                      'logo_url', p.logo_url, 'double_opt_in', p.double_opt_in, 'noindex', p.noindex, 'rss_on', p.rss_on,
                                      'byline', coalesce(nullif(p.byline, ''), (select name from topics where id = p.topic_id))),
    'issue', jsonb_build_object(
      'id', e.id, 'at', post_at(e.id),
      'subject', coalesce((select v.subject from email_variants v where v.email_id = e.id and v.key = e.ab->>'winner'), e.subject),
      'preheader', coalesce(e.preheader, ''),
      'html', coalesce((select v.html from email_variants v where v.email_id = e.id and v.key = e.ab->>'winner'), e.html),
      'address', (select address from send_settings where workspace_id = e.workspace_id),
      'web_read', coalesce(ps.web_read, 'everyone'),
      'comments_mode', coalesce(ps.comments, 'everyone'),
      'likes', (select count(*) from post_likes l where l.email_id = e.id),
      'comments', post_comments_public(e.id)
    ),
    'more', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'subject', m.subject, 'preheader', m.preheader, 'at', m.at) order by m.at desc)
      from (
        select x.id, x.subject, coalesce(x.preheader, '') preheader, post_at(x.id) at from emails x
        where x.topic_id = p.topic_id and x.kind = 'broadcast' and not x.archive_hidden and x.status <> 'archived' and x.id <> e.id
          and post_at(x.id) <= now()
        order by post_at(x.id) desc nulls last limit 3
      ) m
    ), '[]'::jsonb)
  );
end;
$$;

-- The app: posts, comments and the home numbers -------------------------------------------------------------------

-- Every post of a publication: drafts, scheduled and published, with the numbers each shows. Members.
create or replace function public.publication_posts(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.state, coalesce(x.at, x.updated_at) desc)
    from (
      select e.id, e.name, e.subject, coalesce(e.preheader, '') preheader, e.updated_at,
             case when e.status = 'draft' then 'draft'
                  when post_at(e.id) > now() or e.status = 'scheduled' then 'scheduled'
                  else 'published' end state,
             coalesce(post_at(e.id), (select min(send_after) from email_messages m where m.email_id = e.id)) at,
             coalesce(ps.audience, 'everyone') audience, coalesce(ps.web_read, 'everyone') web_read, coalesce(ps.comments, 'everyone') comments,
             e.archive_hidden hidden,
             coalesce((select sum(n) from post_views v where v.email_id = e.id), 0)::int views,
             (select count(*) from email_messages m where m.email_id = e.id and m.sent_at is not null)::int sent,
             (select count(*) from email_messages m where m.email_id = e.id and m.first_open_at is not null and not coalesce(m.bot_open, false))::int opened,
             (select count(*) from post_likes l where l.email_id = e.id)::int likes,
             (select count(*) from post_comments c where c.email_id = e.id and not c.hidden)::int comments_n,
             (select count(*) from subscription_events s where s.email_id = e.id and s.kind = 'joined')::int joined
      from emails e left join posts ps on ps.email_id = e.id
      where e.topic_id = p_topic and e.kind = 'broadcast' and e.status <> 'archived' and e.resend_of is null
      order by e.updated_at desc
      limit 1000
    ) x
  ), '[]'::jsonb);
end;
$$;

-- The latest comments across a publication's posts, for Home. Members see readers' emails.
create or replace function public.publication_comments(p_topic uuid, p_limit int default 10) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'email_id', c.email_id, 'post', e.subject, 'body', c.body, 'at', c.at, 'hidden', c.hidden,
             'team', c.contact_id is null, 'parent_id', c.parent_id, 'contact_id', c.contact_id,
             'who', case when c.contact_id is null then coalesce(nullif(p.byline, ''), 'You')
                         else coalesce(nullif(btrim(concat_ws(' ', ct.first_name, ct.last_name)), ''), ct.email) end,
             'email', ct.email,
             'replied', exists (select 1 from post_comments r where r.parent_id = c.id and r.contact_id is null)) order by c.at desc)
    from (select * from post_comments where topic_id = p_topic and contact_id is not null order by at desc limit least(greatest(coalesce(p_limit, 10), 1), 100)) c
    join emails e on e.id = c.email_id join publications p on p.topic_id = c.topic_id
    left join contacts ct on ct.id = c.contact_id
  ), '[]'::jsonb);
end;
$$;

-- One post's comments for the app (hidden ones too, marked).
create or replace function public.post_comments_admin(p_email uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from emails where id = p_email);
begin
  if ws is null or not is_member(ws) then raise exception 'Post not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'parent_id', c.parent_id, 'body', c.body, 'at', c.at, 'hidden', c.hidden, 'team', c.contact_id is null,
             'who', case when c.contact_id is null then 'You' else coalesce(nullif(btrim(concat_ws(' ', ct.first_name, ct.last_name)), ''), ct.email) end,
             'email', ct.email) order by c.at)
    from post_comments c left join contacts ct on ct.id = c.contact_id where c.email_id = p_email
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.newsletter_join_from(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.newsletter_subscribe(text, jsonb, text, jsonb) from public, anon, authenticated;
revoke execute on function public.newsletter_confirm(text) from public, anon, authenticated;
revoke execute on function public.post_at(uuid) from public, anon;
revoke execute on function public.reader_paid(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.post_settings_save(uuid, jsonb) from public, anon;
revoke execute on function public.post_mark_published(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.post_publish_web(uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.post_view(uuid) from public, anon, authenticated;
revoke execute on function public.reader_hash(text) from public, anon, authenticated;
revoke execute on function public.reader_link_make(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.reader_session_start(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.reader_link_use(text, text) from public, anon, authenticated;
revoke execute on function public.reader_read(text, text) from public, anon, authenticated;
revoke execute on function public.reader_sign_out(text) from public, anon, authenticated;
revoke execute on function public.post_find(text, text) from public, anon, authenticated;
revoke execute on function public.post_like(text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.post_comment_add(text, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function public.post_comment_reply(uuid, text) from public, anon;
revoke execute on function public.post_comment_hide(uuid, boolean) from public, anon;
revoke execute on function public.post_comments_public(uuid) from public, anon, authenticated;
revoke execute on function public.newsletter_answer(text, text, text) from public, anon, authenticated;
revoke execute on function public.newsletter_public(text) from public, anon, authenticated;
revoke execute on function public.newsletter_issue_public(text, text) from public, anon, authenticated;
revoke execute on function public.publication_posts(uuid) from public, anon;
revoke execute on function public.publication_comments(uuid, int) from public, anon;
revoke execute on function public.post_comments_admin(uuid) from public, anon;

grant execute on function public.newsletter_join_from(uuid, uuid, text, jsonb) to service_role;
grant execute on function public.newsletter_subscribe(text, jsonb, text, jsonb) to service_role;
grant execute on function public.newsletter_confirm(text) to service_role;
grant execute on function public.post_at(uuid) to authenticated, service_role;
grant execute on function public.reader_paid(uuid, uuid) to service_role;
grant execute on function public.post_settings_save(uuid, jsonb) to authenticated, service_role;
grant execute on function public.post_mark_published(uuid, timestamptz) to service_role;
grant execute on function public.post_publish_web(uuid, uuid, jsonb) to service_role;
grant execute on function public.post_view(uuid) to service_role;
grant execute on function public.reader_hash(text) to service_role;
grant execute on function public.reader_link_make(text, text, text, text) to service_role;
grant execute on function public.reader_session_start(uuid, uuid, text) to service_role;
grant execute on function public.reader_link_use(text, text) to service_role;
grant execute on function public.reader_read(text, text) to service_role;
grant execute on function public.reader_sign_out(text) to service_role;
grant execute on function public.post_find(text, text) to service_role;
grant execute on function public.post_like(text, text, text, boolean) to service_role;
grant execute on function public.post_comment_add(text, text, text, text, uuid) to service_role;
grant execute on function public.post_comment_reply(uuid, text) to authenticated, service_role;
grant execute on function public.post_comment_hide(uuid, boolean) to authenticated, service_role;
grant execute on function public.post_comments_public(uuid) to service_role;
grant execute on function public.newsletter_answer(text, text, text) to service_role;
grant execute on function public.newsletter_public(text) to service_role;
grant execute on function public.newsletter_issue_public(text, text) to service_role;
grant execute on function public.publication_posts(uuid) to authenticated, service_role;
grant execute on function public.publication_comments(uuid, int) to authenticated, service_role;
grant execute on function public.post_comments_admin(uuid) to authenticated, service_role;
