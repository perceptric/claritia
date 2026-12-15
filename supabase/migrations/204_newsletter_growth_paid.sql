-- Newsletters v4, stage K-E (docs/transactional-newsletter-v4-plan.md K13 to K17, docs/v4-ke.md):
--   K13 recommendations: up to 20, pinned and smart slots, Discover with filters, Block, a join link in emails and a
--       report per recommendation.
--   K14 referrals: a hub for each reader, merge values, reward kinds (download, coupon, free months, by hand) given
--       once with an email, and fraud checks (a join counts after 7 days, throwaway addresses and held referrers don't).
--   K15 paid: tiers, perks, trials, discounts, gifts, tips, digital products with download links, failed payments and
--       revenue. Every payment is on the team's own Stripe account (Connect), as 194.
--   K16 sponsors: the Sponsor block's sponsors, their clicks and a read-only report page.
--   K17 welcome series: the facts a welcome email's Skip if reads, and each email's numbers.
-- Emails these parts send (a reward, a gift to claim, a download link, a trial ending) are queued as newsletter_notice
-- jobs; the worker writes each one (src/lib/newsletters/notices.ts) and sends it with newsletter_notice_send.

-- K13 Recommendations ------------------------------------------------------------------------------------------------

alter table public.publications add column if not exists category text not null default '' check (length(category) <= 40);
alter table public.publications add column if not exists language text not null default 'en' check (language ~ '^[a-z]{2}$');
alter table public.publications add column if not exists country text not null default '' check (country = '' or country ~ '^[A-Z]{2}$');
alter table public.publications add column if not exists smart_recs boolean not null default true;
alter table public.publication_recommendations add column if not exists pinned boolean not null default false;

create table if not exists public.publication_blocks (
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  blocked_topic uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (topic_id, blocked_topic),
  check (topic_id <> blocked_topic)
);
create index if not exists publication_blocks_other on public.publication_blocks (blocked_topic);
alter table public.publication_blocks enable row level security;
drop policy if exists "members read" on public.publication_blocks;
create policy "members read" on public.publication_blocks for select using (is_member(workspace_id));
revoke all on public.publication_blocks from anon;
revoke insert, update, delete on public.publication_blocks from authenticated;

-- Whether either newsletter blocked the other: then neither shows anywhere for the other.
create or replace function public.publication_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from publication_blocks where (topic_id = a and blocked_topic = b) or (topic_id = b and blocked_topic = a));
$$;

-- Readers a newsletter's recommendation sent: joins with via_topic, and how many are still subscribed after 30 days.
create or replace function public.recommendation_sent(p_to uuid, p_via uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'n', count(distinct e.contact_id),
    'kept', count(distinct e.contact_id) filter (where e.at <= now() - interval '30 days'
      and exists (select 1 from subscriptions s where s.topic_id = e.topic_id and s.contact_id = e.contact_id and s.status = 'subscribed')),
    'old', count(distinct e.contact_id) filter (where e.at <= now() - interval '30 days'))
  from subscription_events e where e.topic_id = p_to and e.via_topic = p_via and e.kind = 'joined';
$$;

-- Turn a recommendation on or off. Members. Up to 20, never one that's blocked either way.
create or replace function public.publication_recommend(p_topic uuid, p_to uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  if p_on then
    if not exists (select 1 from publications where topic_id = p_to and archive_on and recommendable) then raise exception 'That newsletter can''t be recommended'; end if;
    if p_to = p_topic then raise exception 'Pick another newsletter'; end if;
    if publication_blocked(p_topic, p_to) then raise exception 'That newsletter can''t be recommended'; end if;
    if (select count(*) from publication_recommendations where from_topic = p_topic) >= 20
       and not exists (select 1 from publication_recommendations where from_topic = p_topic and to_topic = p_to) then
      raise exception 'Up to 20 recommendations';
    end if;
    insert into publication_recommendations (from_topic, to_topic) values (p_topic, p_to) on conflict do nothing;
  else
    delete from publication_recommendations where from_topic = p_topic and to_topic = p_to;
  end if;
end;
$$;

-- Pin a recommendation: pinned ones always show. Members.
create or replace function public.publication_recommend_pin(p_topic uuid, p_to uuid, p_pinned boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  if p_pinned and (select count(*) from publication_recommendations where from_topic = p_topic and pinned and to_topic <> p_to) >= 5 then
    raise exception 'Up to 5 pinned';
  end if;
  update publication_recommendations set pinned = coalesce(p_pinned, false) where from_topic = p_topic and to_topic = p_to;
end;
$$;

-- Block or unblock another newsletter. Blocking ends recommendations both ways. Members.
create or replace function public.publication_block(p_topic uuid, p_other uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  if p_other = p_topic or not exists (select 1 from publications where topic_id = p_other) then raise exception 'Pick another newsletter'; end if;
  if p_on then
    insert into publication_blocks (topic_id, blocked_topic, workspace_id) values (p_topic, p_other, ws) on conflict do nothing;
    delete from publication_recommendations where (from_topic = p_topic and to_topic = p_other) or (from_topic = p_other and to_topic = p_topic);
  else
    delete from publication_blocks where topic_id = p_topic and blocked_topic = p_other;
  end if;
end;
$$;

-- Recommendation settings: smart slots on or off, and the topic, language and country Discover filters by. Members.
create or replace function public.publication_recs_settings(p_topic uuid, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  v jsonb := coalesce(p_values, '{}');
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  if v ? 'language' and coalesce(v->>'language', '') !~ '^[a-z]{2}$' then raise exception 'Pick a language'; end if;
  if v ? 'country' and coalesce(v->>'country', '') !~ '^([A-Z]{2})?$' then raise exception 'Pick a country'; end if;
  if v ? 'category' and length(coalesce(v->>'category', '')) > 40 then raise exception 'Topic is too long'; end if;
  update publications set
    smart_recs = coalesce((v->>'smart_recs')::boolean, smart_recs),
    language = coalesce(v->>'language', language),
    country = coalesce(v->>'country', country),
    category = coalesce(btrim(v->>'category'), category)
  where topic_id = p_topic;
end;
$$;

-- Discover: recommendable newsletters with their site on, by name, topic, language, country and size
-- (small: under 1,000 readers, mid: 1,000 to 10,000, big: over 10,000). Members of p_topic. Up to 30.
create or replace function public.publication_discover(p_topic uuid, p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  f jsonb := coalesce(p_filters, '{}');
  q text := replace(replace(btrim(coalesce(f->>'q', '')), '%', ''), '_', '');
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_agg(x order by (x->>'readers')::int desc, x->>'name') from (
      select jsonb_build_object('topic_id', p.topic_id, 'slug', p.slug, 'name', t.name, 'description', p.description, 'logo_url', p.logo_url,
               'category', p.category, 'language', p.language, 'country', p.country, 'readers', r.n,
               'added', exists (select 1 from publication_recommendations m where m.from_topic = p_topic and m.to_topic = p.topic_id),
               'recommends_you', exists (select 1 from publication_recommendations m where m.from_topic = p.topic_id and m.to_topic = p_topic)) x
      from publications p join topics t on t.id = p.topic_id
      cross join lateral (select count(*)::int n from subscriptions s where s.topic_id = p.topic_id and s.status = 'subscribed') r
      where p.archive_on and p.recommendable and p.topic_id <> p_topic and not publication_blocked(p_topic, p.topic_id)
        and (q = '' or t.name ilike '%' || q || '%' or p.slug ilike '%' || q || '%' or p.description ilike '%' || q || '%')
        and (coalesce(f->>'category', '') = '' or lower(p.category) = lower(f->>'category'))
        and (coalesce(f->>'language', '') = '' or p.language = f->>'language')
        and (coalesce(f->>'country', '') = '' or p.country = f->>'country')
        and (coalesce(f->>'size', '') = '' or (f->>'size' = 'small' and r.n < 1000) or (f->>'size' = 'mid' and r.n between 1000 and 10000) or (f->>'size' = 'big' and r.n > 10000))
      order by r.n desc, t.name
      limit 30
    ) y
  ), '[]'::jsonb);
end;
$$;

-- The Grow page's recommendations: both sides with each one's report, the blocked ones, and the settings. Members.
create or replace function public.publication_recommendations_read(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'recommendable', p.recommendable, 'smart_recs', p.smart_recs, 'category', p.category, 'language', p.language, 'country', p.country,
    'mine', coalesce((
      select jsonb_agg(jsonb_build_object('topic_id', o.topic_id, 'slug', o.slug, 'name', t.name, 'description', o.description, 'logo_url', o.logo_url,
               'on', o.archive_on and o.recommendable, 'pinned', r.pinned,
               'sent_you', (recommendation_sent(p_topic, o.topic_id)->>'n')::int,
               'you_sent', (recommendation_sent(o.topic_id, p_topic)->>'n')::int,
               'report', jsonb_build_object('sent_you', recommendation_sent(p_topic, o.topic_id), 'you_sent', recommendation_sent(o.topic_id, p_topic)),
               'recommends_you', exists (select 1 from publication_recommendations b where b.from_topic = o.topic_id and b.to_topic = p_topic))
             order by r.pinned desc, r.at)
      from publication_recommendations r join publications o on o.topic_id = r.to_topic join topics t on t.id = o.topic_id
      where r.from_topic = p_topic
    ), '[]'::jsonb),
    'theirs', coalesce((
      select jsonb_agg(jsonb_build_object('topic_id', o.topic_id, 'slug', o.slug, 'name', t.name, 'logo_url', o.logo_url,
               'sent_you', (recommendation_sent(p_topic, o.topic_id)->>'n')::int,
               'you_recommend', exists (select 1 from publication_recommendations b where b.from_topic = p_topic and b.to_topic = o.topic_id)) order by r.at)
      from publication_recommendations r join publications o on o.topic_id = r.from_topic join topics t on t.id = o.topic_id
      where r.to_topic = p_topic
    ), '[]'::jsonb),
    'blocked', coalesce((
      select jsonb_agg(jsonb_build_object('topic_id', o.topic_id, 'name', t.name, 'logo_url', o.logo_url) order by b.at desc)
      from publication_blocks b join publications o on o.topic_id = b.blocked_topic join topics t on t.id = o.topic_id
      where b.topic_id = p_topic
    ), '[]'::jsonb)
  );
end;
$$;

-- What the after-signup page and a signup form offer: up to 5. Pinned first, then the newsletter's other picks; with
-- smart slots on, the open places go to the best of its picks and of other newsletters in its language, ranked by
-- readers each one sent this newsletter. Never one the reader (by email) gets already, or one blocked either way.
-- Service only.
create or replace function public.newsletter_recommended(p_slug text, p_email_clean text) returns jsonb
language sql stable security definer set search_path = public as $$
  with f as (select * from publications where slug = lower(btrim(coalesce(p_slug, '')))),
  cand as (
    select o.topic_id, coalesce(r.pinned, false) pinned, r.at, (r.to_topic is not null) picked,
           (select count(*) from subscription_events e where e.topic_id = f.topic_id and e.via_topic = o.topic_id and e.kind = 'joined') sent
    from f join publications o on o.topic_id <> f.topic_id and o.archive_on and o.recommendable
    left join publication_recommendations r on r.from_topic = f.topic_id and r.to_topic = o.topic_id
    where (r.to_topic is not null or (f.smart_recs and o.language = f.language))
      and not publication_blocked(f.topic_id, o.topic_id)
      and not exists (select 1 from subscriptions s join contacts c on c.id = s.contact_id
                      where s.topic_id = o.topic_id and s.status = 'subscribed' and c.email_clean = lower(btrim(coalesce(p_email_clean, ''))))
  ),
  picked as (
    select c.*, row_number() over (order by c.pinned desc,
             case when (select smart_recs from f) then c.sent end desc nulls last,
             c.picked desc, c.at nulls last, c.topic_id) k
    from cand c
  )
  select coalesce(jsonb_agg(jsonb_build_object('topic_id', o.topic_id, 'slug', o.slug, 'name', t.name, 'description', o.description, 'logo_url', o.logo_url,
           'pinned', x.pinned, 'readers', (select count(*) from subscriptions s where s.topic_id = o.topic_id and s.status = 'subscribed')) order by x.k), '[]'::jsonb)
  from picked x join publications o on o.topic_id = x.topic_id join topics t on t.id = o.topic_id
  where x.k <= 5;
$$;

-- The pinned recommendations for the Recommendations block in the writer. Members.
create or replace function public.publication_pinned(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('topic_id', o.topic_id, 'slug', o.slug, 'name', t.name, 'description', o.description, 'logo_url', o.logo_url) order by r.at)
    from publication_recommendations r join publications o on o.topic_id = r.to_topic join topics t on t.id = o.topic_id
    where r.from_topic = p_topic and r.pinned and o.archive_on and o.recommendable
  ), '[]'::jsonb);
end;
$$;

-- A join from a Recommendations block in an email: the message's newsletter must recommend p_to. The reader joins
-- with source recommendation, via the newsletter that sent the email. Service only (the /j route, after the reader
-- pressed Join on the page).
create or replace function public.newsletter_recjoin(p_message uuid, p_to uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m email_messages;
  t uuid;
  o publications;
  c contacts;
begin
  select * into m from email_messages where id = p_message;
  if m.id is null or m.contact_id is null then return null; end if;
  select coalesce(e.topic_id, (select p.topic_id from workflow_emails w join publications p on p.welcome_workflow = w.workflow_id where w.email_id = e.id limit 1))
    into t from emails e where e.id = m.email_id;
  select * into o from publications where topic_id = p_to and archive_on and recommendable;
  if t is null or o.topic_id is null or publication_blocked(t, p_to)
     or not exists (select 1 from publication_recommendations where from_topic = t and to_topic = p_to) then
    return null;
  end if;
  select * into c from contacts where id = m.contact_id and deleted_at is null;
  if c.id is null or c.email_clean is null then return null; end if;
  return newsletter_subscribe(o.slug, jsonb_build_object('email', c.email, 'email_clean', c.email_clean, 'email_class', c.email_class, 'first_name', c.first_name),
                              'recommendation', jsonb_build_object('via_topic', t))
         || jsonb_build_object('to_slug', o.slug, 'to_name', (select name from topics where id = p_to), 'logo_url', o.logo_url);
end;
$$;

-- K14 Referrals ------------------------------------------------------------------------------------------------------

alter table public.referral_rewards add column if not exists kind text not null default 'manual' check (kind in ('manual', 'download', 'coupon', 'months'));
alter table public.referral_rewards add column if not exists value text check (value is null or length(value) <= 80);
-- 'stripe': free months for a reader who pays on Stripe now; the team gives them from Grow (the API extends the plan).
alter table public.referral_rewards add column if not exists needs text check (needs is null or needs = 'stripe');

-- Each referred friend, judged once 7 days after joining: counted, or why not.
create table if not exists public.referral_joins (
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  referrer uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  counted boolean not null,
  reason text check (reason is null or reason in ('disposable', 'left', 'blocked')),
  judged_at timestamptz not null default now(),
  primary key (topic_id, contact_id)
);
create index if not exists referral_joins_referrer on public.referral_joins (topic_id, referrer) where counted;
alter table public.referral_joins enable row level security;
drop policy if exists "members read" on public.referral_joins;
create policy "members read" on public.referral_joins for select using (is_member(workspace_id));
revoke all on public.referral_joins from anon;
revoke insert, update, delete on public.referral_joins from authenticated;

-- A referrer with more than 50 referred joins in a day, held for the team to look at.
create table if not exists public.referral_holds (
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  held_at timestamptz not null default now(),
  decided_at timestamptz,
  decision text check (decision is null or decision in ('ok', 'blocked')),
  primary key (topic_id, contact_id)
);
alter table public.referral_holds enable row level security;
drop policy if exists "members read" on public.referral_holds;
create policy "members read" on public.referral_holds for select using (is_member(workspace_id));
revoke all on public.referral_holds from anon;
revoke insert, update, delete on public.referral_holds from authenticated;

-- At each referred join: hold a referrer passing 50 in a day. Rewards are earned later, by referral_judge.
create or replace function public.referral_earn() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind <> 'joined' or new.referrer is null then return new; end if;
  if (select count(distinct contact_id) from subscription_events
      where topic_id = new.topic_id and referrer = new.referrer and kind = 'joined' and at > now() - interval '1 day') > 50 then
    insert into referral_holds (topic_id, contact_id, workspace_id) values (new.topic_id, new.referrer, new.workspace_id) on conflict do nothing;
  end if;
  return new;
end;
$$;

-- Referral settings: on or off, and up to 5 steps [{ n, reward, kind, value }]. kind: manual (sent by hand),
-- download (value: a product of this newsletter), coupon (value: a discount of this newsletter), months (value: 1 to
-- 12 free months of paid). Owner.
create or replace function public.publication_referrals_save(p_topic uuid, p_on boolean, p_steps jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  s jsonb;
  k text;
  val text;
  clean jsonb := '[]'::jsonb;
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(ws) then raise exception 'Only the workspace owner can change newsletters'; end if;
  if p_steps is not null then
    if jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) > 5 then raise exception 'Up to 5 steps'; end if;
    for s in select * from jsonb_array_elements(p_steps) loop
      if coalesce(s->>'n', '') !~ '^[0-9]{1,5}$' or (s->>'n')::int < 1 then raise exception 'Each step needs a number of friends'; end if;
      if btrim(coalesce(s->>'reward', '')) = '' or length(s->>'reward') > 120 then raise exception 'Name each reward, under 120 characters'; end if;
      k := coalesce(nullif(s->>'kind', ''), 'manual');
      val := nullif(btrim(coalesce(s->>'value', '')), '');
      if k not in ('manual', 'download', 'coupon', 'months') then raise exception 'Pick a reward kind'; end if;
      if k = 'download' and (val is null or val !~ '^[0-9a-f-]{36}$' or not exists (select 1 from products where id = val::uuid and topic_id = p_topic)) then
        raise exception 'Pick a product for the download';
      end if;
      if k = 'coupon' and (val is null or val !~ '^[0-9a-f-]{36}$' or not exists (select 1 from publication_coupons where id = val::uuid and topic_id = p_topic)) then
        raise exception 'Pick a discount';
      end if;
      if k = 'months' and (val is null or val !~ '^[0-9]{1,2}$' or val::int not between 1 and 12) then raise exception 'Free months go from 1 to 12'; end if;
      if k = 'manual' then val := null; end if;
      clean := clean || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('n', (s->>'n')::int, 'reward', btrim(s->>'reward'), 'kind', k, 'value', val)));
    end loop;
    select coalesce(jsonb_agg(x order by (x->>'n')::int), '[]'::jsonb) into clean from jsonb_array_elements(clean) x;
  end if;
  update publications set referrals_on = coalesce(p_on, referrals_on), referral_steps = coalesce(clean, referral_steps)
  where topic_id = p_topic and (p_steps is not null or p_on is not null);
end;
$$;

-- Friends that count for a referrer.
create or replace function public.referral_count(p_topic uuid, p_contact uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from referral_joins where topic_id = p_topic and referrer = p_contact and counted;
$$;

-- Joins waiting to be judged: 7 days or more after the join, the referrer not held, referrals on. The worker checks
-- each address against the throwaway list (src/lib/email/lists/disposable.txt) and calls referral_judge. Service only.
create or replace function public.referral_due(p_limit int default 500) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('topic_id', x.topic_id, 'contact_id', x.contact_id, 'referrer', x.referrer, 'email', x.email_clean)), '[]'::jsonb)
  from (
    select distinct on (e.topic_id, e.contact_id) e.topic_id, e.contact_id, e.referrer, c.email_clean
    from subscription_events e
    join publications p on p.topic_id = e.topic_id and p.referrals_on
    join contacts c on c.id = e.contact_id
    where e.kind = 'joined' and e.referrer is not null and e.at <= now() - interval '7 days'
      and not exists (select 1 from referral_joins j where j.topic_id = e.topic_id and j.contact_id = e.contact_id)
      and not exists (select 1 from referral_holds h where h.topic_id = e.topic_id and h.contact_id = e.referrer and h.decision is null)
    order by e.topic_id, e.contact_id, e.at
    limit least(greatest(coalesce(p_limit, 500), 1), 2000)
  ) x;
$$;

-- Queue an email this stage sends. Keyed, so the same notice is queued once.
create or replace function public.newsletter_notice_queue(p_ws uuid, p_key text, p_payload jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from jobs where workspace_id = p_ws and kind = 'newsletter_notice' and key = left(p_key, 200)) then return; end if;
  perform enqueue_job(p_ws, 'newsletter_notice', left(p_key, 200), p_payload, 0, 5);
end;
$$;

-- Give free paid days without a member (a gift claimed, a referral reward). Never shortens a plan.
create or replace function public.paid_gift_give(p_topic uuid, p_contact uuid, p_days int) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  d int := least(greatest(coalesce(p_days, 30), 1), 400);
begin
  insert into paid_subscriptions (topic_id, contact_id, workspace_id, plan, status, amount_cents, current_period_end)
  values (p_topic, p_contact, ws, 'gift', 'active', 0, now() + make_interval(days => d))
  on conflict (topic_id, contact_id) do update set plan = 'gift', status = 'active', amount_cents = 0,
    current_period_end = greatest(coalesce(paid_subscriptions.current_period_end, now()), now()) + make_interval(days => d), canceled_at = null, updated_at = now()
  where paid_subscriptions.plan = 'gift' or not paid_now(paid_subscriptions);
end;
$$;

-- A download link for a sale: 7 days, 5 uses.
create or replace function public.download_link_new(p_sale uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  tok text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into download_links (token, sale_id) values (tok, p_sale);
  return tok;
end;
$$;

-- Each step the referrer has reached, earned once; free months and downloads are given at once, and each earned
-- reward queues the reader's email (and the team's, for a reward sent by hand).
create or replace function public.referral_rewards_check(p_topic uuid, p_referrer uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  total int := referral_count(p_topic, p_referrer);
  s jsonb;
  k text;
  val text;
  n int := 0;
  made boolean;
  sale uuid;
  extra jsonb;
  pays boolean;
  owner_email text;
begin
  select * into p from publications where topic_id = p_topic;
  for s in select * from jsonb_array_elements(p.referral_steps) loop
    continue when coalesce(s->>'n', '') !~ '^[0-9]+$' or (s->>'n')::int not between 1 and 100000 or total < (s->>'n')::int;
    k := coalesce(nullif(s->>'kind', ''), 'manual');
    val := s->>'value';
    insert into referral_rewards (topic_id, contact_id, workspace_id, step, reward, kind, value)
    values (p_topic, p_referrer, p.workspace_id, (s->>'n')::int, left(coalesce(s->>'reward', ''), 120), k, val)
    on conflict do nothing returning true into made;
    continue when made is null;
    n := n + 1;
    extra := '{}'::jsonb;
    if k = 'months' and val ~ '^[0-9]{1,2}$' then
      pays := exists (select 1 from paid_subscriptions x where x.topic_id = p_topic and x.contact_id = p_referrer and x.plan <> 'gift' and x.stripe_subscription is not null and paid_now(x));
      if pays then
        update referral_rewards set needs = 'stripe' where topic_id = p_topic and contact_id = p_referrer and step = (s->>'n')::int;
      else
        perform paid_gift_give(p_topic, p_referrer, val::int * 30);
        update referral_rewards set given_at = now() where topic_id = p_topic and contact_id = p_referrer and step = (s->>'n')::int;
      end if;
      extra := jsonb_build_object('months', val::int, 'later', pays);
    elsif k = 'coupon' and val ~ '^[0-9a-f-]{36}$' then
      extra := (select jsonb_build_object('code', code) from publication_coupons where id = val::uuid and topic_id = p_topic);
      update referral_rewards set given_at = now() where topic_id = p_topic and contact_id = p_referrer and step = (s->>'n')::int;
    elsif k = 'download' and val ~ '^[0-9a-f-]{36}$' and exists (select 1 from products where id = val::uuid and topic_id = p_topic) then
      insert into product_sales (product_id, topic_id, workspace_id, email, contact_id, amount_cents, currency, source)
      select pr.id, p_topic, p.workspace_id, c.email, c.id, 0, pr.currency, 'reward' from products pr, contacts c where pr.id = val::uuid and c.id = p_referrer
      returning id into sale;
      extra := jsonb_build_object('token', download_link_new(sale), 'product', (select name from products where id = val::uuid));
      update referral_rewards set given_at = now() where topic_id = p_topic and contact_id = p_referrer and step = (s->>'n')::int;
    elsif k = 'manual' then
      owner_email := (select u.email from workspace_members m join auth.users u on u.id = m.user_id
                      where m.workspace_id = p.workspace_id and m.role = 'owner' order by m.user_id limit 1);
      if owner_email is not null then
        perform newsletter_notice_queue(p.workspace_id, 'reward_team:' || p_topic || ':' || p_referrer || ':' || (s->>'n'),
          jsonb_build_object('kind', 'reward_team', 'topic_id', p_topic, 'to', owner_email, 'reward', s->>'reward',
                             'reader', (select email from contacts where id = p_referrer)));
      end if;
    end if;
    perform newsletter_notice_queue(p.workspace_id, 'reward:' || p_topic || ':' || p_referrer || ':' || (s->>'n'),
      jsonb_build_object('kind', 'reward', 'topic_id', p_topic, 'contact_id', p_referrer, 'reward', s->>'reward', 'reward_kind', k, 'step', (s->>'n')::int) || coalesce(extra, '{}'));
  end loop;
  return n;
end;
$$;

-- Judge joins: p_rows [{ topic_id, contact_id, referrer, disposable }]. A join counts when the address isn't a
-- throwaway, the friend is still subscribed, and the referrer wasn't blocked after a hold. Service only.
create or replace function public.referral_judge(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  t uuid;
  c uuid;
  ref uuid;
  why text;
  n int := 0;
  made boolean;
begin
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]')) loop
    continue when coalesce(r->>'topic_id', '') !~ '^[0-9a-f-]{36}$' or coalesce(r->>'contact_id', '') !~ '^[0-9a-f-]{36}$';
    t := (r->>'topic_id')::uuid;
    c := (r->>'contact_id')::uuid;
    -- The referrer is the one on the first join, as referral_due read it.
    select e.referrer into ref from subscription_events e
    where e.topic_id = t and e.contact_id = c and e.kind = 'joined' and e.referrer is not null and e.at <= now() - interval '7 days'
    order by e.at limit 1;
    continue when ref is null;
    continue when exists (select 1 from referral_holds h where h.topic_id = t and h.contact_id = ref and h.decision is null);
    why := case
      when exists (select 1 from referral_holds h where h.topic_id = t and h.contact_id = ref and h.decision = 'blocked') then 'blocked'
      when coalesce((r->>'disposable')::boolean, false) or exists (select 1 from contacts x where x.id = c and x.email_check_reason = 'disposable') then 'disposable'
      when not exists (select 1 from subscriptions s join contacts x on x.id = s.contact_id and x.deleted_at is null
                       where s.topic_id = t and s.contact_id = c and s.status = 'subscribed') then 'left'
    end;
    made := null;
    insert into referral_joins (topic_id, contact_id, referrer, workspace_id, counted, reason)
    select t, c, ref, workspace_id, why is null, why from topics where id = t
    on conflict do nothing returning true into made;
    if made and why is null then
      n := n + 1;
      perform referral_rewards_check(t, ref);
    end if;
  end loop;
  return n;
end;
$$;

-- A held referrer: let their joins count, or never. Members.
create or replace function public.referral_hold_decide(p_topic uuid, p_contact uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  update referral_holds set decided_at = now(), decision = case when p_ok then 'ok' else 'blocked' end
  where topic_id = p_topic and contact_id = p_contact;
end;
$$;

-- The team gave a reward (by hand, or free months on Stripe). Members. Replaces 193's to keep kind and needs.
create or replace function public.referral_reward_given(p_topic uuid, p_contact uuid, p_step int, p_given boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  update referral_rewards set given_at = case when p_given then coalesce(given_at, now()) end,
    needs = case when p_given then null else needs end
  where topic_id = p_topic and contact_id = p_contact and step = p_step;
end;
$$;

-- What a free-months reward on Stripe needs from the API: the reader's subscription and months. Members.
create or replace function public.referral_reward_stripe(p_topic uuid, p_contact uuid, p_step int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return (select jsonb_build_object('months', r.value::int, 'subscription', s.stripe_subscription,
                   'account', (select stripe_account from payment_accounts a where a.workspace_id = ws and a.ready))
          from referral_rewards r join paid_subscriptions s on s.topic_id = r.topic_id and s.contact_id = r.contact_id
          where r.topic_id = p_topic and r.contact_id = p_contact and r.step = p_step and r.kind = 'months' and r.needs = 'stripe' and r.given_at is null
            and r.value ~ '^[0-9]{1,2}$' and s.stripe_subscription is not null);
end;
$$;

-- The Grow page's referral card: 193's, plus kinds, waiting joins and held referrers. Members.
create or replace function public.publication_referrals_read(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'on', p.referrals_on, 'steps', p.referral_steps,
    'referrers', (select count(distinct referrer) from subscription_events where topic_id = p_topic and referrer is not null and kind = 'joined'),
    'joined', (select count(distinct contact_id) from subscription_events where topic_id = p_topic and referrer is not null and kind = 'joined'),
    'counted', (select count(*) from referral_joins where topic_id = p_topic and counted),
    'waiting', (select count(distinct e.contact_id) from subscription_events e where e.topic_id = p_topic and e.referrer is not null and e.kind = 'joined'
                and not exists (select 1 from referral_joins j where j.topic_id = e.topic_id and j.contact_id = e.contact_id)),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('contact_id', x.referrer, 'n', x.n, 'email', c.email,
               'name', nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) order by x.n desc)
      from (select referrer, count(*) n from referral_joins where topic_id = p_topic and counted group by referrer order by 2 desc limit 5) x
      join contacts c on c.id = x.referrer
    ), '[]'::jsonb),
    'rewards', coalesce((
      select jsonb_agg(jsonb_build_object('contact_id', r.contact_id, 'step', r.step, 'reward', r.reward, 'kind', r.kind, 'needs', r.needs,
               'earned_at', r.earned_at, 'given_at', r.given_at,
               'email', c.email, 'name', nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) order by r.given_at nulls first, r.earned_at desc)
      from (select * from referral_rewards where topic_id = p_topic order by given_at nulls first, earned_at desc limit 50) r
      join contacts c on c.id = r.contact_id
    ), '[]'::jsonb),
    'held', coalesce((
      select jsonb_agg(jsonb_build_object('contact_id', h.contact_id, 'email', c.email, 'held_at', h.held_at,
               'joins', (select count(distinct e.contact_id) from subscription_events e where e.topic_id = p_topic and e.referrer = h.contact_id and e.kind = 'joined')) order by h.held_at desc)
      from referral_holds h join contacts c on c.id = h.contact_id where h.topic_id = p_topic and h.decision is null
    ), '[]'::jsonb)
  );
end;
$$;

-- The referral hub at /n/<slug>/refer for a signed-in reader: their code, friends that count, friends waiting, and
-- each step with what's left. Service only.
create or replace function public.referral_hub(p_slug text, p_session text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := reader_read(p_slug, p_session);
  p publications;
  c uuid;
  total int;
begin
  if r is null then return null; end if;
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  c := (r->>'contact_id')::uuid;
  total := referral_count(p.topic_id, c);
  return jsonb_build_object(
    'on', p.referrals_on, 'code', referral_code_for(p.topic_id, c), 'count', total, 'first_name', r->>'first_name',
    'waiting', (select count(distinct e.contact_id) from subscription_events e where e.topic_id = p.topic_id and e.referrer = c and e.kind = 'joined'
                and not exists (select 1 from referral_joins j where j.topic_id = e.topic_id and j.contact_id = e.contact_id)),
    'steps', coalesce((select jsonb_agg(jsonb_build_object('n', (s->>'n')::int, 'reward', s->>'reward', 'left', greatest((s->>'n')::int - total, 0),
                        'earned', exists (select 1 from referral_rewards w where w.topic_id = p.topic_id and w.contact_id = c and w.step = (s->>'n')::int)) order by (s->>'n')::int)
                       from jsonb_array_elements(p.referral_steps) s where (s->>'n') ~ '^[0-9]+$'), '[]'::jsonb)
  );
end;
$$;

-- Merge values for a newsletter's emails, worked out per message only when the email uses them (emails.nl_vars):
-- referral_count, referred_by and paid (which the Paywall line's condition reads; a post for a tier and up counts
-- only readers of that tier or higher).
alter table public.emails add column if not exists nl_vars boolean not null default false;

create or replace function public.emails_nl_vars() returns trigger
language plpgsql as $$
begin
  new.nl_vars := coalesce(new.html, '') ~ '\{\{\s*(referral_count|referred_by|referral_link)' or position('%22field%22%3A%22paid%22' in coalesce(new.html, '')) > 0;
  return new;
end;
$$;
drop trigger if exists emails_nl_vars on public.emails;
create trigger emails_nl_vars before insert or update of html on public.emails
for each row execute function public.emails_nl_vars();

-- K15 Paid -----------------------------------------------------------------------------------------------------------

alter table public.publication_plans add column if not exists tier text not null default 'Paid' check (length(tier) between 1 and 40);
alter table public.publication_plans add column if not exists perks jsonb not null default '[]'::jsonb
  check (jsonb_typeof(perks) = 'array' and jsonb_array_length(perks) <= 8 and length(perks::text) <= 1200);
alter table public.publication_plans add column if not exists trial_days int not null default 0 check (trial_days in (0, 7, 14, 30));

-- Up to 3 more tiers above the base plan, each with its own name, prices and perks. rank 1 is just above the base.
create table if not exists public.publication_tiers (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  rank int not null check (rank between 1 and 3),
  name text not null check (length(name) between 1 and 40),
  monthly_cents int check (monthly_cents is null or monthly_cents between 100 and 100000),
  yearly_cents int check (yearly_cents is null or yearly_cents between 100 and 1000000),
  perks jsonb not null default '[]'::jsonb check (jsonb_typeof(perks) = 'array' and jsonb_array_length(perks) <= 8 and length(perks::text) <= 1200),
  stripe_monthly text,
  stripe_yearly text,
  created_at timestamptz not null default now(),
  unique (topic_id, rank)
);
alter table public.publication_tiers enable row level security;
drop policy if exists "members read" on public.publication_tiers;
create policy "members read" on public.publication_tiers for select using (is_member(workspace_id));
revoke all on public.publication_tiers from anon;
revoke insert, update, delete on public.publication_tiers from authenticated;

alter table public.paid_subscriptions add column if not exists tier_id uuid references public.publication_tiers (id) on delete set null;
alter table public.paid_subscriptions add column if not exists failed_at timestamptz;
alter table public.posts add column if not exists min_tier uuid references public.publication_tiers (id) on delete set null;

-- Moves up a tier, for Stats.
create table if not exists public.paid_changes (
  id bigint generated always as identity primary key,
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  from_rank int not null,
  to_rank int not null,
  at timestamptz not null default now()
);
create index if not exists paid_changes_topic on public.paid_changes (topic_id, at);
alter table public.paid_changes enable row level security;
drop policy if exists "members read" on public.paid_changes;
create policy "members read" on public.paid_changes for select using (is_member(workspace_id));
revoke all on public.paid_changes from anon;
revoke insert, update, delete on public.paid_changes from authenticated;

-- The reader's tier now: -1 when they don't pay, 0 for the base plan, 1 to 3 for the tiers above.
create or replace function public.reader_rank(p_topic uuid, p_contact uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce(t.rank, 0) from paid_subscriptions s left join publication_tiers t on t.id = s.tier_id
                   where s.topic_id = p_topic and s.contact_id = p_contact and paid_now(s)), -1);
$$;

-- Whether a reader may read a paid post: any plan, or the post's tier and up.
create or replace function public.reader_paid_for(p_email uuid, p_contact uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select reader_rank(e.topic_id, p_contact) >= coalesce((select t.rank from posts p join publication_tiers t on t.id = p.min_tier where p.email_id = e.id), 0)
  from emails e where e.id = p_email;
$$;

create or replace function public.email_messages_nl_vars() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  t uuid;
  ref uuid;
begin
  if new.contact_id is null then return new; end if;
  select * into e from emails where id = new.email_id;
  if e.id is null or not e.nl_vars then return new; end if;
  t := coalesce(e.topic_id, (select p.topic_id from workflow_emails w join publications p on p.welcome_workflow = w.workflow_id where w.email_id = e.id limit 1));
  if t is null then return new; end if;
  select referrer into ref from subscription_events where topic_id = t and contact_id = new.contact_id and kind = 'joined' and referrer is not null order by at limit 1;
  new.vars := coalesce(new.vars, '{}'::jsonb) || jsonb_build_object(
    'referral_count', referral_count(t, new.contact_id)::text,
    'referred_by', (select coalesce(nullif(btrim(first_name), ''), split_part(email, '@', 1)) from contacts where id = ref),
    'paid', case when coalesce(reader_paid_for(e.id, new.contact_id), false) then 'yes' else '' end,
    'referral_path', (select '/n/' || p.slug || '/r/' || referral_code_for(t, new.contact_id) from publications p where p.topic_id = t));
  return new;
end;
$$;
drop trigger if exists email_messages_nl_vars on public.email_messages;
create trigger email_messages_nl_vars before insert on public.email_messages
for each row execute function public.email_messages_nl_vars();

-- Prices, the base tier's name and perks, and the free trial. Owner. 194's, with tier, perks and trial_days.
create or replace function public.publication_plans_save(p_topic uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  v jsonb := coalesce(p_values, '{}');
  r publication_plans;
  old publication_plans;
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(ws) then raise exception 'Only the workspace owner can change paid plans'; end if;
  if v ? 'currency' and coalesce(v->>'currency', '') !~ '^[a-z]{3}$' then raise exception 'Pick a currency'; end if;
  if v ? 'trial_days' and coalesce(v->>'trial_days', '') not in ('0', '7', '14', '30') then raise exception 'Trials are 7, 14 or 30 days'; end if;
  if v ? 'perks' and (jsonb_typeof(v->'perks') <> 'array' or jsonb_array_length(v->'perks') > 8) then raise exception 'Up to 8 perks'; end if;
  select * into old from publication_plans where topic_id = p_topic;
  insert into publication_plans (topic_id, workspace_id) values (p_topic, ws) on conflict (topic_id) do nothing;
  begin
    update publication_plans set
      paid_on = coalesce((v->>'paid_on')::boolean, paid_on),
      currency = coalesce(v->>'currency', currency),
      monthly_cents = case when v ? 'monthly_cents' then (v->>'monthly_cents')::int else monthly_cents end,
      yearly_cents = case when v ? 'yearly_cents' then (v->>'yearly_cents')::int else yearly_cents end,
      founding_cents = case when v ? 'founding_cents' then (v->>'founding_cents')::int else founding_cents end,
      tier = coalesce(nullif(btrim(v->>'tier'), ''), tier),
      perks = case when v ? 'perks' then (select coalesce(jsonb_agg(left(btrim(x), 120)), '[]'::jsonb) from jsonb_array_elements_text(v->'perks') x where btrim(x) <> '') else perks end,
      trial_days = coalesce((v->>'trial_days')::int, trial_days),
      updated_at = now()
    where topic_id = p_topic returning * into r;
  exception when check_violation then
    raise exception 'Prices go from 1 to 1,000 a month and up to 10,000 a year';
  end;
  update publication_plans set
    stripe_monthly = case when old.monthly_cents is distinct from r.monthly_cents or old.currency is distinct from r.currency then null else stripe_monthly end,
    stripe_yearly = case when old.yearly_cents is distinct from r.yearly_cents or old.currency is distinct from r.currency then null else stripe_yearly end,
    stripe_founding = case when old.founding_cents is distinct from r.founding_cents or old.currency is distinct from r.currency then null else stripe_founding end
  where topic_id = p_topic returning * into r;
  if old.currency is distinct from r.currency then
    update publication_tiers set stripe_monthly = null, stripe_yearly = null where topic_id = p_topic;
  end if;
  if r.paid_on then
    if r.monthly_cents is null and r.yearly_cents is null then raise exception 'Set a monthly or yearly price'; end if;
    perform paid_list_ensure(p_topic);
  end if;
  return to_jsonb(r) - 'stripe_account';
end;
$$;

-- The tiers above the base plan, all at once: [{ id?, name, monthly_cents, yearly_cents, perks }] in order, up to 3.
-- A tier left out is removed (its readers keep paying on Stripe and read as the base plan). Owner.
create or replace function public.publication_tiers_save(p_topic uuid, p_tiers jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  t jsonb;
  i int := 0;
  keep uuid[] := '{}';
  tid uuid;
  old publication_tiers;
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(ws) then raise exception 'Only the workspace owner can change paid plans'; end if;
  if jsonb_typeof(coalesce(p_tiers, '[]')) <> 'array' or jsonb_array_length(coalesce(p_tiers, '[]')) > 3 then raise exception 'Up to 3 more tiers'; end if;
  -- Ranks move: clear them first so the unique (topic, rank) never trips mid-way.
  update publication_tiers set rank = rank + 10 where topic_id = p_topic and rank <= 3;
  for t in select * from jsonb_array_elements(coalesce(p_tiers, '[]')) loop
    i := i + 1;
    if btrim(coalesce(t->>'name', '')) = '' then raise exception 'Name each tier'; end if;
    if t->>'monthly_cents' is null and t->>'yearly_cents' is null then raise exception 'Give each tier a price'; end if;
    tid := case when coalesce(t->>'id', '') ~ '^[0-9a-f-]{36}$' then (t->>'id')::uuid end;
    select * into old from publication_tiers where id = tid and topic_id = p_topic;
    begin
      if old.id is null then
        insert into publication_tiers (topic_id, workspace_id, rank, name, monthly_cents, yearly_cents, perks)
        values (p_topic, ws, i, left(btrim(t->>'name'), 40), (t->>'monthly_cents')::int, (t->>'yearly_cents')::int,
                (select coalesce(jsonb_agg(left(btrim(x), 120)), '[]'::jsonb) from jsonb_array_elements_text(coalesce(t->'perks', '[]')) x where btrim(x) <> ''))
        returning id into tid;
      else
        update publication_tiers set rank = i, name = left(btrim(t->>'name'), 40),
          monthly_cents = (t->>'monthly_cents')::int, yearly_cents = (t->>'yearly_cents')::int,
          perks = (select coalesce(jsonb_agg(left(btrim(x), 120)), '[]'::jsonb) from jsonb_array_elements_text(coalesce(t->'perks', '[]')) x where btrim(x) <> ''),
          stripe_monthly = case when old.monthly_cents is distinct from (t->>'monthly_cents')::int then null else stripe_monthly end,
          stripe_yearly = case when old.yearly_cents is distinct from (t->>'yearly_cents')::int then null else stripe_yearly end
        where id = tid;
      end if;
    exception when check_violation then
      raise exception 'Prices go from 1 to 1,000 a month and up to 10,000 a year';
    end;
    keep := keep || tid;
  end loop;
  delete from publication_tiers where topic_id = p_topic and not (id = any(keep));
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.rank) from publication_tiers x where x.topic_id = p_topic), '[]'::jsonb);
end;
$$;

-- Stripe prices made for the tiers: [{ id, monthly?, yearly? }]. Service only.
create or replace function public.publication_tiers_stripe(p_topic uuid, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  t jsonb;
begin
  for t in select * from jsonb_array_elements(coalesce(p_values, '[]')) loop
    update publication_tiers set
      stripe_monthly = case when t ? 'monthly' then t->>'monthly' else stripe_monthly end,
      stripe_yearly = case when t ? 'yearly' then t->>'yearly' else stripe_yearly end
    where id = (t->>'id')::uuid and topic_id = p_topic;
  end loop;
end;
$$;

-- The Grow page's paid card: 194's, with tiers, perks and the trial. Members.
create or replace function public.publication_paid_read(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  pl publication_plans;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  select * into pl from publication_plans where topic_id = p_topic;
  return jsonb_build_object(
    'stripe', (select jsonb_build_object('connected', true, 'ready', ready) from payment_accounts where workspace_id = p.workspace_id),
    'plans', case when pl.topic_id is null then null else to_jsonb(pl) - 'stripe_account' end,
    'tiers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'rank', t.rank, 'name', t.name, 'monthly_cents', t.monthly_cents, 'yearly_cents', t.yearly_cents,
                        'perks', t.perks, 'paid', (select count(*) from paid_subscriptions s where s.topic_id = p_topic and s.tier_id = t.id and paid_now(s))) order by t.rank)
                       from publication_tiers t where t.topic_id = p_topic), '[]'::jsonb),
    'paid', (select count(*) from paid_subscriptions s where s.topic_id = p_topic and paid_now(s)),
    'trialing', (select count(*) from paid_subscriptions s where s.topic_id = p_topic and s.status = 'trialing' and paid_now(s)),
    'failed', (select count(*) from paid_subscriptions s where s.topic_id = p_topic and s.failed_at is not null and paid_now(s)),
    'monthly_cents', coalesce((
      select sum(case s.plan when 'monthly' then s.amount_cents when 'yearly' then s.amount_cents / 12 when 'founding' then s.amount_cents / 12 else 0 end)
      from paid_subscriptions s where s.topic_id = p_topic and paid_now(s) and s.status <> 'trialing'), 0),
    'subscribers', (select count(*) from subscriptions where topic_id = p_topic and status = 'subscribed')
  );
end;
$$;

-- What the upgrade page needs: 194's, with the tiers, perks and trial. Service only.
create or replace function public.paid_checkout_info(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('topic_id', p.topic_id, 'workspace_id', p.workspace_id, 'slug', p.slug, 'name', t.name, 'logo_url', p.logo_url,
           'account', (select stripe_account from payment_accounts a where a.workspace_id = p.workspace_id and a.ready),
           'plans', case when pl.paid_on then to_jsonb(pl) - 'stripe_account' end,
           'tiers', case when pl.paid_on then coalesce((select jsonb_agg(to_jsonb(x) order by x.rank) from publication_tiers x where x.topic_id = p.topic_id), '[]'::jsonb) else '[]'::jsonb end)
  from publications p join topics t on t.id = p.topic_id left join publication_plans pl on pl.topic_id = p.topic_id
  where p.slug = lower(btrim(coalesce(p_slug, '')));
$$;

-- A Stripe subscription changed. 194's, with the tier (checked against the newsletter), a discount code counted once
-- on the first event, failed payments cleared once it pays, and a move up a tier recorded. Service only.
create or replace function public.paid_apply(p_account text, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  t uuid := (v->>'topic_id')::uuid;
  c uuid := (v->>'contact_id')::uuid;
  ws uuid := (select workspace_id from publications where topic_id = t);
  tier uuid := case when coalesce(v->>'tier_id', '') ~ '^[0-9a-f-]{36}$' then (v->>'tier_id')::uuid end;
  prior paid_subscriptions;
  was int;
  now_rank int;
begin
  if ws is null or not exists (select 1 from payment_accounts where workspace_id = ws and stripe_account = p_account) then raise exception 'Account does not match'; end if;
  if not exists (select 1 from contacts where id = c and workspace_id = ws) then raise exception 'Reader not found'; end if;
  if tier is not null and not exists (select 1 from publication_tiers where id = tier and topic_id = t) then tier := null; end if;
  select * into prior from paid_subscriptions where topic_id = t and contact_id = c;
  was := reader_rank(t, c);
  insert into paid_subscriptions (topic_id, contact_id, workspace_id, plan, status, amount_cents, stripe_subscription, stripe_customer, current_period_end, canceled_at, tier_id)
  values (t, c, ws, v->>'plan', v->>'status', coalesce((v->>'amount_cents')::int, 0), v->>'stripe_subscription', v->>'stripe_customer',
          (v->>'current_period_end')::timestamptz, (v->>'canceled_at')::timestamptz, tier)
  on conflict (topic_id, contact_id) do update set
    plan = excluded.plan, status = excluded.status, amount_cents = excluded.amount_cents,
    stripe_subscription = coalesce(excluded.stripe_subscription, paid_subscriptions.stripe_subscription),
    stripe_customer = coalesce(excluded.stripe_customer, paid_subscriptions.stripe_customer),
    current_period_end = excluded.current_period_end, canceled_at = excluded.canceled_at, tier_id = excluded.tier_id,
    failed_at = case when excluded.status in ('active', 'trialing') then null else paid_subscriptions.failed_at end,
    updated_at = now()
  where paid_subscriptions.plan = 'gift' or paid_subscriptions.stripe_subscription is null
     or paid_subscriptions.stripe_subscription = excluded.stripe_subscription or not paid_now(paid_subscriptions);
  -- A discount code counts once, on the subscription's first event.
  if coalesce(v->>'code', '') <> '' and (prior.topic_id is null or prior.stripe_subscription is distinct from v->>'stripe_subscription') then
    update publication_coupons set uses = uses + 1 where topic_id = t and code = upper(v->>'code');
  end if;
  now_rank := reader_rank(t, c);
  if was >= 0 and now_rank > was then
    insert into paid_changes (topic_id, contact_id, workspace_id, from_rank, to_rank) values (t, c, ws, was, now_rank);
  end if;
  perform newsletter_join(t, c, 'paid');
end;
$$;

-- A payment failed: the reader shows "Payment failed" and keeps reading until Stripe cancels. Service only.
create or replace function public.paid_failed(p_account text, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  t uuid := (v->>'topic_id')::uuid;
  ws uuid := (select workspace_id from publications where topic_id = t);
begin
  if ws is null or not exists (select 1 from payment_accounts where workspace_id = ws and stripe_account = p_account) then raise exception 'Account does not match'; end if;
  update paid_subscriptions set failed_at = coalesce((v->>'at')::timestamptz, now()), updated_at = now()
  where topic_id = t and contact_id = (v->>'contact_id')::uuid;
end;
$$;

-- A trial ends in 3 days (Stripe's trial_will_end): the reader's email, once per trial. Service only.
create or replace function public.paid_trial_ending(p_account text, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  t uuid := (v->>'topic_id')::uuid;
  c uuid := (v->>'contact_id')::uuid;
  ws uuid := (select workspace_id from publications where topic_id = t);
begin
  if ws is null or not exists (select 1 from payment_accounts where workspace_id = ws and stripe_account = p_account) then raise exception 'Account does not match'; end if;
  if not exists (select 1 from contacts where id = c and workspace_id = ws) then raise exception 'Reader not found'; end if;
  perform newsletter_notice_queue(ws, 'trial:' || coalesce(v->>'stripe_subscription', c::text) || ':' || coalesce(v->>'trial_end', ''),
    jsonb_build_object('kind', 'trial_ending', 'topic_id', t, 'contact_id', c, 'trial_end', v->>'trial_end'));
end;
$$;

-- Who can't pay right now, for Subscribers. Members.
create or replace function public.publication_failed_payments(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((select jsonb_agg(s.contact_id) from paid_subscriptions s where s.topic_id = p_topic and s.failed_at is not null and paid_now(s)), '[]'::jsonb);
end;
$$;

-- Discounts, made as Stripe coupons and promotion codes on the connected account.
create table if not exists public.publication_coupons (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{3,20}$'),
  kind text not null check (kind in ('percent', 'amount')),
  amount int not null check (amount > 0),
  -- null: forever.
  months int check (months is null or months between 1 and 12),
  ends_at timestamptz,
  max_uses int check (max_uses is null or max_uses between 1 and 100000),
  uses int not null default 0,
  active boolean not null default true,
  stripe_coupon text,
  stripe_promo text,
  created_at timestamptz not null default now(),
  unique (topic_id, code),
  check (kind <> 'percent' or amount <= 100)
);
alter table public.publication_coupons enable row level security;
drop policy if exists "members read" on public.publication_coupons;
create policy "members read" on public.publication_coupons for select using (is_member(workspace_id));
revoke all on public.publication_coupons from anon;
revoke insert, update, delete on public.publication_coupons from authenticated;

-- A new discount. Owner. The API makes the Stripe coupon and code next (coupon_stripe), or removes it on failure.
create or replace function public.coupon_save(p_topic uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  v jsonb := coalesce(p_values, '{}');
  r publication_coupons;
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(ws) then raise exception 'Only the workspace owner can change paid plans'; end if;
  if upper(btrim(coalesce(v->>'code', ''))) !~ '^[A-Z0-9]{3,20}$' then raise exception 'Codes are 3 to 20 letters and numbers'; end if;
  if exists (select 1 from publication_coupons where topic_id = p_topic and code = upper(btrim(v->>'code'))) then raise exception 'That code is taken'; end if;
  if (select count(*) from publication_coupons where topic_id = p_topic and active) >= 50 then raise exception 'Up to 50 discounts'; end if;
  begin
    insert into publication_coupons (topic_id, workspace_id, code, kind, amount, months, ends_at, max_uses)
    values (p_topic, ws, upper(btrim(v->>'code')), v->>'kind', (v->>'amount')::int,
            case when v->>'months' ~ '^[0-9]+$' then (v->>'months')::int end,
            case when coalesce(v->>'ends_at', '') <> '' then (v->>'ends_at')::timestamptz end,
            case when v->>'max_uses' ~ '^[0-9]+$' then (v->>'max_uses')::int end)
    returning * into r;
  exception when check_violation or not_null_violation then
    raise exception 'Check the discount: up to 100%% off, 1 to 12 months or forever';
  end;
  if r.ends_at is not null and r.ends_at <= now() then raise exception 'Pick an end date in the future'; end if;
  return to_jsonb(r);
end;
$$;

create or replace function public.coupon_stripe(p_id uuid, p_coupon text, p_promo text) returns void
language sql security definer set search_path = public as $$
  update publication_coupons set stripe_coupon = p_coupon, stripe_promo = p_promo where id = p_id;
$$;

-- Turn a discount off (the API also turns its Stripe code off), or remove one that never reached Stripe. Owner.
create or replace function public.coupon_off(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r publication_coupons;
begin
  select * into r from publication_coupons where id = p_id;
  if r.id is null or not is_owner(r.workspace_id) then raise exception 'Discount not found'; end if;
  if r.stripe_promo is null then
    delete from publication_coupons where id = p_id;
  else
    update publication_coupons set active = false where id = p_id;
  end if;
  return jsonb_build_object('stripe_promo', r.stripe_promo, 'account', (select stripe_account from payment_accounts where workspace_id = r.workspace_id));
end;
$$;

-- A code from /upgrade?code=: its Stripe promotion code while it's on, not past its end and not used up. Service only.
create or replace function public.paid_coupon_for(p_slug text, p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', c.code, 'stripe_promo', c.stripe_promo, 'kind', c.kind, 'amount', c.amount, 'months', c.months)
  from publication_coupons c join publications p on p.topic_id = c.topic_id
  where p.slug = lower(btrim(coalesce(p_slug, ''))) and c.code = upper(btrim(coalesce(p_code, ''))) and c.active and c.stripe_promo is not null
    and (c.ends_at is null or c.ends_at > now()) and (c.max_uses is null or c.uses < c.max_uses);
$$;

-- Gifts: a buyer pays for 1, 3, 6 or 12 months for someone else, who claims it from an email.
create table if not exists public.gifts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  months int not null check (months in (1, 3, 6, 12)),
  buyer_email text not null check (length(buyer_email) <= 320),
  to_contact uuid references public.contacts (id) on delete set null,
  to_email text not null check (length(to_email) <= 320),
  note text not null default '' check (length(note) <= 500),
  amount_cents int not null check (amount_cents > 0),
  currency text not null,
  stripe_id text unique,
  token text unique,
  paid_at timestamptz,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists gifts_topic on public.gifts (topic_id, created_at desc);
alter table public.gifts enable row level security;
drop policy if exists "members read" on public.gifts;
create policy "members read" on public.gifts for select using (is_member(workspace_id));
revoke all on public.gifts from anon;
revoke insert, update, delete on public.gifts from authenticated;

-- A new gift before Checkout: its price is the monthly price times the months (12 months: the yearly price when
-- there is one). p_to: the recipient as cleaned by the web app { email, email_clean, email_class }. Service only.
create or replace function public.gift_start(p_slug text, p_months int, p_buyer text, p_to jsonb, p_note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  pl publication_plans;
  cents int;
  g gifts;
begin
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  select * into pl from publication_plans where topic_id = p.topic_id and paid_on;
  if p.topic_id is null or pl.topic_id is null then raise exception 'Newsletter not found'; end if;
  if p_months not in (1, 3, 6, 12) then raise exception 'Pick 1, 3, 6 or 12 months'; end if;
  if coalesce(p_to->>'email_clean', '') = '' or coalesce(p_buyer, '') !~ '^[^@\s]+@[^@\s]+$' then raise exception 'Enter a valid email address'; end if;
  cents := case when p_months = 12 and pl.yearly_cents is not null then pl.yearly_cents else coalesce(pl.monthly_cents * p_months, pl.yearly_cents * p_months / 12) end;
  if coalesce(cents, 0) <= 0 then raise exception 'This newsletter has no price yet'; end if;
  insert into gifts (topic_id, workspace_id, months, buyer_email, to_email, note, amount_cents, currency)
  values (p.topic_id, p.workspace_id, p_months, left(lower(btrim(p_buyer)), 320), left(p_to->>'email_clean', 320), left(btrim(coalesce(p_note, '')), 500), cents, pl.currency)
  returning * into g;
  return jsonb_build_object('id', g.id, 'amount_cents', g.amount_cents, 'currency', g.currency, 'name', (select name from topics where id = p.topic_id),
                            'account', (select stripe_account from payment_accounts a where a.workspace_id = p.workspace_id and a.ready));
end;
$$;

-- Find or make a contact for an address the web app cleaned: { email, email_clean, email_class, first_name }.
create or replace function public.newsletter_contact(p_ws uuid, p_email jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ec text := lower(btrim(coalesce(p_email->>'email_clean', '')));
  cid uuid;
begin
  if ec = '' then return null; end if;
  cid := (select id from contacts where workspace_id = p_ws and email_clean = ec and deleted_at is null limit 1);
  if cid is null then
    cid := ((contacts_upsert(p_ws, 'form', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'email', left(coalesce(p_email->>'email', ec), 320), 'email_clean', ec,
      'email_class', case when p_email->>'email_class' in ('work', 'free', 'role', 'own', 'partner') then p_email->>'email_class' end,
      'first_name', nullif(left(btrim(coalesce(p_email->>'first_name', '')), 100), '')))))->'ids'->>0))::uuid;
  end if;
  return cid;
end;
$$;

-- A gift was paid (Checkout completed). Once: the recipient gets the claim email. p_values: gift_id, stripe_id,
-- amount_cents, to (the recipient as cleaned). Service only.
create or replace function public.gift_paid(p_account text, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  g gifts;
  cid uuid;
begin
  select * into g from gifts where id = (v->>'gift_id')::uuid for update;
  if g.id is null or not exists (select 1 from payment_accounts where workspace_id = g.workspace_id and stripe_account = p_account) then raise exception 'Account does not match'; end if;
  if g.paid_at is not null then return; end if;
  cid := newsletter_contact(g.workspace_id, coalesce(v->'to', jsonb_build_object('email', g.to_email, 'email_clean', g.to_email)));
  update gifts set paid_at = now(), stripe_id = v->>'stripe_id', to_contact = cid,
    token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  where id = g.id returning * into g;
  insert into paid_events (stripe_id, topic_id, contact_id, workspace_id, amount_cents, currency)
  values (coalesce(v->>'stripe_id', 'gift-' || g.id), g.topic_id, null, g.workspace_id, coalesce((v->>'amount_cents')::int, g.amount_cents), g.currency)
  on conflict (stripe_id) do nothing;
  perform newsletter_notice_queue(g.workspace_id, 'gift:' || g.id,
    jsonb_build_object('kind', 'gift_claim', 'topic_id', g.topic_id, 'contact_id', cid, 'token', g.token, 'months', g.months, 'from', g.buyer_email, 'note', g.note));
end;
$$;

-- The claim page: the gift, if it's there. Service only.
create or replace function public.gift_read(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('months', g.months, 'claimed', g.claimed_at is not null, 'slug', p.slug, 'name', t.name, 'logo_url', p.logo_url, 'from', g.buyer_email, 'note', g.note)
  from gifts g join publications p on p.topic_id = g.topic_id join topics t on t.id = g.topic_id
  where g.token = p_token and g.paid_at is not null;
$$;

-- Claim a gift, once: the recipient subscribes and gets the months as paid. Service only.
create or replace function public.gift_claim(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  g gifts;
begin
  select * into g from gifts where token = p_token and paid_at is not null for update;
  if g.id is null then return jsonb_build_object('status', 'missing'); end if;
  if g.claimed_at is not null then return jsonb_build_object('status', 'claimed', 'slug', (select slug from publications where topic_id = g.topic_id)); end if;
  if g.to_contact is null then return jsonb_build_object('status', 'missing'); end if;
  perform newsletter_join(g.topic_id, g.to_contact, 'paid');
  perform paid_gift_give(g.topic_id, g.to_contact, g.months * 30 + (g.months / 2));
  update gifts set claimed_at = now() where id = g.id;
  return jsonb_build_object('status', 'ok', 'slug', (select slug from publications where topic_id = g.topic_id), 'months', g.months);
end;
$$;

-- Tips, one-time payments of any amount.
create table if not exists public.tips (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  email text,
  amount_cents int not null check (amount_cents > 0),
  currency text not null,
  stripe_id text not null unique,
  at timestamptz not null default now()
);
create index if not exists tips_topic on public.tips (topic_id, at);
alter table public.tips enable row level security;
drop policy if exists "members read" on public.tips;
create policy "members read" on public.tips for select using (is_member(workspace_id));
revoke all on public.tips from anon;
revoke insert, update, delete on public.tips from authenticated;

-- What the tip page needs. Service only.
create or replace function public.tip_info(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('topic_id', p.topic_id, 'slug', p.slug, 'name', t.name, 'logo_url', p.logo_url, 'archive_on', p.archive_on,
           'currency', coalesce((select currency from publication_plans where topic_id = p.topic_id), 'usd'),
           'account', (select stripe_account from payment_accounts a where a.workspace_id = p.workspace_id and a.ready))
  from publications p join topics t on t.id = p.topic_id where p.slug = lower(btrim(coalesce(p_slug, '')));
$$;

-- A tip paid (Checkout completed), once by Stripe's id. Service only.
create or replace function public.tip_add(p_account text, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  t uuid := (v->>'topic_id')::uuid;
  ws uuid := (select workspace_id from publications where topic_id = t);
begin
  if ws is null or not exists (select 1 from payment_accounts where workspace_id = ws and stripe_account = p_account) then raise exception 'Account does not match'; end if;
  insert into tips (topic_id, workspace_id, contact_id, email, amount_cents, currency, stripe_id)
  values (t, ws, (select id from contacts where workspace_id = ws and email_clean = lower(btrim(coalesce(v->>'email', ''))) and deleted_at is null limit 1),
          left(v->>'email', 320), (v->>'amount_cents')::int, coalesce(v->>'currency', 'usd'), v->>'stripe_id')
  on conflict (stripe_id) do nothing;
end;
$$;

-- Digital products: a file (in the private products bucket, under <workspace>/<product>/) or a link, sold on a page.
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$'),
  name text not null check (length(name) between 1 and 120),
  description text not null default '' check (length(description) <= 2000),
  currency text not null default 'usd' check (currency ~ '^[a-z]{3}$'),
  price_cents int not null default 0 check (price_cents between 0 and 1000000),
  pwyw boolean not null default false,
  min_cents int not null default 0 check (min_cents between 0 and 1000000),
  file_path text check (file_path is null or length(file_path) <= 500),
  file_name text check (file_name is null or length(file_name) <= 200),
  file_size bigint check (file_size is null or file_size between 0 and 524288000),
  url text check (url is null or (url ~ '^https://' and length(url) <= 1000)),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (topic_id, slug),
  check (pwyw or price_cents >= 100)
);
alter table public.products enable row level security;
drop policy if exists "members read" on public.products;
create policy "members read" on public.products for select using (is_member(workspace_id));
revoke all on public.products from anon;
revoke insert, update, delete on public.products from authenticated;

create table if not exists public.product_sales (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email text,
  contact_id uuid references public.contacts (id) on delete set null,
  amount_cents int not null default 0 check (amount_cents >= 0),
  currency text not null default 'usd',
  stripe_id text unique,
  source text not null default 'sale' check (source in ('sale', 'reward')),
  at timestamptz not null default now()
);
create index if not exists product_sales_topic on public.product_sales (topic_id, at);
alter table public.product_sales enable row level security;
drop policy if exists "members read" on public.product_sales;
create policy "members read" on public.product_sales for select using (is_member(workspace_id));
revoke all on public.product_sales from anon;
revoke insert, update, delete on public.product_sales from authenticated;

create table if not exists public.download_links (
  token text primary key check (length(token) >= 32),
  sale_id uuid not null references public.product_sales (id) on delete cascade,
  uses_left int not null default 5 check (uses_left >= 0),
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);
alter table public.download_links enable row level security;
revoke all on public.download_links from anon, authenticated;

insert into storage.buckets (id, name, public) values ('products', 'products', false) on conflict (id) do nothing;
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute 'update storage.buckets set file_size_limit = 524288000 where id = ''products''';
  end if;
end $$;
drop policy if exists "members read product files" on storage.objects;
create policy "members read product files" on storage.objects for select to authenticated
  using (bucket_id = 'products' and is_member(((storage.foldername(name))[1])::uuid));
drop policy if exists "members upload product files" on storage.objects;
create policy "members upload product files" on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and is_member(((storage.foldername(name))[1])::uuid));

-- Save a product: a new one without p_id. Members. A file must sit under the workspace's own folder.
create or replace function public.product_save(p_topic uuid, p_id uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  v jsonb := coalesce(p_values, '{}');
  r products;
  s text;
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  if btrim(coalesce(v->>'name', '')) = '' and p_id is null then raise exception 'Name the product'; end if;
  if coalesce(v->>'file_path', '') <> '' and split_part(v->>'file_path', '/', 1) <> ws::text then raise exception 'Upload the file again'; end if;
  if p_id is null then
    s := publication_slug(v->>'name');
    while exists (select 1 from products where topic_id = p_topic and slug = s) loop
      s := left(s, 44) || '-' || substr(md5(random()::text), 1, 4);
    end loop;
  end if;
  begin
    if p_id is null then
      insert into products (topic_id, workspace_id, slug, name, description, currency, price_cents, pwyw, min_cents, file_path, file_name, file_size, url)
      values (p_topic, ws, s, left(btrim(v->>'name'), 120), left(coalesce(v->>'description', ''), 2000),
              coalesce((select currency from publication_plans where topic_id = p_topic), 'usd'),
              coalesce((v->>'price_cents')::int, 0), coalesce((v->>'pwyw')::boolean, false), coalesce((v->>'min_cents')::int, 0),
              nullif(v->>'file_path', ''), nullif(v->>'file_name', ''), (v->>'file_size')::bigint, nullif(v->>'url', ''))
      returning * into r;
    else
      update products set
        name = coalesce(nullif(left(btrim(v->>'name'), 120), ''), name),
        description = coalesce(left(v->>'description', 2000), description),
        price_cents = coalesce((v->>'price_cents')::int, price_cents),
        pwyw = coalesce((v->>'pwyw')::boolean, pwyw),
        min_cents = coalesce((v->>'min_cents')::int, min_cents),
        file_path = case when v ? 'file_path' then nullif(v->>'file_path', '') else file_path end,
        file_name = case when v ? 'file_name' then nullif(v->>'file_name', '') else file_name end,
        file_size = case when v ? 'file_size' then (v->>'file_size')::bigint else file_size end,
        url = case when v ? 'url' then nullif(v->>'url', '') else url end,
        active = coalesce((v->>'active')::boolean, active)
      where id = p_id and topic_id = p_topic returning * into r;
      if r.id is null then raise exception 'Product not found'; end if;
    end if;
  exception when check_violation then
    raise exception 'Check the product: a price of at least 1, a file up to 500 MB or an https link';
  end;
  if r.file_path is null and r.url is null then raise exception 'Add a file or a link'; end if;
  return to_jsonb(r);
end;
$$;

-- The products for Grow › Products, with sales. Members.
create or replace function public.publication_products(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object(
      'sales', (select count(*) from product_sales s where s.product_id = p.id and s.source = 'sale'),
      'revenue_cents', (select coalesce(sum(amount_cents), 0) from product_sales s where s.product_id = p.id and s.source = 'sale')) order by p.created_at desc)
    from products p where p.topic_id = p_topic), '[]'::jsonb);
end;
$$;

-- A product's page. Service only.
create or replace function public.product_public(p_slug text, p_product text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', pr.id, 'topic_id', p.topic_id, 'slug', p.slug, 'name', t.name, 'logo_url', p.logo_url, 'archive_on', p.archive_on,
           'product', jsonb_build_object('slug', pr.slug, 'name', pr.name, 'description', pr.description, 'currency', pr.currency,
                                         'price_cents', pr.price_cents, 'pwyw', pr.pwyw, 'min_cents', pr.min_cents),
           'account', (select stripe_account from payment_accounts a where a.workspace_id = p.workspace_id and a.ready))
  from products pr join publications p on p.topic_id = pr.topic_id join topics t on t.id = p.topic_id
  where p.slug = lower(btrim(coalesce(p_slug, ''))) and pr.slug = lower(btrim(coalesce(p_product, ''))) and pr.active;
$$;

-- A product sold (Checkout completed), once by Stripe's id: the buyer becomes a contact tagged bought:<product>, gets
-- a download link (7 days, 5 uses) by email. p_values: product_id, stripe_id, amount_cents, currency, buyer (the
-- address as cleaned by the web app). Service only.
create or replace function public.product_sold(p_account text, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  pr products;
  cid uuid;
  sale uuid;
begin
  select * into pr from products where id = (v->>'product_id')::uuid;
  if pr.id is null or not exists (select 1 from payment_accounts where workspace_id = pr.workspace_id and stripe_account = p_account) then raise exception 'Account does not match'; end if;
  if exists (select 1 from product_sales where stripe_id = v->>'stripe_id') then return; end if;
  cid := newsletter_contact(pr.workspace_id, coalesce(v->'buyer', '{}'));
  insert into product_sales (product_id, topic_id, workspace_id, email, contact_id, amount_cents, currency, stripe_id)
  values (pr.id, pr.topic_id, pr.workspace_id, left(v->'buyer'->>'email_clean', 320), cid, coalesce((v->>'amount_cents')::int, 0), coalesce(v->>'currency', pr.currency), v->>'stripe_id')
  on conflict (stripe_id) do nothing returning id into sale;
  if sale is null then return; end if;
  if cid is not null then
    update contacts set fields = jsonb_set(coalesce(fields, '{}'), '{tags}', to_jsonb(array(
      select distinct x from unnest(coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(fields->'tags') = 'array' then fields->'tags' else '[]' end)), '{}') || array['bought:' || pr.slug]) x)))
    where id = cid;
    perform newsletter_notice_queue(pr.workspace_id, 'download:' || sale,
      jsonb_build_object('kind', 'download', 'topic_id', pr.topic_id, 'contact_id', cid, 'token', download_link_new(sale), 'product', pr.name));
  end if;
end;
$$;

-- Use a download link: one of its 5 uses, within 7 days. Returns where the file is, or null. Service only.
create or replace function public.download_use(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  sale uuid;
begin
  update download_links set uses_left = uses_left - 1
  where token = p_token and uses_left > 0 and expires_at > now()
  returning sale_id into sale;
  if sale is null then return null; end if;
  return (select jsonb_build_object('file_path', pr.file_path, 'file_name', pr.file_name, 'url', pr.url, 'name', pr.name)
          from product_sales s join products pr on pr.id = s.product_id where s.id = sale);
end;
$$;

-- Revenue for Stats: monthly recurring revenue now, and by month: payments, new paid, upgrades, cancels, tips and
-- product sales, with the free-to-paid rate. Members.
create or replace function public.publication_revenue(p_topic uuid, p_months int default 12) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  m int := least(greatest(coalesce(p_months, 12), 1), 36);
  since date := (date_trunc('month', now()) - make_interval(months => m - 1))::date;
  subs int;
  paying int;
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  subs := (select count(*) from subscriptions where topic_id = p_topic and status = 'subscribed');
  paying := (select count(*) from paid_subscriptions s where s.topic_id = p_topic and paid_now(s) and s.plan <> 'gift' and s.status <> 'trialing');
  return jsonb_build_object(
    'currency', coalesce((select currency from publication_plans where topic_id = p_topic), 'usd'),
    'mrr_cents', coalesce((select sum(case s.plan when 'monthly' then s.amount_cents when 'yearly' then s.amount_cents / 12 when 'founding' then s.amount_cents / 12 else 0 end)
                           from paid_subscriptions s where s.topic_id = p_topic and paid_now(s) and s.status <> 'trialing'), 0),
    'paying', paying,
    'subscribers', subs,
    'rate', case when subs > 0 then round(paying::numeric * 100 / subs, 1) else 0 end,
    'months', (select jsonb_agg(jsonb_build_object(
        'month', to_char(d, 'YYYY-MM'),
        'paid_cents', (select coalesce(sum(amount_cents), 0) from paid_events e where e.topic_id = p_topic and date_trunc('month', e.at) = d),
        'new_paid', (select count(*) from paid_subscriptions s where s.topic_id = p_topic and s.plan <> 'gift' and date_trunc('month', s.started_at) = d),
        'upgrades', (select count(*) from paid_changes c where c.topic_id = p_topic and date_trunc('month', c.at) = d),
        'cancels', (select count(*) from paid_subscriptions s where s.topic_id = p_topic and s.plan <> 'gift' and date_trunc('month', s.canceled_at) = d),
        'tips_cents', (select coalesce(sum(amount_cents), 0) from tips t where t.topic_id = p_topic and date_trunc('month', t.at) = d),
        'products_cents', (select coalesce(sum(amount_cents), 0) from product_sales s where s.topic_id = p_topic and s.source = 'sale' and date_trunc('month', s.at) = d)) order by d)
      from generate_series(since::timestamptz, date_trunc('month', now()), interval '1 month') d)
  );
end;
$$;

-- Grow's gifts and tips lists. Members.
create or replace function public.publication_gifts_tips(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'months', g.months, 'to_email', g.to_email, 'buyer_email', g.buyer_email,
                         'amount_cents', g.amount_cents, 'currency', g.currency, 'paid_at', g.paid_at, 'claimed_at', g.claimed_at) order by g.created_at desc)
                       from (select * from gifts where topic_id = p_topic and paid_at is not null order by created_at desc limit 50) g), '[]'::jsonb),
    'tips', coalesce((select jsonb_agg(jsonb_build_object('email', t.email, 'amount_cents', t.amount_cents, 'currency', t.currency, 'at', t.at) order by t.at desc)
                      from (select * from tips where topic_id = p_topic order by at desc limit 50) t), '[]'::jsonb),
    'tips_cents', (select coalesce(sum(amount_cents), 0) from tips where topic_id = p_topic),
    'coupons', coalesce((select jsonb_agg(to_jsonb(c) - 'stripe_coupon' order by c.created_at desc) from publication_coupons c where c.topic_id = p_topic), '[]'::jsonb)
  );
end;
$$;

-- A post for a tier and up. Members. 191's, with min_tier (null: any paid plan).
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
  if coalesce(v->>'min_tier', '') <> '' and (v->>'min_tier' !~ '^[0-9a-f-]{36}$' or not exists (select 1 from publication_tiers where id = (v->>'min_tier')::uuid and topic_id = e.topic_id)) then
    raise exception 'Pick a tier';
  end if;
  if e.status <> 'draft' and v ? 'audience' and v->>'audience' is distinct from (select audience from posts where email_id = p_email) then
    raise exception 'This post is already out';
  end if;
  insert into posts (email_id, workspace_id, topic_id) values (e.id, e.workspace_id, e.topic_id) on conflict (email_id) do nothing;
  update posts set
    audience = coalesce(v->>'audience', audience),
    web_read = coalesce(v->>'web_read', web_read),
    comments = coalesce(v->>'comments', comments),
    min_tier = case when v ? 'min_tier' then nullif(v->>'min_tier', '')::uuid else min_tier end,
    updated_at = now()
  where email_id = p_email returning * into r;
  return to_jsonb(r);
end;
$$;

-- K16 Sponsors -------------------------------------------------------------------------------------------------------

create table if not exists public.sponsors (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  logo_url text check (logo_url is null or (logo_url ~ '^https://' and length(logo_url) <= 1000)),
  url text not null check (url ~ '^https://' and length(url) <= 1000),
  line text not null default '' check (length(line) <= 300),
  button text not null default 'Learn more' check (length(button) between 1 and 40),
  report_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);
alter table public.sponsors enable row level security;
drop policy if exists "members read" on public.sponsors;
create policy "members read" on public.sponsors for select using (is_member(workspace_id));
revoke all on public.sponsors from anon;
revoke insert, update, delete on public.sponsors from authenticated;

create or replace function public.sponsor_save(p_topic uuid, p_id uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  v jsonb := coalesce(p_values, '{}');
  r sponsors;
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  begin
    if p_id is null then
      insert into sponsors (topic_id, workspace_id, name, logo_url, url, line, button)
      values (p_topic, ws, btrim(coalesce(v->>'name', '')), nullif(v->>'logo_url', ''), btrim(coalesce(v->>'url', '')), btrim(coalesce(v->>'line', '')), coalesce(nullif(btrim(v->>'button'), ''), 'Learn more'))
      returning * into r;
    else
      update sponsors set name = coalesce(nullif(btrim(v->>'name'), ''), name), logo_url = case when v ? 'logo_url' then nullif(v->>'logo_url', '') else logo_url end,
        url = coalesce(nullif(btrim(v->>'url'), ''), url), line = coalesce(btrim(v->>'line'), line), button = coalesce(nullif(btrim(v->>'button'), ''), button)
      where id = p_id and topic_id = p_topic returning * into r;
      if r.id is null then raise exception 'Sponsor not found'; end if;
    end if;
  exception when check_violation then
    raise exception 'A sponsor needs a name and an https link';
  end;
  return to_jsonb(r);
end;
$$;

create or replace function public.sponsor_remove(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from sponsors where id = p_id);
begin
  if ws is null or not is_member(ws) then raise exception 'Sponsor not found'; end if;
  delete from sponsors where id = p_id;
end;
$$;

-- A sponsor's numbers in each post that carries its block: sends, opens and human clicks on its link.
create or replace function public.sponsor_numbers(p_sponsor uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('email_id', e.id, 'subject', e.subject, 'at', coalesce(post_at(e.id), e.created_at),
           'sent', (select count(*) from email_messages m where m.email_id = e.id and m.sent_at is not null),
           'opened', (select count(*) from email_messages m where m.email_id = e.id and m.first_open_at is not null and not m.bot_open),
           'clicks', (select count(*) from email_events v join email_messages m on m.id = v.message_id
                      where m.email_id = e.id and v.kind = 'clicked' and coalesce((v.data->>'human')::boolean, true)
                        and split_part(e.links[(v.data->>'link')::int + 1], '?', 1) = split_part(s.url, '?', 1)))
         order by coalesce(post_at(e.id), e.created_at) desc), '[]'::jsonb)
  from sponsors s join emails e on e.topic_id = s.topic_id and e.status <> 'draft'
    and jsonb_path_exists(coalesce(e.doc, '{}'), '$.sections[*].columns[*].blocks[*] ? (@.type == "newsletter" && @.kind == "sponsor" && @.sponsor == $id)', jsonb_build_object('id', s.id::text))
  where s.id = p_sponsor;
$$;

-- Grow › Sponsors. Members.
create or replace function public.publication_sponsors(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('posts', sponsor_numbers(s.id)) order by s.created_at desc)
                   from sponsors s where s.topic_id = p_topic), '[]'::jsonb);
end;
$$;

-- Sponsor clicks in one post, for its report. Members.
create or replace function public.post_sponsor_clicks(p_email uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails;
begin
  select * into e from emails where id = p_email;
  if e.id is null or not is_member(e.workspace_id) then raise exception 'Post not found'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'clicks', x->>'clicks'))
                   from sponsors s cross join lateral jsonb_array_elements(sponsor_numbers(s.id)) x
                   where s.topic_id = e.topic_id and (x->>'email_id')::uuid = p_email), '[]'::jsonb);
end;
$$;

-- The read-only sponsor report: the sponsor and its numbers, no reader data. Service only.
create or replace function public.sponsor_report(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', s.name, 'logo_url', s.logo_url, 'url', s.url, 'newsletter', t.name, 'newsletter_logo', p.logo_url, 'posts', sponsor_numbers(s.id))
  from sponsors s join publications p on p.topic_id = s.topic_id join topics t on t.id = s.topic_id
  where s.report_token = p_token and length(coalesce(p_token, '')) >= 32;
$$;

-- K17 Welcome series -------------------------------------------------------------------------------------------------

-- What a welcome email's Skip if reads, kept on the contact as lists of newsletter ids: nl_paid (pays now) and
-- nl_source ("<topic>:<source>" of each join). Workflow conditions read them as contact.f.nl_paid and contact.f.nl_source.
create or replace function public.contact_nl_fact(p_contact uuid, p_key text, p_value text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update contacts set fields = jsonb_set(coalesce(fields, '{}'), array[p_key], to_jsonb(array(
    select distinct x from unnest(array(select jsonb_array_elements_text(case when jsonb_typeof(fields->p_key) = 'array' then fields->p_key else '[]' end))) x
    where x <> p_value
    union select p_value where p_on)))
  where id = p_contact;
end;
$$;

create or replace function public.subscription_events_nl_fact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'joined' and exists (select 1 from publications where topic_id = new.topic_id) then
    perform contact_nl_fact(new.contact_id, 'nl_source', new.topic_id || ':' || coalesce(new.source, 'manual'), true);
  end if;
  return new;
end;
$$;
drop trigger if exists subscription_events_nl_fact on public.subscription_events;
create trigger subscription_events_nl_fact after insert on public.subscription_events
for each row execute function public.subscription_events_nl_fact();

create or replace function public.paid_subscriptions_nl_fact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform contact_nl_fact(new.contact_id, 'nl_paid', new.topic_id::text, paid_now(new));
  return new;
end;
$$;
drop trigger if exists paid_subscriptions_nl_fact on public.paid_subscriptions;
create trigger paid_subscriptions_nl_fact after insert or update on public.paid_subscriptions
for each row execute function public.paid_subscriptions_nl_fact();

-- Each welcome email's numbers, by step: sent, opened, clicked and unsubscribed. Members.
create or replace function public.publication_welcome_stats(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_object_agg(x.step_id, jsonb_build_object('sent', x.sent, 'opened', x.opened, 'clicked', x.clicked, 'unsubscribed', x.unsub))
    from (
      select w.step_id,
        count(*) filter (where m.sent_at is not null) sent,
        count(*) filter (where m.first_open_at is not null and not m.bot_open) opened,
        count(*) filter (where m.first_click_at is not null) clicked,
        count(*) filter (where exists (select 1 from email_events v where v.message_id = m.id and v.kind = 'unsubscribed')) unsub
      from workflow_emails w join email_messages m on m.email_id = w.email_id
      where w.workflow_id = p.welcome_workflow
      group by w.step_id
    ) x
  ), '{}'::jsonb);
end;
$$;

-- Notices ------------------------------------------------------------------------------------------------------------

-- What a notice email needs about its newsletter. Service only (the worker).
create or replace function public.newsletter_notice_info(p_topic uuid, p_contact uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', t.name, 'slug', p.slug, 'logo_url', p.logo_url, 'archive_on', p.archive_on, 'workspace_id', p.workspace_id,
           'first_name', (select coalesce(nullif(btrim(first_name), ''), '') from contacts where id = p_contact and workspace_id = p.workspace_id),
           'email', (select email from contacts where id = p_contact and workspace_id = p.workspace_id and deleted_at is null))
  from publications p join topics t on t.id = p.topic_id where p.topic_id = p_topic;
$$;

-- Send a notice: to the newsletter's reader (p_contact) or to the team's address (p_to). One-to-one, not marketing.
-- Service only (the worker).
create or replace function public.newsletter_notice_send(p_topic uuid, p_contact uuid, p_to text, p_subject text, p_html text, p_text text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  eid uuid;
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if p_contact is not null and not exists (select 1 from contacts where id = p_contact and workspace_id = ws) then raise exception 'Reader not found'; end if;
  eid := email_create(ws, null, jsonb_build_object('kind', 'one_to_one', 'name', left(p_subject, 180), 'subject', left(p_subject, 300), 'preheader', '',
                      'html', p_html, 'text', p_text, 'links', '[]'::jsonb, 'marketing', false));
  if p_contact is not null then
    perform email_queue(eid, array[p_contact]);
  elsif coalesce(p_to, '') <> '' then
    perform email_queue_to(eid, array[p_to]);
  end if;
  return eid;
end;
$$;

-- Hourly (pg_cron when the server has it): judge referred joins.
create or replace function public.referral_settle_due() returns int
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from subscription_events e join publications p on p.topic_id = e.topic_id and p.referrals_on
             where e.kind = 'joined' and e.referrer is not null and e.at <= now() - interval '7 days'
               and not exists (select 1 from referral_joins j where j.topic_id = e.topic_id and j.contact_id = e.contact_id) limit 1) then
    perform enqueue_job(null, 'referral_settle', 'all', jsonb_build_object('lane', 'bulk'), 0, 5);
    return 1;
  end if;
  return 0;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('claritia-referrals', '41 * * * *', 'select public.referral_settle_due()');
  end if;
end $$;

-- Grants -------------------------------------------------------------------------------------------------------------

do $$
declare
  f text;
begin
  -- The app, for members (each checks is_member or is_owner itself).
  foreach f in array array['publication_recommend(uuid, uuid, boolean)', 'publication_recommend_pin(uuid, uuid, boolean)', 'publication_block(uuid, uuid, boolean)',
    'publication_recs_settings(uuid, jsonb)', 'publication_discover(uuid, jsonb)', 'publication_recommendations_read(uuid)', 'publication_pinned(uuid)',
    'publication_referrals_save(uuid, boolean, jsonb)', 'publication_referrals_read(uuid)', 'referral_reward_given(uuid, uuid, int, boolean)',
    'referral_reward_stripe(uuid, uuid, int)', 'referral_hold_decide(uuid, uuid, boolean)',
    'publication_plans_save(uuid, jsonb)', 'publication_tiers_save(uuid, jsonb)', 'publication_paid_read(uuid)', 'publication_failed_payments(uuid)',
    'coupon_save(uuid, jsonb)', 'coupon_off(uuid)', 'product_save(uuid, uuid, jsonb)', 'publication_products(uuid)', 'publication_revenue(uuid, int)',
    'publication_gifts_tips(uuid)', 'post_settings_save(uuid, jsonb)', 'sponsor_save(uuid, uuid, jsonb)', 'sponsor_remove(uuid)',
    'publication_sponsors(uuid)', 'post_sponsor_clicks(uuid)', 'publication_welcome_stats(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  -- The server only: public pages, the Stripe webhook, the worker and triggers.
  foreach f in array array['publication_blocked(uuid, uuid)', 'recommendation_sent(uuid, uuid)', 'newsletter_recommended(text, text)', 'newsletter_recjoin(uuid, uuid)',
    'referral_count(uuid, uuid)', 'referral_due(int)', 'newsletter_notice_queue(uuid, text, jsonb)', 'paid_gift_give(uuid, uuid, int)', 'download_link_new(uuid)',
    'referral_rewards_check(uuid, uuid)', 'referral_judge(jsonb)', 'referral_hub(text, text)', 'reader_rank(uuid, uuid)', 'reader_paid_for(uuid, uuid)',
    'publication_tiers_stripe(uuid, jsonb)', 'paid_checkout_info(text)', 'paid_apply(text, jsonb)', 'paid_failed(text, jsonb)', 'paid_trial_ending(text, jsonb)',
    'coupon_stripe(uuid, text, text)', 'paid_coupon_for(text, text)', 'gift_start(text, int, text, jsonb, text)', 'newsletter_contact(uuid, jsonb)',
    'gift_paid(text, jsonb)', 'gift_read(text)', 'gift_claim(text)', 'tip_info(text)', 'tip_add(text, jsonb)', 'product_public(text, text)',
    'product_sold(text, jsonb)', 'download_use(text)', 'sponsor_numbers(uuid)', 'sponsor_report(text)', 'contact_nl_fact(uuid, text, text, boolean)',
    'newsletter_notice_info(uuid, uuid)', 'newsletter_notice_send(uuid, uuid, text, text, text, text)', 'referral_settle_due()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;
