-- Which migrations the database has had, for the deploy check (README, Deploy). deploy.sh records each file it runs
-- in claritia_ops.migrations, in the same transaction as the file. /api/version reports the newest name here next to
-- the newest file the image carries, and .github/workflows/build-images.yml fails the deploy when they differ, so a
-- migration that didn't run turns the run red instead of breaking a screen. Only the secret key can call it.
-- Safe to run twice.

create schema if not exists claritia_ops;
revoke all on schema claritia_ops from public;
create table if not exists claritia_ops.migrations (name text primary key, applied_at timestamptz not null default now());

create or replace function public.deploy_migration_latest() returns text
language sql stable security definer set search_path = '' as $$
  select name from claritia_ops.migrations
  where name ~ '^[0-9]+_[a-z0-9_]+\.sql$'
  order by split_part(name, '_', 1)::int desc
  limit 1
$$;

revoke all on function public.deploy_migration_latest() from public, anon, authenticated;
grant execute on function public.deploy_migration_latest() to service_role;
