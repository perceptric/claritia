-- Pick ad accounts (the Ads page's Select ad accounts, after Continue with Facebook and the other sign-ins): a sign-in
-- can reach many ad accounts, and the team picks the ones Claritia reads.
--   ad_accounts.off   true for an account the team left out. The ads_sync job skips it (ads_accounts_off), its
--                     numbers go, and no new numbers or linked audiences are kept for it (the triggers below), so a
--                     sync already running when the pick is saved can't bring them back.
-- An account found later (new in the ad platform) starts on, like every account before this.

alter table public.ad_accounts add column if not exists off boolean not null default false;

-- Owners pick the accounts to keep: p_on holds their ids. At least one; the rest are turned off, their numbers and
-- linked audiences removed. Returns how many are on.
create or replace function public.ads_accounts_pick(p_source uuid, p_on text[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  s sources;
  n int;
begin
  select * into s from sources where id = p_source and kind = any(ads_kinds());
  if s.id is null or not is_owner(s.workspace_id) then raise exception 'Only owners can pick ad accounts.'; end if;
  if coalesce(cardinality(p_on), 0) = 0 then raise exception 'Pick at least one account.'; end if;
  if cardinality(p_on) > 500 then raise exception 'Bad accounts'; end if;
  if not exists (select 1 from ad_accounts where source_id = p_source and account_id = any(p_on)) then
    raise exception 'Pick at least one account.';
  end if;
  update ad_accounts set off = not (account_id = any(p_on)), updated_at = now()
  where source_id = p_source and off is distinct from not (account_id = any(p_on));
  delete from ad_stats t using ad_accounts a
  where t.source_id = p_source and a.source_id = t.source_id and a.account_id = t.account_id and a.off;
  delete from ad_audiences d using ad_accounts a
  where d.source_id = p_source and a.source_id = d.source_id and a.account_id = d.account_id and a.off;
  select count(*) into n from ad_accounts where source_id = p_source and not off;
  return n;
end;
$$;
revoke all on function public.ads_accounts_pick(uuid, text[]) from public, anon;
grant execute on function public.ads_accounts_pick(uuid, text[]) to authenticated;

-- The accounts the job skips for a connection.
create or replace function public.ads_accounts_off(p_source uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(account_id order by account_id), '{}') from ad_accounts where source_id = p_source and off
$$;
revoke all on function public.ads_accounts_off(uuid) from public, anon, authenticated;

-- No numbers for an account that's off: a row for one is dropped as it's written.
create or replace function public.ad_stats_skip_off() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from ad_accounts where source_id = new.source_id and account_id = new.account_id and off) then return null; end if;
  return new;
end;
$$;
drop trigger if exists ad_stats_skip_off on public.ad_stats;
create trigger ad_stats_skip_off before insert or update on public.ad_stats for each row execute function public.ad_stats_skip_off();

-- No audience linked to an account that's off.
create or replace function public.ad_audiences_refuse_off() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from ad_accounts where source_id = new.source_id and account_id = new.account_id and off) then
    raise exception 'That ad account is turned off. Pick it again first.';
  end if;
  return new;
end;
$$;
drop trigger if exists ad_audiences_refuse_off on public.ad_audiences;
create trigger ad_audiences_refuse_off before insert on public.ad_audiences for each row execute function public.ad_audiences_refuse_off();
