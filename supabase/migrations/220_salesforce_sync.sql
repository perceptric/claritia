-- 220: two-way Salesforce sync (docs/salesforce-sync-plan.md). The sync engine from 036 and 040 runs again for
-- Salesforce only, under new job kinds: the old kinds (source_pull, crm_push, crm_activity) stay removed (116), so
-- jobs queued before 116 never run. A source syncs only when its owner turns Sync on (settings.sync) and the
-- workspace is on Business. Meetings go to Salesforce as Events; email opens join the activity.

-- Settings: sync on or off, and which way people move.
create or replace function public.source_settings_ok(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
    and coalesce(p->'objects'->>'contacts', 'in') in ('both', 'in', 'off')
    and coalesce(p->'objects'->>'companies', 'in') in ('both', 'in', 'off')
    and coalesce(p->'objects'->>'opportunities', 'in') in ('in', 'off')
    and coalesce(p->'objects'->>'lists', 'in') in ('in', 'off')
    and coalesce(p->'objects'->>'suppressions', 'in') in ('in', 'off')
    and coalesce(p->>'push_new', 'lifecycle') in ('all', 'lifecycle', 'none')
    and coalesce(p->>'basis', 'none') in ('opt_in', 'soft_opt_in', 'legitimate_interest', 'none')
    and coalesce(jsonb_typeof(p->'activity'), 'boolean') = 'boolean'
    and coalesce(jsonb_typeof(p->'sync'), 'boolean') = 'boolean'
    and coalesce(p->>'direction', 'both') in ('both', 'in', 'out')
    and coalesce((p->>'every_min')::int, 60) between 2 and 1440
    and (p->>'list_id' is null or p->>'list_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
$$;

-- A source that syncs: Salesforce, active, Sync on, and the workspace's plan has Salesforce.
create or replace function public.crm_syncs(s public.sources) returns boolean
language sql stable security definer set search_path = public as $$
  select s.kind = 'salesforce' and s.status = 'active' and coalesce((s.settings->>'sync')::boolean, false)
    and plan_allows(s.workspace_id, 'salesforce');
$$;

-- Each minute (cron): reads when due, writes when people changed here, and activity when there are new events.
create or replace function public.sources_due() returns int
language plpgsql security definer set search_path = public as $$
declare
  s record;
  n int := 0;
begin
  for s in
    select so.id, so.workspace_id from sources so
    where so.kind = 'salesforce' and so.status = 'active' and so.next_run_at <= now()
      and coalesce(so.settings->>'direction', 'both') in ('both', 'in') and crm_syncs(so)
    order by so.next_run_at limit 500
  loop
    perform enqueue_job(s.workspace_id, 'crm_sync_in', s.id::text, jsonb_build_object('source_id', s.id), 0, 5);
    update sources set next_run_at = now() + make_interval(mins => coalesce((settings->>'every_min')::int, 5)) where id = s.id;
    n := n + 1;
  end loop;
  for s in
    select so.id, so.workspace_id from sources so
    where so.kind = 'salesforce' and so.status = 'active' and coalesce(so.settings->>'direction', 'both') in ('both', 'out')
      and (so.settings->'objects'->>'contacts') = 'both' and crm_syncs(so)
      and exists (select 1 from contacts c where c.workspace_id = so.workspace_id and c.deleted_at is null
                  and (so.push_cursor is null or c.updated_at > split_part(so.push_cursor, '|', 1)::timestamptz))
    limit 500
  loop
    perform enqueue_job(s.workspace_id, 'crm_sync_out', s.id::text, jsonb_build_object('source_id', s.id), 0, 5);
    n := n + 1;
  end loop;
  for s in
    select so.id, so.workspace_id from sources so
    where so.kind = 'salesforce' and so.status = 'active' and coalesce((so.settings->>'activity')::boolean, true)
      and coalesce(so.settings->>'direction', 'both') in ('both', 'out') and crm_syncs(so)
      and (so.activity_at is null or so.activity_at < now() - interval '1 hour'
           or exists (select 1 from contact_events e where e.workspace_id = so.workspace_id and e.kind = any(activity_kinds())
                      and e.at > so.activity_at - interval '1 minute'))
    limit 500
  loop
    perform enqueue_job(s.workspace_id, 'crm_sync_activity', s.id::text, jsonb_build_object('source_id', s.id), 0, 5);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Sync now, from the Salesforce sheet.
create or replace function public.source_sync_now(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s sources%rowtype;
begin
  select * into s from sources where id = p_id;
  if s.id is null or not is_member(s.workspace_id) then
    raise exception 'Source not found';
  end if;
  if s.status not in ('active', 'error') then
    raise exception 'Turn the source on first';
  end if;
  if s.kind <> 'salesforce' or not coalesce((s.settings->>'sync')::boolean, false) then
    raise exception 'Turn on Sync first';
  end if;
  if not plan_allows(s.workspace_id, 'salesforce') then
    raise exception 'Salesforce is on Business.';
  end if;
  if coalesce(s.settings->>'direction', 'both') = 'out' then
    perform enqueue_job(s.workspace_id, 'crm_sync_out', p_id::text, jsonb_build_object('source_id', p_id), 0, 5);
  else
    perform enqueue_job(s.workspace_id, 'crm_sync_in', p_id::text, jsonb_build_object('source_id', p_id), 0, 5);
  end if;
end;
$$;

-- Kinds Salesforce hears about: meetings join email and forms.
create or replace function public.activity_kinds() returns text[]
language sql immutable as $$
  select array['email.sent', 'email.opened', 'email.clicked', 'email.unsubscribed', 'form.submitted',
               'meeting.booked', 'meeting.rescheduled', 'meeting.canceled', 'meeting.no_show']
$$;

-- Events from the last 3 days for linked contacts, not yet claimed. A meeting event carries its meeting: type name,
-- start, end, link and status, for the Salesforce Event.
create or replace function public.activity_candidates(p_source uuid, p_limit int default 200) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select * from sources where id = p_source)
  select coalesce(jsonb_agg(x order by x->>'at', x->>'id'), '[]') from (
    select jsonb_build_object(
      'id', e.id, 'kind', e.kind, 'at', to_char(e.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'contact_id', e.contact_id,
      'external_id', l.external_id, 'data', e.data,
      'subject', (select em.subject from emails em where em.id = nullif(e.data->>'email_id', '')::uuid and em.workspace_id = e.workspace_id),
      'meeting', (select jsonb_build_object(
                    'name', coalesce(mt.name, 'Meeting'),
                    'start', to_char(m.start_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                    'end', to_char(m.end_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                    'url', m.location->>'url', 'status', m.status, 'reason', m.cancel_reason,
                    -- The Salesforce Event made for this meeting before, so a move or a cancel changes it.
                    'event_id', (select a.external_id from activity_out a
                                 join contact_events e2 on e2.id = a.event_id and e2.workspace_id = e.workspace_id and e2.contact_id = e.contact_id
                                 where a.source_id = s.id and a.status = 'sent' and a.kind in ('meeting.booked', 'meeting.rescheduled')
                                   and e2.data->>'meeting_id' = e.data->>'meeting_id' and a.external_id like '00U%'
                                 order by a.claimed_at desc limit 1))
                  from meetings m left join meeting_types mt on mt.id = m.type_id
                  where e.kind like 'meeting.%' and m.id = nullif(e.data->>'meeting_id', '')::uuid and m.workspace_id = e.workspace_id)) x
    from s join contact_events e on e.workspace_id = s.workspace_id and e.kind = any(activity_kinds()) and e.at > now() - interval '3 days'
    join source_links l on l.source_id = s.id and l.object = 'contact' and l.local_id = e.contact_id and l.deleted_at is null
    where not exists (select 1 from activity_out a where a.source_id = s.id and a.event_id = e.id)
    order by e.at, e.id
    limit least(greatest(p_limit, 1), 500)
  ) y;
$$;

-- The Salesforce sheet: settings, how the last runs went, and how many people are linked.
create or replace function public.source_sync_state(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s sources%rowtype;
begin
  select * into s from sources where id = p_id;
  if s.id is null or not is_member(s.workspace_id) then
    raise exception 'Source not found';
  end if;
  return jsonb_build_object(
    'id', s.id, 'kind', s.kind, 'status', s.status, 'settings', s.settings,
    'last_run_at', s.last_run_at, 'last_error', s.last_error, 'activity_at', s.activity_at,
    'allowed', plan_allows(s.workspace_id, 'salesforce'),
    'linked', (select count(*) from source_links l where l.source_id = s.id and l.object = 'contact' and l.deleted_at is null),
    'runs', coalesce((select jsonb_agg(r order by r->>'started_at' desc) from (
      select jsonb_build_object('object', object, 'direction', direction, 'started_at', started_at, 'finished_at', finished_at,
                                'pulled', pulled, 'written', written, 'skipped', skipped, 'errors', errors, 'error', error) r
      from source_runs where source_id = s.id order by started_at desc limit 8) x), '[]'));
end;
$$;

-- A person's records in a CRM, for the Salesforce mark in Audiences.
create or replace function public.contact_crm_links(p_contact uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', s.kind, 'external_id', l.external_id) order by s.kind), '[]')
  from source_links l join sources s on s.id = l.source_id
  where l.local_id = p_contact and l.object = 'contact' and l.deleted_at is null and s.kind = 'salesforce'
    and s.status <> 'disconnected' and is_member(l.workspace_id);
$$;

revoke execute on function public.crm_syncs(public.sources) from public, anon, authenticated;
revoke execute on function public.sources_due() from public, anon, authenticated;
revoke execute on function public.activity_candidates(uuid, int) from public, anon, authenticated;
grant execute on function public.activity_candidates(uuid, int) to service_role;
revoke execute on function public.source_sync_state(uuid) from public, anon;
grant execute on function public.source_sync_state(uuid) to authenticated, service_role;
revoke execute on function public.contact_crm_links(uuid) from public, anon;
grant execute on function public.contact_crm_links(uuid) to authenticated, service_role;
