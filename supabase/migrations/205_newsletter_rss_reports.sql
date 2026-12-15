-- Newsletters v4, stage K-F (docs/transactional-newsletter-v4-plan.md K18 to K21, docs/v4-kf.md): RSS to email, more
-- in a post's report and the newsletter's Stats, a custom tracking domain and Inbox health, and the plan locks for every
-- v4 feature.

-- K21. What's in which plan ------------------------------------------------------------------------------------------

-- The lowest plan for each lock (FEATURES in src/lib/plans.ts). 171's locks stay as they were.
create or replace function public.plan_feature_rank(p_feature text) returns int
language sql immutable set search_path = public as $$
  select case p_feature
    when 'polls' then 1 when 'one_off' then 1 when 'single_use' then 1
    when 'integrations' then 1 when 'signatures' then 1 when 'form_payments' then 1
    when 'routing' then 2
    when 'salesforce' then 3
    -- Newsletters v4 (K21)
    when 'rss' then 1 when 'local_time' then 1 when 'newsletter_domain' then 1
    when 'ab_content' then 2 when 'stats_cohorts' then 2 when 'custom_css' then 2
    when 'link_edit' then 2 when 'tracking_domain' then 2 when 'inbox_health' then 2
    else 0 end;
$$;

-- The line the app shows (lockLine in src/lib/plans.ts), word for word.
create or replace function public.plan_line(p_feature text) returns text
language sql immutable set search_path = public as $$
  select case p_feature
    when 'polls' then 'Meeting polls are on Starter and up.'
    when 'one_off' then 'One-off meetings are on Starter and up.'
    when 'single_use' then 'Single-use links are on Starter and up.'
    when 'integrations' then 'Integrations are on Starter and up.'
    when 'signatures' then 'Signatures are on Starter and up.'
    when 'form_payments' then 'Payments on forms are on Starter and up.'
    when 'routing' then 'Routing by answer is on Pro and up.'
    when 'salesforce' then 'Salesforce is on Business.'
    when 'rss' then 'RSS to email is on Starter and up.'
    when 'local_time' then 'Sending in each reader''s time zone is on Starter and up.'
    when 'newsletter_domain' then 'A custom domain for your newsletter is on Starter and up.'
    when 'ab_content' then 'Content A/B tests are on Pro and up.'
    when 'stats_cohorts' then 'Engagement groups and cohorts are on Pro and up.'
    when 'custom_css' then 'Custom CSS is on Pro and up.'
    when 'link_edit' then 'Editing links after sending is on Pro and up.'
    when 'tracking_domain' then 'A custom tracking domain is on Pro and up.'
    when 'inbox_health' then 'Inbox health is on Pro and up.'
    else 'This is on a higher plan.' end;
$$;

-- Newsletter amounts by plan (NEWSLETTER_CAPS in src/lib/plans.ts). plan_caps (120) keeps its shape for its callers.
-- welcome_emails null means no limit.
create or replace function public.newsletter_caps(p_plan text, out subject_versions int, out welcome_emails int)
language sql immutable set search_path = public as $$
  select case plan_rank(p_plan) when 0 then 2 when 1 then 4 else 5 end,
         case plan_rank(p_plan) when 0 then 1 when 1 then 5 else null end;
$$;

-- K18. RSS to email --------------------------------------------------------------------------------------------------

create table if not exists public.rss_feeds (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  url text not null check (url ~ '^https?://' and length(url) <= 2000),
  name text check (length(name) <= 200),
  -- each: a draft post for every new item. digest: on the chosen days and time, one post with every new item.
  mode text not null default 'each' check (mode in ('each', 'digest')),
  days int[] not null default '{1}' check (days <@ array[0, 1, 2, 3, 4, 5, 6] and cardinality(days) between 1 and 7),
  at time not null default '09:00',
  tz text not null default 'UTC' check (length(tz) <= 60),
  -- A post written in the writer: items go where a block holds {{rss_items}}, or into a section with {{item.…}}.
  template_email_id uuid references public.emails (id) on delete set null,
  -- What each item shows when the template has no {{item.…}} section.
  item_fields text[] not null default '{title,summary,button}' check (item_fields <@ array['title', 'author', 'date', 'categories', 'summary', 'content', 'button']),
  -- Only items in these categories (empty: every item); at most this many in a post.
  categories text[] not null default '{}' check (cardinality(categories) <= 20),
  max_items int not null default 10 check (max_items between 1 and 20),
  -- Category match: an item goes only to readers with a tag that matches one of its categories.
  match_tags boolean not null default false,
  -- Send by itself 30 minutes after the post is made (false: leave it as a draft).
  auto_send boolean not null default false,
  etag text check (length(etag) <= 300),
  modified text check (length(modified) <= 100),
  failures int not null default 0,
  paused boolean not null default false,
  last_error text check (length(last_error) <= 300),
  checked_at timestamptz,
  -- Read once: what was in the feed then is kept as seen and never posted.
  primed boolean not null default false,
  next_digest_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, url)
);
create index if not exists rss_feeds_due on public.rss_feeds (checked_at nulls first) where not paused;
alter table public.rss_feeds enable row level security;
drop policy if exists "members read" on public.rss_feeds;
create policy "members read" on public.rss_feeds for select using (is_member(workspace_id));
revoke all on public.rss_feeds from anon;
revoke insert, update, delete on public.rss_feeds from authenticated;

-- Every item a feed has shown, kept for good so none is used twice. guid is the item's guid, or its link when it has
-- none. new: waiting for a post; used: in a post; skipped: never posted (there before the feed was added, outside
-- the categories, past the digest's limit, or one that couldn't be built).
create table if not exists public.rss_items (
  id uuid primary key default gen_random_uuid(),
  feed_id uuid not null references public.rss_feeds (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  guid text not null check (length(guid) <= 2000),
  url text check (length(url) <= 2000),
  title text not null default '' check (length(title) <= 500),
  author text check (length(author) <= 200),
  summary text check (length(summary) <= 5000),
  content text check (length(content) <= 50000),
  categories text[] not null default '{}',
  published_at timestamptz,
  seen_at timestamptz not null default now(),
  state text not null default 'new' check (state in ('new', 'used', 'skipped')),
  used_in_email_id uuid references public.emails (id) on delete set null,
  unique (feed_id, guid)
);
create unique index if not exists rss_items_url on public.rss_items (feed_id, url) where url is not null;
create index if not exists rss_items_new on public.rss_items (feed_id, seen_at) where state = 'new';
create index if not exists rss_items_email on public.rss_items (used_in_email_id) where used_in_email_id is not null;
alter table public.rss_items enable row level security;
drop policy if exists "members read" on public.rss_items;
create policy "members read" on public.rss_items for select using (is_member(workspace_id));
revoke all on public.rss_items from anon;
revoke insert, update, delete on public.rss_items from authenticated;

-- The next digest time after p_after: the first chosen weekday at the chosen time, in the feed's time zone.
create or replace function public.rss_next_at(p_days int[], p_at time, p_tz text, p_after timestamptz) returns timestamptz
language sql stable set search_path = public as $$
  select min(t) from (
    select (((p_after at time zone p_tz)::date + d) + p_at) at time zone p_tz as t
    from generate_series(0, 7) d
  ) x
  where t > p_after and extract(dow from t at time zone p_tz)::int = any (p_days);
$$;

-- Add or change a feed. Members, on Starter and up. A new or changed address is checked at once.
create or replace function public.rss_feed_save(p_topic uuid, p_id uuid, p_values jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  v jsonb := coalesce(p_values, '{}');
  f rss_feeds;
  u text := btrim(coalesce(v->>'url', ''));
  md text := coalesce(nullif(v->>'mode', ''), 'each');
  dys int[];
  tm time;
  zone text := coalesce(nullif(btrim(v->>'tz'), ''), 'UTC');
  tpl uuid := nullif(v->>'template_email_id', '')::uuid;
  flds text[];
  cats text[];
  mx int := coalesce((v->>'max_items')::int, 10);
  fid uuid;
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  if not plan_allows(ws, 'rss') then raise exception '%', plan_line('rss'); end if;
  if p_id is not null then
    select * into f from rss_feeds where id = p_id and topic_id = p_topic for update;
    if f.id is null then raise exception 'Feed not found'; end if;
  end if;
  if u !~* '^https?://[^\s/]+' or length(u) > 2000 or u ~ '\s' then raise exception 'Enter the feed''s address, starting with https://'; end if;
  if md not in ('each', 'digest') then raise exception 'Pick each post or a digest'; end if;
  dys := coalesce(array(select distinct x::int from jsonb_array_elements_text(case when jsonb_typeof(v->'days') = 'array' then v->'days' else '[1]' end) x order by 1), '{1}');
  if cardinality(dys) = 0 or not dys <@ array[0, 1, 2, 3, 4, 5, 6] then raise exception 'Pick the days'; end if;
  begin
    tm := coalesce(nullif(v->>'at', ''), '09:00')::time;
  exception when others then
    raise exception 'Pick a time';
  end;
  if not exists (select 1 from pg_timezone_names where name = zone) then raise exception 'Pick a time zone'; end if;
  if tpl is not null and not exists (select 1 from emails where id = tpl and topic_id = p_topic and kind = 'broadcast') then raise exception 'Pick a post from this newsletter'; end if;
  flds := coalesce(array(select distinct x from jsonb_array_elements_text(case when jsonb_typeof(v->'item_fields') = 'array' then v->'item_fields' else '["title","summary","button"]' end) x), '{}');
  if not flds <@ array['title', 'author', 'date', 'categories', 'summary', 'content', 'button'] then raise exception 'Unknown item part'; end if;
  if cardinality(flds) = 0 then raise exception 'Show at least one part of each item'; end if;
  cats := coalesce(array(select distinct left(btrim(x), 60) from jsonb_array_elements_text(case when jsonb_typeof(v->'categories') = 'array' then v->'categories' else '[]' end) x where btrim(x) <> ''), '{}');
  if cardinality(cats) > 20 then raise exception 'Up to 20 categories'; end if;
  if mx < 1 or mx > 20 then raise exception 'Show 1 to 20 items'; end if;

  if f.id is null then
    insert into rss_feeds (workspace_id, topic_id, url, mode, days, at, tz, template_email_id, item_fields, categories, max_items, match_tags, auto_send, created_by)
    values (ws, p_topic, u, md, dys, tm, zone, tpl, flds, cats, mx, coalesce((v->>'match_tags')::boolean, false), coalesce((v->>'auto_send')::boolean, false), auth.uid())
    returning id into fid;
  else
    update rss_feeds set url = u, mode = md, days = dys, at = tm, tz = zone, template_email_id = tpl, item_fields = flds, categories = cats,
      max_items = mx, match_tags = coalesce((v->>'match_tags')::boolean, match_tags), auto_send = coalesce((v->>'auto_send')::boolean, auto_send),
      -- A new address starts over: its own etag, and a fresh count of failures.
      etag = case when url = u then etag end, modified = case when url = u then modified end,
      failures = case when url = u then failures else 0 end, paused = case when url = u then paused else false end,
      checked_at = case when url = u then checked_at end, primed = case when url = u then primed else false end,
      next_digest_at = case when md = 'digest' then rss_next_at(dys, tm, zone, now()) end,
      updated_at = now()
    where id = f.id returning id into fid;
  end if;
  if md = 'digest' then update rss_feeds set next_digest_at = coalesce(next_digest_at, rss_next_at(dys, tm, zone, now())) where id = fid; end if;
  perform enqueue_job(ws, 'rss_check', fid::text, jsonb_build_object('feed', fid), 0, 3);
  return fid;
exception when unique_violation then
  raise exception 'This feed is already added';
end;
$$;

create or replace function public.rss_feed_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from rss_feeds where id = p_id);
begin
  if ws is null or not is_member(ws) then raise exception 'Feed not found'; end if;
  delete from rss_feeds where id = p_id;
end;
$$;

-- Pause or turn back on. Turning on clears the failures and checks at once.
create or replace function public.rss_feed_pause(p_id uuid, p_paused boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  f rss_feeds;
begin
  select * into f from rss_feeds where id = p_id;
  if f.id is null or not is_member(f.workspace_id) then raise exception 'Feed not found'; end if;
  if not p_paused and not plan_allows(f.workspace_id, 'rss') then raise exception '%', plan_line('rss'); end if;
  update rss_feeds set paused = p_paused, failures = case when p_paused then failures else 0 end,
    last_error = case when p_paused then last_error end, updated_at = now() where id = p_id;
  if not p_paused then perform enqueue_job(f.workspace_id, 'rss_check', f.id::text, jsonb_build_object('feed', f.id), 0, 3); end if;
end;
$$;

-- The newsletter's feeds, with each one's last posts. Members.
create or replace function public.rss_feeds_read(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'allowed', plan_allows(ws, 'rss'),
    'lock', plan_line('rss'),
    'feeds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'url', f.url, 'name', f.name, 'mode', f.mode, 'days', to_jsonb(f.days), 'at', to_char(f.at, 'HH24:MI'), 'tz', f.tz,
        'template_email_id', f.template_email_id, 'item_fields', to_jsonb(f.item_fields), 'categories', to_jsonb(f.categories),
        'max_items', f.max_items, 'match_tags', f.match_tags, 'auto_send', f.auto_send, 'paused', f.paused, 'failures', f.failures,
        'last_error', f.last_error, 'checked_at', f.checked_at, 'next_digest_at', f.next_digest_at,
        'items', (select count(*) from rss_items i where i.feed_id = f.id),
        'waiting', (select count(*) from rss_items i where i.feed_id = f.id and i.state = 'new'),
        'posts', coalesce((
          select jsonb_agg(jsonb_build_object('id', e.id, 'subject', e.subject, 'status', e.status, 'at', e.created_at) order by e.created_at desc)
          from (select e.* from emails e where e.id in (select i.used_in_email_id from rss_items i where i.feed_id = f.id) order by e.created_at desc limit 5) e), '[]'))
        order by f.created_at)
      from rss_feeds f where f.topic_id = p_topic), '[]'));
end;
$$;

-- Service: the feeds to check now (every 15 minutes each), oldest check first. The worker queues an rss_check each.
create or replace function public.rss_due(p_limit int default 200) returns table (id uuid, workspace_id uuid)
language sql stable security definer set search_path = public as $$
  select f.id, f.workspace_id from rss_feeds f
  where not f.paused and (f.checked_at is null or f.checked_at < now() - interval '14 minutes')
    and plan_allows(f.workspace_id, 'rss')
  order by f.checked_at nulls first
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
$$;

-- Service: what a check needs. Null when the feed is gone, paused or off the plan.
create or replace function public.rss_feed_for_check(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', f.id, 'workspace_id', f.workspace_id, 'topic_id', f.topic_id, 'url', f.url, 'etag', f.etag, 'modified', f.modified,
    'first', not f.primed)
  from rss_feeds f where f.id = p_id and not f.paused and plan_allows(f.workspace_id, 'rss');
$$;

-- Service: a check's answer. A failure counts up; the 10th in a row pauses the feed, and the answer says so once
-- (paused_now) so the team gets one email. Who to tell: the workspace's owners.
create or replace function public.rss_checked(p_id uuid, p_ok boolean, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f rss_feeds;
  v jsonb := coalesce(p_values, '{}');
begin
  select * into f from rss_feeds where id = p_id for update;
  if f.id is null then return jsonb_build_object('paused_now', false); end if;
  if p_ok then
    update rss_feeds set failures = 0, last_error = null, checked_at = now(),
      etag = case when v ? 'etag' then left(nullif(v->>'etag', ''), 300) else etag end,
      modified = case when v ? 'modified' then left(nullif(v->>'modified', ''), 100) else modified end,
      name = coalesce(left(nullif(btrim(v->>'title'), ''), 200), name)
    where id = p_id;
    return jsonb_build_object('paused_now', false);
  end if;
  update rss_feeds set failures = failures + 1, checked_at = now(), last_error = left(coalesce(nullif(v->>'error', ''), 'The feed couldn''t be read.'), 300),
    paused = paused or failures + 1 >= 10
  where id = p_id returning * into f;
  return jsonb_build_object('paused_now', f.paused and f.failures = 10, 'failures', f.failures,
    'feed', coalesce(f.name, f.url), 'url', f.url, 'error', f.last_error, 'topic_id', f.topic_id,
    'newsletter', (select name from topics where id = f.topic_id),
    'to', coalesce((select jsonb_agg(u.email) from workspace_members m join auth.users u on u.id = m.user_id where m.workspace_id = f.workspace_id and m.role = 'owner' and u.email is not null), '[]'));
end;
$$;

-- Service: the items a check read. An item is known by its guid, or by its link: one seen before under either is
-- never added again. On a feed's first check every item is there already, so none is posted (skipped).
create or replace function public.rss_items_add(p_feed uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  f rss_feeds;
  first boolean;
  it jsonb;
  k text;
  lnk text;
  n int := 0;
  added int;
begin
  select * into f from rss_feeds where id = p_feed for update;
  if f.id is null then return 0; end if;
  first := not f.primed;
  -- An empty list can come in as '{}' (a driver's empty array): it reads as no items.
  for it in select x from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]' end) x limit 200 loop
    lnk := nullif(left(btrim(coalesce(it->>'url', '')), 2000), '');
    if lnk is not null and lnk !~* '^https?://' then lnk := null; end if;
    k := coalesce(nullif(left(btrim(coalesce(it->>'guid', '')), 2000), ''), lnk);
    if k is null then continue; end if;
    if exists (select 1 from rss_items i where i.feed_id = f.id and (i.guid = k or i.guid = lnk or (lnk is not null and i.url = lnk) or i.url = k)) then continue; end if;
    insert into rss_items (feed_id, workspace_id, guid, url, title, author, summary, content, categories, published_at, state)
    values (f.id, f.workspace_id, k, lnk, left(coalesce(it->>'title', ''), 500), left(nullif(it->>'author', ''), 200), left(nullif(it->>'summary', ''), 5000),
            left(nullif(it->>'content', ''), 50000),
            coalesce(array(select distinct left(btrim(c), 100) from jsonb_array_elements_text(case when jsonb_typeof(it->'categories') = 'array' then it->'categories' else '[]' end) c where btrim(c) <> '' limit 20), '{}'),
            case when coalesce(it->>'published_at', '') ~ '^\d{4}-\d{2}-\d{2}' then (it->>'published_at')::timestamptz end,
            case when first then 'skipped' else 'new' end)
    on conflict do nothing;
    get diagnostics added = row_count;
    if not first then n := n + added; end if;
  end loop;
  update rss_feeds set primed = true where id = f.id and not primed;
  return n;
end;
$$;

-- Service: what to post now, as groups of items (one group, one post). Each post: every new item on its own, 10 a
-- check at most. Digest: at its time, the newest new items up to the limit in one group, the rest skipped; nothing
-- when there are none. Items outside the feed's categories are skipped first.
create or replace function public.rss_take(p_feed uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f rss_feeds;
  groups jsonb := '[]';
  ids uuid[];
begin
  select * into f from rss_feeds where id = p_feed for update;
  if f.id is null or f.paused then return null; end if;
  if cardinality(f.categories) > 0 then
    update rss_items i set state = 'skipped' where i.feed_id = f.id and i.state = 'new'
      and not exists (select 1 from unnest(i.categories) c, unnest(f.categories) w where lower(c) = lower(w));
  end if;
  if f.mode = 'each' then
    select coalesce(jsonb_agg(jsonb_build_array(to_jsonb(x) - 'feed_id' - 'workspace_id' - 'state' - 'used_in_email_id' - 'seen_at') order by x.published_at nulls last, x.seen_at), '[]')
    into groups
    from (select * from rss_items where feed_id = f.id and state = 'new' order by published_at nulls last, seen_at limit 10) x;
  else
    if f.next_digest_at is null then
      update rss_feeds set next_digest_at = rss_next_at(f.days, f.at, f.tz, now()) where id = f.id;
      return jsonb_build_object('feed', rss_feed_json(f.id), 'groups', '[]'::jsonb);
    end if;
    if f.next_digest_at > now() then return jsonb_build_object('feed', rss_feed_json(f.id), 'groups', '[]'::jsonb); end if;
    update rss_feeds set next_digest_at = rss_next_at(f.days, f.at, f.tz, now()) where id = f.id;
    select array_agg(id order by published_at desc nulls last, seen_at desc) into ids
    from (select * from rss_items where feed_id = f.id and state = 'new' order by published_at desc nulls last, seen_at desc limit f.max_items) x;
    update rss_items set state = 'skipped' where feed_id = f.id and state = 'new' and not (id = any (coalesce(ids, '{}')));
    if cardinality(ids) > 0 then
      select jsonb_build_array(jsonb_agg(to_jsonb(x) - 'feed_id' - 'workspace_id' - 'state' - 'used_in_email_id' - 'seen_at' order by x.published_at desc nulls last, x.seen_at desc))
      into groups from rss_items x where x.id = any (ids);
    end if;
  end if;
  return jsonb_build_object('feed', rss_feed_json(f.id), 'groups', groups);
end;
$$;

-- What building a post from the feed needs: its settings, the newsletter, and the template post's document.
create or replace function public.rss_feed_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', f.id, 'workspace_id', f.workspace_id, 'topic_id', f.topic_id, 'url', f.url, 'name', f.name, 'mode', f.mode,
    'item_fields', to_jsonb(f.item_fields), 'max_items', f.max_items, 'auto_send', f.auto_send, 'match_tags', f.match_tags,
    'newsletter', t.name, 'slug', p.slug, 'archive_on', p.archive_on,
    'template', (select jsonb_build_object('subject', e.subject, 'preheader', e.preheader, 'doc', e.doc) from emails e where e.id = f.template_email_id and e.topic_id = f.topic_id))
  from rss_feeds f join publications p on p.topic_id = f.topic_id join topics t on t.id = f.topic_id
  where f.id = p_id;
$$;

-- Service: a draft post made from items. Every item must still be new: one used since (another worker, a retry)
-- makes nothing, so an item is never in two posts. Answers the post's id, or null.
create or replace function public.rss_post_make(p_feed uuid, p_items uuid[], p_subject text, p_doc jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  f rss_feeds;
  p publications;
  eid uuid;
  pos int;
  nm text;
begin
  select * into f from rss_feeds where id = p_feed for update;
  if f.id is null or cardinality(coalesce(p_items, '{}')) = 0 or p_doc is null or jsonb_typeof(p_doc) <> 'object' then return null; end if;
  perform 1 from rss_items where feed_id = f.id and id = any (p_items) for update;
  if (select count(*) from rss_items where feed_id = f.id and id = any (p_items) and state = 'new') <> cardinality(p_items) then return null; end if;
  select * into p from publications where topic_id = f.topic_id;
  if p.group_id is null or not exists (select 1 from email_groups where id = p.group_id) then
    insert into email_groups (workspace_id, name, created_by) values (p.workspace_id, (select name from topics where id = p.topic_id), f.created_by)
    returning id into p.group_id;
    update publications set group_id = p.group_id where topic_id = p.topic_id;
  end if;
  select 'Issue ' || (count(*) + 1) into nm from emails where workspace_id = p.workspace_id and kind = 'broadcast' and (topic_id = p.topic_id or group_id = p.group_id) and status <> 'archived';
  select coalesce(max(group_position) + 1, 0) into pos from emails where group_id = p.group_id;
  insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, created_by, group_id, group_position, topic_id)
  values (p.workspace_id, nm, 'broadcast', left(btrim(coalesce(p_subject, '')), 300), coalesce(p_doc->'settings'->>'preheader', ''), '', '', p_doc, 'draft', f.created_by, p.group_id, pos, p.topic_id)
  returning id into eid;
  update rss_items set state = 'used', used_in_email_id = eid where feed_id = f.id and id = any (p_items);
  return eid;
end;
$$;

-- Service: items that couldn't be built are skipped, so one bad item doesn't stop the rest.
create or replace function public.rss_items_skip(p_feed uuid, p_items uuid[]) returns void
language sql security definer set search_path = public as $$
  update rss_items set state = 'skipped' where feed_id = p_feed and id = any (coalesce(p_items, '{}')) and state = 'new';
$$;

-- Category match: the list a post from a feed with match_tags goes to: the newsletter's readers with a tag that
-- matches one of the post's items' categories. Made once per feed and filled again on each send. Null when the post
-- isn't from such a feed. Service (the publish route and the RSS job).
create or replace function public.rss_match_list(p_email uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  f rss_feeds;
  p publications;
  cats text[];
  lid uuid;
  lname text;
begin
  select fe.* into f from rss_items i join rss_feeds fe on fe.id = i.feed_id where i.used_in_email_id = p_email limit 1;
  if f.id is null or not f.match_tags then return null; end if;
  select * into p from publications where topic_id = f.topic_id;
  select coalesce(array_agg(distinct lower(c)), '{}') into cats from rss_items i, unnest(i.categories) c where i.used_in_email_id = p_email;
  lname := left('RSS match ' || coalesce(nullif(f.name, ''), regexp_replace(f.url, '^https?://([^/]+).*$', '\1')), 70) || ' ' || left(f.id::text, 6);
  perform pg_advisory_xact_lock(hashtextextended('rss-match:' || f.id::text, 0));
  select id into lid from lists where workspace_id = f.workspace_id and lower(name) = lower(lname);
  if lid is null then
    insert into lists (workspace_id, name, created_by) values (f.workspace_id, lname, f.created_by) returning id into lid;
  end if;
  delete from list_members where list_id = lid;
  insert into list_members (list_id, contact_id, workspace_id)
  select lid, s.contact_id, f.workspace_id
  from subscriptions s join contacts c on c.id = s.contact_id and c.deleted_at is null
  where s.topic_id = f.topic_id and s.status = 'subscribed'
    and exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(c.fields->'tags') = 'array' then c.fields->'tags' else '[]' end) t where lower(t) = any (cats))
  on conflict do nothing;
  return lid;
end;
$$;

-- Service: what an automatic send needs. The person who added the feed sends it, or the first owner when they've left.
create or replace function public.rss_send_parts(p_email uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  f rss_feeds;
  p publications;
  who uuid;
begin
  select * into e from emails where id = p_email;
  select fe.* into f from rss_items i join rss_feeds fe on fe.id = i.feed_id where i.used_in_email_id = p_email limit 1;
  if e.id is null or f.id is null then return null; end if;
  select * into p from publications where topic_id = f.topic_id;
  select user_id into who from workspace_members where workspace_id = f.workspace_id and user_id = f.created_by;
  if who is null then select user_id into who from workspace_members where workspace_id = f.workspace_id and role = 'owner' order by created_at limit 1; end if;
  return jsonb_build_object('user', who, 'list', coalesce(rss_match_list(p_email), p.list_id), 'slug', p.slug, 'archive_on', p.archive_on, 'status', e.status, 'auto_send', f.auto_send);
end;
$$;

-- Service: an automatic send that failed (no verified domain, nobody to send to) leaves the draft and says why.
create or replace function public.rss_note(p_feed uuid, p_error text) returns void
language sql security definer set search_path = public as $$
  update rss_feeds set last_error = left(p_error, 300) where id = p_feed;
$$;

-- The brand kits for building a post on the worker (loadKits in src/lib/design/email/server.ts, as one read).
create or replace function public.newsletter_kits(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'brand_kit_id', w.brand_kit_id, 'name', w.name, 'named', w.named,
    'kits', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'tokens', k.tokens, 'logo_url', k.logo_url, 'design', k.design, 'design_live', k.design_live,
                        'book_name', k.book->>'name') order by k.created_at) from brand_kits k where k.workspace_id = p_ws), '[]'))
  from workspaces w where w.id = p_ws;
$$;

-- K19. Reports and stats ---------------------------------------------------------------------------------------------

-- Where a reader came from, kept from the signup (first time only): the signup form's page address gives the site and
-- its UTM tags. Read with the reader's joined event, so a double opt-in that confirms later still counts.
create table if not exists public.newsletter_origins (
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  site text check (length(site) <= 255),
  utm jsonb not null default '{}',
  at timestamptz not null default now(),
  primary key (topic_id, contact_id)
);
alter table public.newsletter_origins enable row level security;
drop policy if exists "members read" on public.newsletter_origins;
create policy "members read" on public.newsletter_origins for select using (is_member(workspace_id));
revoke all on public.newsletter_origins from anon;
revoke insert, update, delete on public.newsletter_origins from authenticated;

-- Service (the subscribe route): keep only the five UTM tags, short.
create or replace function public.newsletter_came_from(p_slug text, p_contact uuid, p_site text, p_utm jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  u jsonb := '{}';
  k text;
begin
  select * into p from publications where slug = p_slug;
  if p.topic_id is null or p_contact is null or not exists (select 1 from contacts where id = p_contact and workspace_id = p.workspace_id) then return; end if;
  foreach k in array array['source', 'medium', 'campaign', 'term', 'content'] loop
    if jsonb_typeof(p_utm->k) = 'string' and btrim(p_utm->>k) <> '' then u := u || jsonb_build_object(k, left(lower(btrim(p_utm->>k)), 100)); end if;
  end loop;
  if nullif(btrim(coalesce(p_site, '')), '') is null and u = '{}' then return; end if;
  insert into newsletter_origins (topic_id, contact_id, workspace_id, site, utm)
  values (p.topic_id, p_contact, p.workspace_id, left(nullif(lower(btrim(p_site)), ''), 255), u)
  on conflict (topic_id, contact_id) do nothing;
end;
$$;

-- Every change to a sent post's link, for the report.
create table if not exists public.email_link_edits (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email_id uuid not null references public.emails (id) on delete cascade,
  link int not null check (link >= 0),
  old_url text not null,
  new_url text not null check (length(new_url) <= 2000),
  by uuid references auth.users (id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists email_link_edits_email on public.email_link_edits (email_id, at);
alter table public.email_link_edits enable row level security;
drop policy if exists "members read" on public.email_link_edits;
create policy "members read" on public.email_link_edits for select using (is_member(workspace_id));
revoke all on public.email_link_edits from anon;
revoke insert, update, delete on public.email_link_edits from authenticated;

-- Edit a link after sending (Pro): readers who click later go to the new address (email_click reads emails.links and
-- each version's links). Members, on a post that went out.
create or replace function public.newsletter_link_edit(p_email uuid, p_link int, p_url text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
  u text := btrim(coalesce(p_url, ''));
  old text;
begin
  if not plan_allows(e.workspace_id, 'link_edit') then raise exception '%', plan_line('link_edit'); end if;
  if issue_sent_at(e.id) is null then raise exception 'This post hasn''t gone out yet'; end if;
  if p_link is null or p_link < 0 or p_link >= coalesce(array_length(e.links, 1), 0) then raise exception 'Link not found'; end if;
  if u !~* '^https?://[^\s/]+' or u ~ '[\s"''<>`\\]' or length(u) > 2000 then raise exception 'Enter a full address, starting with https://'; end if;
  perform 1 from emails where id = e.id for update;
  old := (select links[p_link + 1] from emails where id = e.id);
  if old = u then return jsonb_build_object('url', u, 'changed', false); end if;
  update emails set links[p_link + 1] = u where id = e.id;
  update email_variants set links[p_link + 1] = u where email_id = e.id and links[p_link + 1] = old;
  insert into email_link_edits (workspace_id, email_id, link, old_url, new_url, by) values (e.workspace_id, e.id, p_link, old, u, auth.uid());
  return jsonb_build_object('url', u, 'changed', true);
end;
$$;

-- The report's extras: link changes, whether links can be changed, and the post page's numbers. Members.
create or replace function public.newsletter_issue_more(p_email uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
begin
  return jsonb_build_object(
    'link_edit', plan_allows(e.workspace_id, 'link_edit'),
    'link_edit_lock', plan_line('link_edit'),
    'edits', coalesce((select jsonb_agg(jsonb_build_object('link', x.link, 'old_url', x.old_url, 'new_url', x.new_url, 'at', x.at,
                         'by', (select coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), u.email) from auth.users u where u.id = x.by)) order by x.at desc)
                       from email_link_edits x where x.email_id = e.id), '[]'),
    'web', jsonb_build_object(
      'views', coalesce((select sum(n) from post_views where email_id = e.id), 0),
      'signed_in', (select count(distinct c) from (select contact_id c from post_likes where email_id = e.id
                                                   union select contact_id from post_comments where email_id = e.id and contact_id is not null) x),
      'likes', (select count(*) from post_likes where email_id = e.id),
      'comments', (select count(*) from post_comments where email_id = e.id and not hidden),
      'joined', (select count(*) from subscription_events where email_id = e.id and kind = 'joined'))
  );
end;
$$;

-- The people behind one of a post's numbers. Internal.
--   opened, not_opened, clicked (p_link: one link), delivered, bounced, complained, unsubscribed.
create or replace function public.issue_people(p_email uuid, p_kind text, p_link int) returns table (contact_id uuid, at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_kind not in ('opened', 'not_opened', 'clicked', 'delivered', 'bounced', 'complained', 'unsubscribed') then raise exception 'Unknown group'; end if;
  return query
  select m.contact_id, case p_kind when 'opened' then m.first_open_at when 'clicked' then m.first_click_at when 'delivered' then m.delivered_at
                                   when 'complained' then m.complained_at when 'unsubscribed' then m.unsubscribed_at else m.sent_at end
  from email_messages m
  where m.email_id = p_email and m.contact_id is not null and m.sent_at is not null
    and case p_kind
      when 'opened' then m.first_open_at is not null and not coalesce(m.bot_open, false)
      when 'not_opened' then (m.first_open_at is null or coalesce(m.bot_open, false)) and m.first_click_at is null and m.bounced is null
      when 'clicked' then m.first_click_at is not null and (p_link is null or exists (
        select 1 from email_events v where v.message_id = m.id and v.kind = 'clicked' and (v.data->>'link')::int = p_link and coalesce((v.data->>'human')::boolean, true)))
      when 'delivered' then m.delivered_at is not null
      when 'bounced' then m.bounced is not null
      when 'complained' then m.complained_at is not null
      else m.unsubscribed_at is not null end;
end;
$$;

-- Tag people or add them to a list (a list's id, or a new list's name). Internal; answers how many people.
create or replace function public.people_apply(p_ws uuid, p_ids uuid[], p_action text, p_value text) returns int
language plpgsql security definer set search_path = public as $$
declare
  v text := btrim(coalesce(p_value, ''));
  lid uuid;
  n int;
begin
  if p_action = 'tag' then
    if v = '' or length(v) > 60 then raise exception 'Write a tag, under 60 characters'; end if;
    update contacts c set fields = jsonb_set(coalesce(c.fields, '{}'), '{tags}', to_jsonb(array(
             select distinct t from unnest(coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(c.fields->'tags') = 'array' then c.fields->'tags' else '[]' end)), '{}') || array[v]) t order by t limit 100)))
    where c.id = any (p_ids) and c.workspace_id = p_ws and c.deleted_at is null
      and not coalesce((c.fields->'tags') ? v, false);
    return (select count(*) from contacts where id = any (p_ids) and workspace_id = p_ws and deleted_at is null);
  elsif p_action = 'list' then
    if v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      select id into lid from lists where id = v::uuid and workspace_id = p_ws;
      if lid is null then raise exception 'List not found'; end if;
    else
      if v = '' or length(v) > 80 then raise exception 'Name the list, under 80 characters'; end if;
      select id into lid from lists where workspace_id = p_ws and lower(name) = lower(v);
      if lid is null then insert into lists (workspace_id, name, created_by) values (p_ws, v, auth.uid()) returning id into lid; end if;
    end if;
    insert into list_members (list_id, contact_id, workspace_id)
    select lid, c.id, p_ws from contacts c where c.id = any (p_ids) and c.workspace_id = p_ws and c.deleted_at is null
    on conflict (list_id, contact_id) do nothing;
    get diagnostics n = row_count;
    return (select count(*) from contacts where id = any (p_ids) and workspace_id = p_ws and deleted_at is null);
  end if;
  raise exception 'Unknown action';
end;
$$;

-- One page of people, newest first, with a search by email. Internal.
create or replace function public.people_page(p_ws uuid, p_rows jsonb, p_q text, p_limit int, p_offset int) returns jsonb
language sql stable security definer set search_path = public as $$
  with r as (
    select (x->>'contact_id')::uuid id, (x->>'at')::timestamptz at from jsonb_array_elements(coalesce(p_rows, '[]')) x
  ), rows as (
    select c.id, c.email, nullif(btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), '') name, r.at
    from r join contacts c on c.id = r.id and c.workspace_id = p_ws and c.deleted_at is null
    where nullif(lower(btrim(coalesce(p_q, ''))), '') is null or strpos(lower(coalesce(c.email, '')), lower(btrim(p_q))) > 0
  )
  select jsonb_build_object('total', (select count(*) from rows),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('contact_id', x.id, 'email', x.email, 'name', x.name, 'at', x.at) order by x.at desc nulls last, x.email)
                      from (select * from rows order by at desc nulls last, email limit least(greatest(coalesce(p_limit, 50), 1), 5000) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'));
$$;

-- A post's people: who opened, who didn't, who clicked (a link), bounced, complained or left. Members.
create or replace function public.newsletter_issue_people(p_email uuid, p_kind text, p_link int default null, p_q text default null,
                                                        p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
begin
  return people_page(e.workspace_id, (select coalesce(jsonb_agg(jsonb_build_object('contact_id', x.contact_id, 'at', x.at)), '[]') from issue_people(e.id, p_kind, p_link) x), p_q, p_limit, p_offset);
end;
$$;

-- Tag them or Add to list, for one of a post's groups. Members.
create or replace function public.newsletter_issue_people_act(p_email uuid, p_kind text, p_link int, p_action text, p_value text) returns int
language plpgsql security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
begin
  return people_apply(e.workspace_id, array(select distinct x.contact_id from issue_people(e.id, p_kind, p_link) x), p_action, p_value);
end;
$$;

-- When each reader engaged with this newsletter's posts: a human open or a click. Internal.
create or replace function public.newsletter_engaged_at(p_topic uuid) returns table (contact_id uuid, t timestamptz)
language sql stable security definer set search_path = public as $$
  select m.contact_id, x.t
  from email_messages m join emails e on e.id = m.email_id
  cross join lateral (values (case when not coalesce(m.bot_open, false) then m.first_open_at end), (m.first_click_at)) x(t)
  where e.topic_id = p_topic and e.kind = 'broadcast' and m.contact_id is not null and x.t is not null;
$$;

-- Readers by how they engaged in the last p_days (Kit Pro's groups). Internal.
--   new: first engaged in the range. regular: engaged in the range and in the 90 days before it.
--   back: engaged in the range after 90 days or more without. quiet: engaged in the span before the range, not in it,
--   and still subscribed.
create or replace function public.newsletter_engagement(p_topic uuid, p_days int) returns table (contact_id uuid, grp text)
language sql stable security definer set search_path = public as $$
  with s as (select now() - make_interval(days => p_days) since),
  per as (
    select g.contact_id,
      bool_or(g.t >= s.since) now_,
      bool_or(g.t < s.since) before_,
      bool_or(g.t < s.since and g.t >= s.since - interval '90 days') recent_,
      bool_or(g.t < s.since and g.t >= s.since - make_interval(days => p_days)) prev_
    from newsletter_engaged_at(p_topic) g, s group by g.contact_id, s.since
  )
  select per.contact_id, case
      when now_ and not before_ then 'new'
      when now_ and recent_ then 'regular'
      when now_ then 'back'
      else 'quiet' end
  from per
  where now_ or (prev_ and exists (select 1 from subscriptions x where x.topic_id = p_topic and x.contact_id = per.contact_id and x.status = 'subscribed'));
$$;

-- The first time each reader joined, the last 12 months. Internal.
create or replace function public.newsletter_firsts(p_topic uuid) returns table (contact_id uuid, joined timestamptz)
language sql stable security definer set search_path = public as $$
  select contact_id, min(at) from subscription_events
  where topic_id = p_topic and kind = 'joined' and contact_id is not null
  group by contact_id
  having min(at) >= date_trunc('month', now()) - interval '11 months';
$$;

-- Whether a reader was subscribed at a time: their last change by then was joining. Internal.
create or replace function public.newsletter_subscribed_at(p_topic uuid, p_contact uuid, p_at timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select kind = 'joined' from subscription_events where topic_id = p_topic and contact_id = p_contact and at <= p_at order by at desc, id desc limit 1), false);
$$;

-- The Stats page's extras: net change by day, how long readers stay, where they came from (site and UTM), and on
-- Pro the engagement groups and the 12-month cohort table. Members.
create or replace function public.publication_stats_more(p_topic uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  days int := case when p_days in (7, 30, 90) then p_days else 30 end;
  since timestamptz := now() - make_interval(days => days);
  pro boolean;
  top constant int := 10;
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  pro := plan_allows(ws, 'stats_cohorts');
  return jsonb_build_object(
    'days', days,
    'net', (select jsonb_agg(jsonb_build_object('d', d::date,
              'joined', (select count(*) from subscription_events e where e.topic_id = p_topic and e.kind = 'joined' and e.at::date = d::date),
              'left', (select count(*) from subscription_events e where e.topic_id = p_topic and e.kind = 'left' and e.at::date = d::date)) order by d)
            from generate_series(current_date - (days - 1), current_date, interval '1 day') d),
    'avg_days', (select round(avg(extract(epoch from (coalesce(l.left_at, now()) - f.j)) / 86400))::int
                 from (select contact_id, min(at) j from subscription_events where topic_id = p_topic and kind = 'joined' and contact_id is not null group by contact_id) f
                 left join lateral (select max(at) left_at from subscription_events x where x.topic_id = p_topic and x.contact_id = f.contact_id and x.kind = 'left'
                                    and not exists (select 1 from subscriptions s where s.topic_id = p_topic and s.contact_id = f.contact_id and s.status = 'subscribed')) l on true),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('key', k, 'n', c) order by c desc, k) from (
                select o.site k, count(*) c from subscription_events e join newsletter_origins o on o.topic_id = e.topic_id and o.contact_id = e.contact_id
                where e.topic_id = p_topic and e.kind = 'joined' and e.at >= since and o.site is not null group by o.site order by c desc, k limit top) x), '[]'),
    'utm', (select jsonb_object_agg(f, coalesce((select jsonb_agg(jsonb_build_object('key', k, 'n', c) order by c desc, k) from (
                select o.utm->>f k, count(*) c from subscription_events e join newsletter_origins o on o.topic_id = e.topic_id and o.contact_id = e.contact_id
                where e.topic_id = p_topic and e.kind = 'joined' and e.at >= since and o.utm ? f group by 1 order by c desc, k limit top) x), '[]'))
            from unnest(array['source', 'medium', 'campaign', 'term', 'content']) f),
    'pro', pro,
    'lock', plan_line('stats_cohorts'),
    'engagement', case when pro then (select jsonb_build_object(
        'new', count(*) filter (where grp = 'new'), 'regular', count(*) filter (where grp = 'regular'),
        'back', count(*) filter (where grp = 'back'), 'quiet', count(*) filter (where grp = 'quiet'))
      from newsletter_engagement(p_topic, days)) end,
    'cohorts', case when pro then coalesce((
      select jsonb_agg(jsonb_build_object('month', to_char(cm, 'YYYY-MM'), 'joined', (select count(*) from newsletter_firsts(p_topic) f where date_trunc('month', f.joined) = cm),
        'cells', (select coalesce(jsonb_agg(jsonb_build_object('k', k,
            'subscribed', (select count(*) from newsletter_firsts(p_topic) f where date_trunc('month', f.joined) = cm
                             and newsletter_subscribed_at(p_topic, f.contact_id, least(now(), cm + make_interval(months => k + 1)))),
            'opened', (select count(distinct f.contact_id) from newsletter_firsts(p_topic) f join newsletter_engaged_at(p_topic) g on g.contact_id = f.contact_id
                         where date_trunc('month', f.joined) = cm and g.t >= cm + make_interval(months => k) and g.t < cm + make_interval(months => k + 1))) order by k), '[]')
          from generate_series(0, (extract(year from age(date_trunc('month', now()), cm)) * 12 + extract(month from age(date_trunc('month', now()), cm)))::int) k)) order by cm)
      from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') cm), '[]') end
  );
end;
$$;

-- The readers behind a chart on Stats. Internal.
--   joined, left (p_key: a day, or null for the range), source (p_key: a source), site, utm_source … utm_content,
--   engagement (p_key: new, regular, back, quiet; Pro), cohort (p_key: YYYY-MM, still subscribed; Pro).
create or replace function public.stats_people(p_topic uuid, p_group text, p_key text, p_days int) returns table (contact_id uuid, at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  days int := case when p_days in (7, 30, 90) then p_days else 30 end;
  since timestamptz := now() - make_interval(days => days);
begin
  if p_group in ('engagement', 'cohort') and not plan_allows(ws, 'stats_cohorts') then raise exception '%', plan_line('stats_cohorts'); end if;
  if p_group in ('joined', 'left') then
    return query select distinct on (e.contact_id) e.contact_id, e.at from subscription_events e
      where e.topic_id = p_topic and e.kind = p_group and e.contact_id is not null and e.at >= since and (p_key is null or e.at::date = p_key::date)
      order by e.contact_id, e.at desc;
  elsif p_group = 'source' then
    return query select distinct on (e.contact_id) e.contact_id, e.at from subscription_events e
      where e.topic_id = p_topic and e.kind = 'joined' and e.contact_id is not null and e.at >= since and e.source = p_key order by e.contact_id, e.at desc;
  elsif p_group = 'site' or p_group in ('utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content') then
    return query select distinct on (e.contact_id) e.contact_id, e.at from subscription_events e
      join newsletter_origins o on o.topic_id = e.topic_id and o.contact_id = e.contact_id
      where e.topic_id = p_topic and e.kind = 'joined' and e.at >= since
        and case when p_group = 'site' then o.site = p_key else o.utm->>substr(p_group, 5) = p_key end
      order by e.contact_id, e.at desc;
  elsif p_group = 'engagement' then
    if p_key not in ('new', 'regular', 'back', 'quiet') then raise exception 'Unknown group'; end if;
    return query select g.contact_id, (select max(x.t) from newsletter_engaged_at(p_topic) x where x.contact_id = g.contact_id)
      from newsletter_engagement(p_topic, days) g where g.grp = p_key;
  elsif p_group = 'cohort' then
    return query select f.contact_id, f.joined from newsletter_firsts(p_topic) f
      where to_char(f.joined, 'YYYY-MM') = p_key and newsletter_subscribed_at(p_topic, f.contact_id, now());
  else
    raise exception 'Unknown group';
  end if;
end;
$$;

create or replace function public.publication_people(p_topic uuid, p_group text, p_key text, p_days int, p_q text default null,
                                                   p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return people_page(ws, (select coalesce(jsonb_agg(jsonb_build_object('contact_id', x.contact_id, 'at', x.at)), '[]') from stats_people(p_topic, p_group, p_key, p_days) x), p_q, p_limit, p_offset);
end;
$$;

create or replace function public.publication_people_act(p_topic uuid, p_group text, p_key text, p_days int, p_action text, p_value text) returns int
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return people_apply(ws, array(select distinct x.contact_id from stats_people(p_topic, p_group, p_key, p_days) x), p_action, p_value);
end;
$$;

-- Every post's numbers, for the CSV on every plan. Members.
create or replace function public.publication_posts_export(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id, 'subject', e.subject, 'at', coalesce(p.published_at, issue_sent_at(e.id)), 'audience', coalesce(p.audience, 'everyone'),
      'sent', c.sent, 'delivered', c.delivered, 'opened', c.opened, 'clicked', c.clicked, 'unsubscribed', c.unsubscribed,
      'bounced', c.bounced, 'complained', c.complained,
      'views', coalesce((select sum(n) from post_views v where v.email_id = e.id), 0),
      'likes', (select count(*) from post_likes l where l.email_id = e.id),
      'comments', (select count(*) from post_comments k where k.email_id = e.id and not k.hidden),
      'joined', (select count(*) from subscription_events s where s.email_id = e.id and s.kind = 'joined'))
      order by coalesce(p.published_at, issue_sent_at(e.id)) desc nulls last)
    from emails e
    left join posts p on p.email_id = e.id
    cross join lateral (select count(*) filter (where sent_at is not null) sent, count(*) filter (where delivered_at is not null) delivered,
        count(*) filter (where first_open_at is not null and not coalesce(bot_open, false)) opened, count(*) filter (where first_click_at is not null) clicked,
        count(*) filter (where unsubscribed_at is not null) unsubscribed, count(*) filter (where bounced is not null) bounced,
        count(*) filter (where complained_at is not null) complained
      from email_messages m where m.email_id = e.id) c
    where e.topic_id = p_topic and e.kind = 'broadcast' and (p.published_at is not null or e.status in ('sending', 'sent'))), '[]');
end;
$$;

-- K20. Deliverability ------------------------------------------------------------------------------------------------

-- A custom tracking domain (Pro): the links and the open pixel in this workspace's emails use it once it's active.
-- The app adds and checks it (src/app/api/tracking-domain/route.ts); the worker checks it again every 30 minutes.
create table if not exists public.tracking_domains (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  hostname text not null unique check (hostname ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' and length(hostname) <= 253),
  status text not null default 'pending' check (status in ('pending', 'active', 'failed')),
  dns_ok boolean not null default false,
  cert_ok boolean not null default false,
  last_error text check (length(last_error) <= 300),
  checked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.tracking_domains enable row level security;
drop policy if exists "members read" on public.tracking_domains;
create policy "members read" on public.tracking_domains for select using (is_member(workspace_id));
revoke all on public.tracking_domains from anon;
revoke insert, update, delete on public.tracking_domains from authenticated;

create or replace function public.tracking_domains_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not plan_allows(NEW.workspace_id, 'tracking_domain') then raise exception '%', plan_line('tracking_domain'); end if;
  return NEW;
end;
$$;
drop trigger if exists tracking_domains_plan on public.tracking_domains;
create trigger tracking_domains_plan before insert on public.tracking_domains for each row execute function public.tracking_domains_plan();

-- The address the worker builds tracked links on: the active tracking domain while the plan has it, else null.
create or replace function public.tracking_base(p_ws uuid) returns text
language sql stable security definer set search_path = public as $$
  select 'https://' || hostname from tracking_domains where workspace_id = p_ws and status = 'active' and plan_allows(p_ws, 'tracking_domain');
$$;

-- Inbox health (Pro): the last 30 days' bounces and complaints by mailbox provider, from the recipients' domains.
-- Google's spam limit is 0.3%; a provider over 0.1% is a warning. Members.
create or replace function public.inbox_provider(p_email text) returns text
language sql immutable set search_path = public as $$
  select case
    when d in ('gmail.com', 'googlemail.com') then 'Gmail'
    when d in ('outlook.com', 'hotmail.com', 'live.com', 'msn.com') or d ~ '^(hotmail|outlook|live)\.[a-z.]+$' then 'Outlook'
    when d in ('aol.com', 'ymail.com', 'rocketmail.com') or d ~ '^yahoo\.[a-z.]+$' then 'Yahoo'
    when d in ('icloud.com', 'me.com', 'mac.com') then 'Apple'
    else 'Others' end
  from (select lower(split_part(coalesce(p_email, ''), '@', 2)) d) x;
$$;

create or replace function public.inbox_health(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pro boolean;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  pro := plan_allows(p_ws, 'inbox_health');
  if not pro then return jsonb_build_object('allowed', false, 'lock', plan_line('inbox_health')); end if;
  return (
    with p as (
      select inbox_provider(m.to_email) name, count(*) sent, count(*) filter (where m.bounced is not null) bounced,
        count(*) filter (where m.complained_at is not null) complained
      from email_messages m where m.workspace_id = p_ws and m.sent_at > now() - interval '30 days'
      group by 1
    )
    select jsonb_build_object('allowed', true, 'limit', 0.003, 'warn', 0.001,
      'sent', coalesce(sum(sent), 0), 'bounced', coalesce(sum(bounced), 0), 'complained', coalesce(sum(complained), 0),
      'providers', coalesce(jsonb_agg(jsonb_build_object('name', name, 'sent', sent, 'bounced', bounced, 'complained', complained)
                                       order by array_position(array['Gmail', 'Outlook', 'Yahoo', 'Apple', 'Others'], name)), '[]'),
      'warning', coalesce(bool_or(sent > 0 and complained::numeric / sent > 0.001), false))
    from p);
end;
$$;

-- Grants --------------------------------------------------------------------------------------------------------------

do $$
declare
  f text;
begin
  -- Service only: the worker, the API routes and functions other functions call.
  foreach f in array array[
    'newsletter_caps(text)', 'rss_next_at(int[], time, text, timestamptz)', 'rss_due(int)', 'rss_feed_for_check(uuid)',
    'rss_checked(uuid, boolean, jsonb)', 'rss_items_add(uuid, jsonb)', 'rss_take(uuid)', 'rss_feed_json(uuid)',
    'rss_post_make(uuid, uuid[], text, jsonb)', 'rss_items_skip(uuid, uuid[])', 'rss_match_list(uuid)', 'rss_send_parts(uuid)',
    'rss_note(uuid, text)', 'newsletter_kits(uuid)', 'newsletter_came_from(text, uuid, text, jsonb)', 'issue_people(uuid, text, int)',
    'people_apply(uuid, uuid[], text, text)', 'people_page(uuid, jsonb, text, int, int)', 'newsletter_engaged_at(uuid)',
    'newsletter_engagement(uuid, int)', 'newsletter_firsts(uuid)', 'newsletter_subscribed_at(uuid, uuid, timestamptz)',
    'stats_people(uuid, text, text, int)', 'tracking_domains_plan()', 'tracking_base(uuid)', 'inbox_provider(text)']
  loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  -- Members, each checking the caller.
  foreach f in array array[
    'rss_feed_save(uuid, uuid, jsonb)', 'rss_feed_delete(uuid)', 'rss_feed_pause(uuid, boolean)', 'rss_feeds_read(uuid)',
    'newsletter_link_edit(uuid, int, text)', 'newsletter_issue_more(uuid)', 'newsletter_issue_people(uuid, text, int, text, int, int)',
    'newsletter_issue_people_act(uuid, text, int, text, text)', 'publication_stats_more(uuid, int)',
    'publication_people(uuid, text, text, int, text, int, int)', 'publication_people_act(uuid, text, text, int, text, text)',
    'publication_posts_export(uuid)', 'inbox_health(uuid)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
