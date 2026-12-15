-- Ads (docs/conversion-layout-plan.md Part 6): every ad account's numbers, and lists sent up as ad audiences.
--   ad_accounts   the ad accounts each Google Ads, Meta or LinkedIn connection reaches (saved by the ads_sync job).
--   ad_syncs      one row a connection: when it last synced, its error, and the permissions its sign-in lacks.
--   ad_stats      each campaign's spend (in micros of the account's currency), impressions, clicks and conversions
--                 per day. ads_stats_save replaces one account's window in place: a row that didn't change isn't
--                 written, a day the platform no longer reports goes, so a sync run twice changes nothing.
--   ad_audiences  a list linked to an ad account: its remote audience, status, how many people went up and the place
--                 in the list it got to (cursor_at, cursor_id). ads_audience_progress moves the place only from where
--                 the job read it, in the same statement that counts the batch, so a crash resumes after the last
--                 batch that went up.
-- ads_due (hourly, pg_cron when the server has it) queues ads_sync for connections not synced in 23 hours, and
-- ads_audience_sync for linked lists with new members. The connect routes queue ads_sync right after a connection.
-- Only people who agreed to get marketing email (their latest email consent is a granted opt-in), who aren't
-- suppressed or erased, go up, as SHA-256 of the trimmed, lower-case email (done by the job).
-- Members read their workspace's rows; owners link and unlink audiences.

create table if not exists public.ad_accounts (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source_id uuid not null references public.sources (id) on delete cascade,
  platform text not null check (platform in ('google_ads', 'meta_ads', 'linkedin_ads')),
  account_id text not null check (account_id ~ '^[0-9]{1,24}$'),
  name text not null default '' check (length(name) <= 200),
  currency text check (currency ~ '^[A-Z]{3}$'),
  -- Google Ads: the manager account it's reached through.
  login_id text check (login_id ~ '^[0-9]{1,24}$'),
  updated_at timestamptz not null default now(),
  primary key (source_id, account_id)
);
create index if not exists ad_accounts_ws on public.ad_accounts (workspace_id);

create table if not exists public.ad_syncs (
  source_id uuid primary key references public.sources (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  platform text not null check (platform in ('google_ads', 'meta_ads', 'linkedin_ads')),
  started_at timestamptz,
  synced_at timestamptz,
  error text check (length(error) <= 500),
  missing text[] not null default '{}' check (cardinality(missing) <= 10)
);
create index if not exists ad_syncs_ws on public.ad_syncs (workspace_id);

create table if not exists public.ad_stats (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source_id uuid not null references public.sources (id) on delete cascade,
  platform text not null check (platform in ('google_ads', 'meta_ads', 'linkedin_ads')),
  account_id text not null check (account_id ~ '^[0-9]{1,24}$'),
  campaign_id text not null check (length(campaign_id) between 1 and 64),
  campaign_name text not null default '' check (length(campaign_name) <= 300),
  day date not null,
  spend_micros bigint not null default 0 check (spend_micros >= 0),
  impressions bigint not null default 0 check (impressions >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  conversions numeric(18, 4) not null default 0 check (conversions >= 0),
  updated_at timestamptz not null default now(),
  primary key (source_id, account_id, campaign_id, day)
);
create index if not exists ad_stats_ws_day on public.ad_stats (workspace_id, day);

create table if not exists public.ad_audiences (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  list_id uuid not null references public.lists (id) on delete cascade,
  source_id uuid not null references public.sources (id) on delete cascade,
  platform text not null check (platform in ('google_ads', 'meta_ads', 'linkedin_ads')),
  account_id text not null check (account_id ~ '^[0-9]{1,24}$'),
  remote_id text check (length(remote_id) between 1 and 200),
  status text not null default 'pending' check (status in ('pending', 'syncing', 'ready', 'error')),
  sent int not null default 0 check (sent >= 0),
  cursor_at timestamptz,
  cursor_id uuid,
  -- Google Customer Match: the owner accepted Google's Customer Match terms when linking.
  terms boolean not null default false,
  tried_at timestamptz,
  synced_at timestamptz,
  error text check (length(error) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (list_id, source_id, account_id)
);
create index if not exists ad_audiences_ws on public.ad_audiences (workspace_id);

-- A list's members in the order they joined, for the audience job's pages. On a busy production table, create it
-- `concurrently` by hand first; this then skips.
create index if not exists list_members_added on public.list_members (list_id, added_at, contact_id);

do $$
declare
  t text;
begin
  foreach t in array array['ad_accounts', 'ad_syncs', 'ad_stats', 'ad_audiences'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select using (is_member(workspace_id))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end;
$$;

create or replace function public.ads_kinds() returns text[]
language sql immutable as $$ select array['google_ads', 'meta_ads', 'linkedin_ads'] $$;

-- The job ---------------------------------------------------------------------------------------------------------

-- A sync starts: the connection's workspace and platform, and whether it never synced (the first sync reads 90 days).
create or replace function public.ads_sync_begin(p_source uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s sources;
  y ad_syncs;
begin
  select * into s from sources where id = p_source;
  if s.id is null or s.status = 'disconnected' or not (s.kind = any(ads_kinds())) then return null; end if;
  insert into ad_syncs (source_id, workspace_id, platform, started_at) values (s.id, s.workspace_id, s.kind, now())
  on conflict (source_id) do update set started_at = now()
  returning * into y;
  return jsonb_build_object('workspace_id', s.workspace_id, 'platform', s.kind, 'first', y.synced_at is null);
end;
$$;

-- The ad accounts a connection reaches. An empty answer changes nothing (a hiccup never drops the accounts).
create or replace function public.ads_accounts_save(p_source uuid, p_accounts jsonb) returns int
language plpgsql security definer set search_path = public as $$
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
  delete from ad_accounts a where a.source_id = p_source
    and not exists (select 1 from jsonb_array_elements(p_accounts) x where x->>'id' = a.account_id);
  select count(*) into n from ad_accounts where source_id = p_source;
  return n;
end;
$$;

-- One account's days from p_from to p_to, as the platform reports them now. Rows the same as before aren't written;
-- a campaign and day the platform no longer reports in the window goes. Returns the rows written or removed.
create or replace function public.ads_stats_save(p_source uuid, p_account text, p_from date, p_to date, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  s sources;
  written int := 0;
  removed int := 0;
begin
  select * into s from sources where id = p_source;
  if s.id is null or not (s.kind = any(ads_kinds())) then return 0; end if;
  if coalesce(p_account, '') !~ '^[0-9]{1,24}$' then raise exception 'Bad account'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'Bad window'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 50000 then raise exception 'Bad stats'; end if;
  -- A campaign and day sent twice (two pages that overlap) count once, summed.
  with r as (
    select x->>'campaign_id' as campaign_id, left(coalesce((array_agg(x->>'campaign_name'))[1], ''), 300) as campaign_name,
           (x->>'day')::date as day, sum(greatest(coalesce((x->>'spend_micros')::bigint, 0), 0)) as spend,
           sum(greatest(coalesce((x->>'impressions')::bigint, 0), 0)) as imp, sum(greatest(coalesce((x->>'clicks')::bigint, 0), 0)) as clicks,
           round(sum(greatest(coalesce((x->>'conversions')::numeric, 0), 0)), 4) as conv
    from jsonb_array_elements(p_rows) x
    where length(coalesce(x->>'campaign_id', '')) between 1 and 64 and (x->>'day')::date between p_from and p_to
    group by x->>'campaign_id', (x->>'day')::date
  ), up as (
    insert into ad_stats (workspace_id, source_id, platform, account_id, campaign_id, campaign_name, day, spend_micros, impressions, clicks, conversions)
    select s.workspace_id, s.id, s.kind, p_account, r.campaign_id, r.campaign_name, r.day, r.spend, r.imp, r.clicks, r.conv from r
    on conflict (source_id, account_id, campaign_id, day) do update set campaign_name = excluded.campaign_name,
      spend_micros = excluded.spend_micros, impressions = excluded.impressions, clicks = excluded.clicks,
      conversions = excluded.conversions, updated_at = now()
    where (ad_stats.campaign_name, ad_stats.spend_micros, ad_stats.impressions, ad_stats.clicks, ad_stats.conversions)
      is distinct from (excluded.campaign_name, excluded.spend_micros, excluded.impressions, excluded.clicks, excluded.conversions)
    returning 1
  )
  select count(*) into written from up;
  with gone as (
    delete from ad_stats t where t.source_id = p_source and t.account_id = p_account and t.day between p_from and p_to
      and not exists (select 1 from jsonb_array_elements(p_rows) x where x->>'campaign_id' = t.campaign_id and (x->>'day')::date = t.day)
    returning 1
  )
  select count(*) into removed from gone;
  return written + removed;
end;
$$;

-- The end of a sync: synced when there's no error, or when `p_synced` says the other accounts went through (the error
-- names the account that didn't); `p_missing` the permissions the sign-in lacks.
create or replace function public.ads_sync_done(p_source uuid, p_error text, p_missing text[] default '{}', p_synced boolean default false) returns void
language sql security definer set search_path = public as $$
  update ad_syncs set synced_at = case when p_error is null or p_synced then now() else synced_at end, error = left(p_error, 500),
    missing = coalesce((select array_agg(x.p order by x.p) from (select distinct left(u.v, 40) as p from unnest(p_missing) as u(v) limit 10) x), '{}')
  where source_id = p_source;
$$;

-- Audiences --------------------------------------------------------------------------------------------------------

-- What the audience job needs: the audience, its list's name, its connection and the ad account's manager.
create or replace function public.ads_audience_load(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(a) || jsonb_build_object(
    'list_name', (select l.name from lists l where l.id = a.list_id),
    'source_status', (select s.status from sources s where s.id = a.source_id),
    'login_id', (select x.login_id from ad_accounts x where x.source_id = a.source_id and x.account_id = a.account_id))
  from ad_audiences a where a.id = p_id;
$$;

-- The remote audience, kept once: a second job that made one too gets the first one back.
create or replace function public.ads_audience_remote(p_id uuid, p_remote text) returns text
language plpgsql security definer set search_path = public as $$
declare
  r text;
begin
  if length(coalesce(p_remote, '')) not between 1 and 200 then raise exception 'Bad audience'; end if;
  update ad_audiences set remote_id = p_remote where id = p_id and remote_id is null;
  select remote_id into r from ad_audiences where id = p_id;
  return r;
end;
$$;

-- The next members after the audience's place in its list, in the order they joined: the emails of the ones who may
-- go up, and the place after the last one read. Members who joined in the last p_settle_s seconds wait for the next
-- run, so one still being added is never skipped.
create or replace function public.ads_audience_page(p_id uuid, p_limit int, p_settle_s int default 120) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a ad_audiences;
  out jsonb;
begin
  select * into a from ad_audiences where id = p_id;
  if a.id is null then return null; end if;
  with scan as (
    select m.contact_id, m.added_at from list_members m
    where m.list_id = a.list_id and m.added_at <= now() - make_interval(secs => greatest(coalesce(p_settle_s, 0), 0))
      and (a.cursor_at is null or (m.added_at, m.contact_id) > (a.cursor_at, a.cursor_id))
    order by m.added_at, m.contact_id
    limit least(greatest(coalesce(p_limit, 1), 1), 10000)
  ), ok as (
    select s.contact_id, s.added_at, c.email_clean from scan s join contacts c on c.id = s.contact_id
    where c.workspace_id = a.workspace_id and c.deleted_at is null and coalesce(c.email_clean, '') <> ''
      and not exists (select 1 from suppressions x where x.workspace_id = a.workspace_id and x.email_clean = c.email_clean)
      and not exists (select 1 from erasures e where e.workspace_id = a.workspace_id and e.value_hash = sha256(convert_to(c.email_clean, 'UTF8')))
      and coalesce((select k.status = 'granted' and k.basis = 'opt_in' from consents k
                    where k.contact_id = c.id and k.channel = 'email' order by k.at desc, k.id desc limit 1), false)
  ), last as (
    select added_at, contact_id from scan order by added_at desc, contact_id desc limit 1
  )
  select jsonb_build_object(
    'scanned', (select count(*) from scan),
    'last_at', (select added_at from last),
    'last_id', (select contact_id from last),
    'emails', coalesce((select jsonb_agg(email_clean order by added_at, contact_id) from ok), '[]'::jsonb)
  ) into out;
  return out;
end;
$$;

-- One batch went up: move the place from where the job read it to the batch's end and count it, in one statement.
-- False when the place moved since (another job sent it), so nothing is counted twice.
create or replace function public.ads_audience_progress(p_id uuid, p_from_at timestamptz, p_from_id uuid, p_to_at timestamptz, p_to_id uuid, p_sent int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_to_at is null or p_to_id is null then raise exception 'Bad place'; end if;
  update ad_audiences set cursor_at = p_to_at, cursor_id = p_to_id, sent = sent + greatest(coalesce(p_sent, 0), 0),
    status = 'syncing', error = null, tried_at = now()
  where id = p_id and cursor_at is not distinct from p_from_at and cursor_id is not distinct from p_from_id;
  return found;
end;
$$;

-- The end of a run: ready, or an error the team can read.
create or replace function public.ads_audience_done(p_id uuid, p_error text) returns void
language sql security definer set search_path = public as $$
  update ad_audiences set status = case when p_error is null then 'ready' else 'error' end, error = left(p_error, 500),
    tried_at = now(), synced_at = case when p_error is null then now() else synced_at end
  where id = p_id;
$$;

-- Owners link a list to an ad account; the job sends its members up at once.
create or replace function public.ads_audience_link(p_ws uuid, p_list uuid, p_source uuid, p_account text, p_terms boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s sources;
  aid uuid;
begin
  if not is_owner(p_ws) then raise exception 'Only owners can link audiences.'; end if;
  if not exists (select 1 from lists where id = p_list and workspace_id = p_ws) then raise exception 'List not found'; end if;
  select * into s from sources where id = p_source and workspace_id = p_ws and status <> 'disconnected' and kind = any(ads_kinds());
  if s.id is null then raise exception 'Connect the ad account first.'; end if;
  if not exists (select 1 from ad_accounts where source_id = p_source and account_id = p_account) then raise exception 'Ad account not found'; end if;
  if s.kind = 'google_ads' and not coalesce(p_terms, false) then raise exception 'Accept Google''s Customer Match terms to link this list.'; end if;
  if (select count(*) from ad_audiences where workspace_id = p_ws) >= 100 then raise exception 'Up to 100 linked audiences'; end if;
  insert into ad_audiences (workspace_id, list_id, source_id, platform, account_id, terms, created_by)
  values (p_ws, p_list, s.id, s.kind, p_account, coalesce(p_terms, false), auth.uid())
  on conflict (list_id, source_id, account_id) do update set terms = ad_audiences.terms or excluded.terms
  returning id into aid;
  perform enqueue_job(p_ws, 'ads_audience_sync', aid::text, jsonb_build_object('audience', aid, 'lane', 'bulk'), 0, 5);
  return aid;
end;
$$;

-- Unlinking stops the sending; the audience stays in the ad account.
create or replace function public.ads_audience_unlink(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
begin
  select workspace_id into ws from ad_audiences where id = p_id;
  if ws is null or not is_owner(ws) then raise exception 'Only owners can unlink audiences.'; end if;
  delete from ad_audiences where id = p_id;
end;
$$;

-- The page ---------------------------------------------------------------------------------------------------------

-- Each campaign's numbers over the last p_days days (7, 30 or 90), with its leads: the workspace's own form fills
-- whose utm_campaign is the campaign's name or id, leaving out spam and tests. `leads` overall counts each fill once.
create or replace function public.ads_report(p_ws uuid, p_days int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := case when p_days in (7, 30, 90) then p_days else 30 end;
  since date;
  out jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  since := current_date - (days - 1);
  with st as (
    select s.platform, s.source_id, s.account_id, s.campaign_id,
           (array_agg(s.campaign_name order by s.day desc))[1] as name,
           sum(s.spend_micros) as spend, sum(s.impressions) as imp, sum(s.clicks) as clicks, sum(s.conversions) as conv
    from ad_stats s where s.workspace_id = p_ws and s.day >= since
    group by s.platform, s.source_id, s.account_id, s.campaign_id
  ), fills as (
    select lower(btrim(x.hidden->>'utm_campaign')) as k, count(*) as n from submissions x
    where x.workspace_id = p_ws and x.created_at >= since::timestamptz and not x.spam and not x.test
      and coalesce(btrim(x.hidden->>'utm_campaign'), '') <> ''
    group by 1
  ), camp as (
    select st.*, a.currency, a.name as account_name,
           coalesce((select sum(f.n) from fills f where f.k = lower(btrim(st.name)) or f.k = lower(st.campaign_id)), 0) as leads
    from st left join ad_accounts a on a.source_id = st.source_id and a.account_id = st.account_id
  )
  select jsonb_build_object(
    'days', days,
    'leads', coalesce((select sum(f.n) from fills f where exists (select 1 from st where f.k = lower(btrim(st.name)) or f.k = lower(st.campaign_id))), 0),
    'campaigns', coalesce((select jsonb_agg(jsonb_build_object('platform', r.platform, 'account_id', r.account_id,
        'account_name', r.account_name, 'campaign_id', r.campaign_id, 'name', r.name, 'currency', r.currency,
        'spend_micros', r.spend, 'impressions', r.imp, 'clicks', r.clicks, 'conversions', r.conv, 'leads', r.leads)
        order by r.spend desc, r.name) from camp r), '[]'::jsonb)
  ) into out;
  return out;
end;
$$;

-- The hour ---------------------------------------------------------------------------------------------------------

-- Connections not synced in 23 hours (and not tried in the last hour), and linked lists with members waiting.
create or replace function public.ads_due() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select s.id, s.workspace_id from sources s left join ad_syncs y on y.source_id = s.id
    where s.kind = any(ads_kinds()) and s.status <> 'disconnected'
      and (y.source_id is null or ((y.synced_at is null or y.synced_at < now() - interval '23 hours')
                                   and (y.started_at is null or y.started_at < now() - interval '1 hour')))
    order by y.synced_at nulls first
    limit 2000
  loop
    perform enqueue_job(r.workspace_id, 'ads_sync', r.id::text, jsonb_build_object('source_id', r.id, 'lane', 'bulk'), 0, 5);
    n := n + 1;
  end loop;
  for r in
    select a.id, a.workspace_id from ad_audiences a join sources s on s.id = a.source_id and s.status <> 'disconnected'
    where (a.tried_at is null or a.tried_at < now() - interval '50 minutes')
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
$$;

do $$
declare
  f text;
begin
  foreach f in array array['ads_sync_begin(uuid)', 'ads_accounts_save(uuid, jsonb)', 'ads_stats_save(uuid, text, date, date, jsonb)',
    'ads_sync_done(uuid, text, text[], boolean)', 'ads_audience_load(uuid)', 'ads_audience_remote(uuid, text)', 'ads_audience_page(uuid, int, int)',
    'ads_audience_progress(uuid, timestamptz, uuid, timestamptz, uuid, int)', 'ads_audience_done(uuid, text)', 'ads_due()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['ads_audience_link(uuid, uuid, uuid, text, boolean)', 'ads_audience_unlink(uuid)', 'ads_report(uuid, int)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('claritia-ads', '23 * * * *', 'select public.ads_due()');
  end if;
end $$;
