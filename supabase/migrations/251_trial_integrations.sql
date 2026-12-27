-- 251: Tools on the free trial (docs/pricing.md, The trial; TRIAL_FEATURES in src/lib/plans.ts).
--   A trial that hasn't ended connects tools and sends leads to them, as Growth does. Salesforce stays on Scale. When
--   the trial ends the tools stop with it: what's connected stays, nothing new connects and nothing more is sent until
--   a plan is picked.
--   plan_allows  also answers yes for integrations while the workspace is open (plan_open, 225).
--   ads_due      an ad account or audience is only read and sent for a workspace that has integrations, so a trial
--                that ended costs nothing.
-- Safe to run twice.

create or replace function public.plan_allows(p_ws uuid, p_feature text) returns boolean
language sql stable security definer set search_path = public as $$
  select plan_rank(workspace_plan(p_ws)) >= plan_feature_rank(p_feature) or (p_feature = 'integrations' and plan_open(p_ws));
$$;

-- Each hour (cron): 198's, for workspaces with integrations only.
create or replace function public.ads_due() returns int
language plpgsql security definer set search_path = public as $$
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
$$;

revoke execute on function public.plan_allows(uuid, text) from public, anon, authenticated;
grant execute on function public.plan_allows(uuid, text) to service_role;
revoke execute on function public.ads_due() from public, anon, authenticated;
grant execute on function public.ads_due() to service_role;

notify pgrst, 'reload schema';
