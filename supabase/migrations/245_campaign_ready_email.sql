-- The email when Tia finishes a campaign's work (docs/campaigns-notion-plan.md N5) shows what she made.
--   campaign_tasks.tia_made   what one run made: [{ "kind", "name", "href" }], so the email can find it.
--   alerts_to_email()         as before (219), and: Tia's alerts on one campaign wait until she's done there, so her
--                             tasks arrive in one email; each alert carries its campaign and task; a person who left
--                             the workspace gets nothing.
--   alert_works(...)          the emails, forms and pieces an alert email draws, with the brand and the time zone.
-- The worker on the version before keeps working: the old keys are all still there.

alter table public.campaign_tasks add column if not exists tia_made jsonb not null default '[]' check (jsonb_typeof(tia_made) = 'array' and pg_column_size(tia_made) <= 20000);

create or replace function public.alerts_to_email() returns jsonb
language sql security definer set search_path = public as $$
  with waiting as (
    select a.id, a.user_id, a.created_at,
      a.kind = 'review' or (a.kind = 'mention' and a.actor is null) as tia,
      case when a.href ~ '^/campaigns/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(/|$)' then split_part(a.href, '/', 3)::uuid end as plan
    from user_alerts a
    where a.emailed_at is null and a.read_at is null and a.kind in ('mention', 'assigned', 'approve', 'review')),
  timed as (
    select w.*, min(created_at) over g as oldest, max(created_at) over g as newest from waiting w window g as (partition by user_id, plan, tia)),
  due as (
    select t.id from timed t
    where case when t.tia and t.plan is not null then
        -- Never longer than 3 hours; a task she hasn't touched for 2 isn't waited for.
        t.oldest < now() - interval '3 hours'
        or (t.newest < now() - interval '15 minutes' and not exists (
          select 1 from campaign_tasks c where c.plan_id = t.plan and c.assignee = 'tia' and c.status in ('todo', 'doing') and c.updated_at > now() - interval '2 hours'))
      else t.created_at < now() - interval '15 minutes' end
    order by t.created_at limit 500),
  picked as (
    update user_alerts a set emailed_at = now()
    where a.id in (select id from user_alerts where id in (select id from due) and emailed_at is null for update skip locked)
    returning a.*)
  select coalesce(jsonb_agg(jsonb_build_object('user_id', g.user_id, 'workspace_id', g.workspace_id, 'email', u.email, 'alerts', g.alerts)), '[]'::jsonb)
  from (
    select a.user_id, a.workspace_id, jsonb_agg(jsonb_build_object('kind', a.kind, 'title', a.title, 'href', a.href,
        'plan', (select jsonb_build_object('id', p.id, 'name', p.name) from campaign_plans p where p.workspace_id = a.workspace_id and p.id::text = split_part(a.href, '/', 3)),
        'task', (select jsonb_build_object('status', t.status, 'tia', t.assignee = 'tia', 'note', t.tia_note, 'made', t.tia_made)
          from campaign_tasks t where t.workspace_id = a.workspace_id and split_part(a.href, '/', 4) = 'task' and t.id::text = split_part(a.href, '/', 5))
      ) order by a.created_at) as alerts
    from picked a group by 1, 2) g
  join auth.users u on u.id = g.user_id
  join workspace_members m on m.workspace_id = g.workspace_id and m.user_id = g.user_id;
$$;

create or replace function public.alert_works(p_ws uuid, p_plan uuid, p_emails uuid[], p_forms uuid[], p_items uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'timezone', coalesce((select timezone from send_settings where workspace_id = p_ws), 'UTC'),
    'emails', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'subject', subject, 'preheader', preheader, 'doc', doc)) from emails where workspace_id = p_ws and id = any (p_emails[1:8])), '[]'::jsonb),
    'forms', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'draft', draft, 'kit', brand_kit_id)) from forms where workspace_id = p_ws and id = any (p_forms[1:8])), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'title', title, 'channel', channel, 'note', note, 'ref', ref, 'goes_out', goes_out))
      from campaign_items where workspace_id = p_ws and plan_id = p_plan and (id = any (p_items[1:8]) or ref = any (p_emails[1:8]::text[]) or ref = any (p_forms[1:8]::text[]))), '[]'::jsonb),
    -- The workspace's own brand first, then the oldest with a look (src/lib/brand/workspaceKit.ts).
    'kits', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'tokens', k.tokens, 'logo_url', k.logo_url) order by k.id is not distinct from w.brand_kit_id desc, coalesce(k.tokens, '{}') <> '{}' desc, k.created_at)
      from brand_kits k join workspaces w on w.id = k.workspace_id where k.workspace_id = p_ws), '[]'::jsonb));
$$;
revoke execute on function public.alert_works(uuid, uuid, uuid[], uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.alert_works(uuid, uuid, uuid[], uuid[], uuid[]) to service_role;

notify pgrst, 'reload schema';
