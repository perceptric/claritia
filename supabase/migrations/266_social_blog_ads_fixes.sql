-- 266: Social, Blog and Ads: nothing goes out twice, and nobody is left out for good.
--   social_sends       each new social post and public reply while it's being sent. When the social service's answer is
--                      lost, the next try looks for the first one before it sends again (src/lib/social/once.ts).
--   blog_posts         remote_site is where remote_id lives, so a post is never updated on another site; live_at is when
--                      it goes live there; publish_until keeps two publishes apart; publish_try is a publish whose
--                      answer isn't known yet. The body's limit counts the characters the server counts.
--   ads_accounts_save  an ad account the team left out stays out, also when the platform hides it for a day.
--   ads_due            goes through every linked list again once a day, so someone who agreed later, or joined with an
--                      old date, goes up too. The platforms change nothing for people they already have.
-- Safe to run twice.

create table if not exists public.social_sends (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  id uuid not null,
  sent jsonb not null,
  ref text check (length(ref) <= 300),
  tried_at timestamptz not null default now(),
  primary key (workspace_id, id)
);
alter table public.social_sends enable row level security;
revoke all on public.social_sends from public, anon, authenticated;
grant all on public.social_sends to service_role;

alter table public.blog_posts add column if not exists remote_site text check (length(remote_site) <= 300);
alter table public.blog_posts add column if not exists live_at timestamptz;
alter table public.blog_posts add column if not exists publish_until timestamptz not null default '-infinity';
alter table public.blog_posts add column if not exists publish_try jsonb;

-- Posts published before this: on the connected site when that connection is older than the publish. The others are
-- looked for on the site before anything there is changed. The same names as placeOf in src/lib/blog/server.ts.
update public.blog_posts p
set remote_site = case p.cms when 'webflow' then c.config->>'collectionId' when 'hubspot' then c.config->>'blogId' else c.site end
from public.site_connections c
where c.workspace_id = p.workspace_id and c.kind = p.cms and c.created_at <= p.published_at
  and p.remote_id is not null and p.remote_site is null;

-- The server allows 400,000 characters of JSON; as text here the same body has a space after each comma and colon.
alter table public.blog_posts drop constraint if exists blog_posts_body_check;
alter table public.blog_posts add constraint blog_posts_body_check
  check (jsonb_typeof(body) = 'object' and length(body::text) <= 800000) not valid;

alter table public.ad_audiences add column if not exists swept_at timestamptz;

create or replace function public.ads_accounts_save(p_source uuid, p_accounts jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s sources;
  n int;
begin
  select * into s from sources where id = p_source;
  if s.id is null or not (s.kind = any(ads_kinds())) then return 0; end if;
  if jsonb_typeof(p_accounts) <> 'array' or jsonb_array_length(p_accounts) > 500 then raise exception 'Bad accounts'; end if;
  if jsonb_array_length(p_accounts) = 0 then return 0; end if;
  insert into ad_accounts (workspace_id, source_id, platform, account_id, name, currency, login_id)
  select distinct on (a->>'id') s.workspace_id, s.id, s.kind, a->>'id', left(coalesce(a->>'name', ''), 200),
         case when coalesce(a->>'currency', '') ~ '^[A-Z]{3}$' then a->>'currency' end,
         case when coalesce(a->>'login', '') ~ '^[0-9]{1,24}$' then a->>'login' end
  from jsonb_array_elements(p_accounts) a
  where coalesce(a->>'id', '') ~ '^[0-9]{1,24}$'
  on conflict (source_id, account_id) do update set name = excluded.name, currency = excluded.currency,
    login_id = excluded.login_id, updated_at = now()
  where (ad_accounts.name, ad_accounts.currency, ad_accounts.login_id) is distinct from (excluded.name, excluded.currency, excluded.login_id);
  -- One the team left out stays, so it's still left out when the platform lists it again.
  delete from ad_accounts a where a.source_id = p_source and not a.off
    and not exists (select 1 from jsonb_array_elements(p_accounts) x where x->>'id' = a.account_id);
  select count(*) into n from ad_accounts where source_id = p_source;
  return n;
end;
$function$;

create or replace function public.ads_due()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  n int := 0;
begin
  for r in
    select s.id, s.workspace_id from sources s left join ad_syncs y on y.source_id = s.id
    where s.kind = any(ads_kinds()) and s.status <> 'disconnected'
      and plan_allows(s.workspace_id, 'integrations')
      and (y.source_id is null or ((y.synced_at is null or y.synced_at < now() - interval '23 hours')
                                   and (y.started_at is null or y.started_at < now() - interval '1 hour')))
    order by y.synced_at nulls first
    limit 2000
  loop
    perform enqueue_job(r.workspace_id, 'ads_sync', r.id::text, jsonb_build_object('source_id', r.id, 'lane', 'bulk'), 0, 5);
    n := n + 1;
  end loop;
  -- A finished audience starts at the top of its list again once a day, the longest waiting first.
  update ad_audiences set cursor_at = null, cursor_id = null, sent = 0, swept_at = now()
  where id in (
    select a.id from ad_audiences a join sources s on s.id = a.source_id and s.status <> 'disconnected'
    where a.status = 'ready' and coalesce(a.swept_at, a.created_at) < now() - interval '1 day'
      and plan_allows(a.workspace_id, 'integrations')
    order by coalesce(a.swept_at, a.created_at)
    limit 200
    for update of a skip locked);
  for r in
    select a.id, a.workspace_id from ad_audiences a join sources s on s.id = a.source_id and s.status <> 'disconnected'
    where (a.tried_at is null or a.tried_at < now() - interval '50 minutes')
      and plan_allows(a.workspace_id, 'integrations')
      and (a.status in ('pending', 'error') or exists (
        select 1 from list_members m where m.list_id = a.list_id and m.added_at <= now() - interval '2 minutes'
          and (a.cursor_at is null or (m.added_at, m.contact_id) > (a.cursor_at, a.cursor_id))))
    order by a.tried_at nulls first
    limit 2000
  loop
    perform enqueue_job(r.workspace_id, 'ads_audience_sync', r.id::text, jsonb_build_object('audience', r.id, 'lane', 'bulk'), 0, 5);
    n := n + 1;
  end loop;
  return n;
end;
$function$;
