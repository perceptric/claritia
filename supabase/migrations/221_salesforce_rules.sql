-- 221: Salesforce sync v2 (docs/salesforce-hygiene-plan.md H1 and H2). Field rules (one mode per field), a sync log
-- people can read (old and new values and a plain reason), a daily cap with the last API reading, records marked
-- Do not sync in Salesforce, and converted Leads whose link moves to their Contact.

-- The log: what a field was and became, why a record was skipped or failed, and two new actions (a skip on purpose,
-- and a link moved to another record).
alter table public.sync_log add column if not exists before jsonb;
alter table public.sync_log add column if not exists after jsonb;
alter table public.sync_log add column if not exists reason text;
alter table public.sync_log drop constraint if exists sync_log_reason_check;
alter table public.sync_log add constraint sync_log_reason_check
  check (reason is null or reason in ('no_email', 'converted', 'validation', 'picklist', 'required', 'do_not_sync', 'duplicate', 'limit', 'auth', 'merged'));
alter table public.sync_log drop constraint if exists sync_log_action_check;
alter table public.sync_log add constraint sync_log_action_check
  check (action in ('create', 'update', 'delete', 'suppress', 'error', 'skip', 'move'));

-- A record ticked Do not sync in Salesforce: its link stays but is never pushed, and nothing it sends comes in.
alter table public.source_links add column if not exists blocked_at timestamptz;

-- The field modes a rule can take, and which modes each field allows. Email is always both ways.
create or replace function public.sync_rule_ok(p_field text, p_mode text) returns boolean
language sql immutable as $$
  select case
    when p_field = 'email' then p_mode = 'both'
    when p_field in ('owner_crm', 'lead_status') then p_mode in ('sf', 'sf_unless_empty')
    when p_field in ('utm_source', 'utm_medium', 'utm_campaign', 'first_form') then p_mode in ('claritia', 'off')
    else p_mode in ('both', 'sf_unless_empty', 'sf', 'claritia', 'off')
  end and p_field ~ '^[a-z][a-z0-9_.]{0,60}$';
$$;

-- Settings: 220's checks, plus the field rules and the daily cap (10% to 90% of the org's API calls).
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
    and (p->>'list_id' is null or p->>'list_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    and coalesce(jsonb_typeof(p->'fields'), 'object') = 'object'
    and not exists (select 1 from jsonb_each(coalesce(p->'fields', '{}')) f(k, v)
                    where jsonb_typeof(f.v) <> 'string' or not sync_rule_ok(f.k, f.v #>> '{}'))
    and (select count(*) from jsonb_object_keys(coalesce(p->'fields', '{}'))) <= 100
    and coalesce(jsonb_typeof(p->'daily_cap'), 'number') = 'number'
    and coalesce((p->>'daily_cap')::numeric, 80) between 10 and 90;
$$;

-- An owner's save keeps the last API reading, which only the sync writes.
create or replace function public.source_settings_save(p_id uuid, p_name text, p_settings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  s sources%rowtype;
begin
  select * into s from sources where id = p_id;
  if s.id is null or not is_owner(s.workspace_id) then
    raise exception 'Only owners can change sources';
  end if;
  if not source_settings_ok(p_settings) then
    raise exception 'Bad settings';
  end if;
  update sources set name = coalesce(nullif(trim(left(p_name, 120)), ''), name),
         settings = (p_settings - 'api') || jsonb_strip_nulls(jsonb_build_object('api', s.settings->'api')),
         next_run_at = least(next_run_at, now() + make_interval(mins => coalesce((p_settings->>'every_min')::int, 60)))
  where id = p_id;
end;
$$;

-- The org's API calls today, as the sync last read them (server).
create or replace function public.source_api_save(p_id uuid, p_used bigint, p_max bigint) returns void
language sql security definer set search_path = public as $$
  update sources set settings = settings || jsonb_build_object('api', jsonb_build_object('used', greatest(p_used, 0), 'max', greatest(p_max, 0), 'at', now()))
  where id = p_id;
$$;

-- The log with its old and new values and reason.
create or replace function public.sync_log_add(p_source uuid, p_rows jsonb) returns void
language sql security definer set search_path = public as $$
  insert into sync_log (workspace_id, source_id, direction, object, local_id, external_id, action, fields, error, before, after, reason)
  select s.workspace_id, s.id, r.direction, r.object, r.local_id, left(r.external_id, 200), r.action, coalesce(r.fields, '{}'), left(r.error, 1000),
         r.before, r.after, r.reason
  from sources s, jsonb_to_recordset(p_rows) r(direction text, object text, local_id uuid, external_id text, action text, fields text[], error text,
                                              before jsonb, after jsonb, reason text)
  where s.id = p_source;
$$;

-- Links for these external ids, with whether each is marked Do not sync.
create or replace function public.source_links_get(p_source uuid, p_object text, p_external text[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(l.external_id, jsonb_build_object('local_id', l.local_id, 'values', l.last_values, 'deleted', l.deleted_at is not null,
    'blocked', l.blocked_at is not null,
    'email_clean', (select c.email_clean from contacts c where c.id = l.local_id and p_object = 'contact' and c.deleted_at is null))), '{}')
  from source_links l where l.source_id = p_source and l.object = p_object and l.external_id = any(p_external);
$$;

-- Marks links Do not sync, or clears the mark (server).
create or replace function public.source_links_block(p_source uuid, p_external text[], p_on boolean) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  update source_links set blocked_at = case when p_on then coalesce(blocked_at, now()) end, updated_at = now()
  where source_id = p_source and object = 'contact' and external_id = any(p_external) and deleted_at is null
    and (blocked_at is null) = p_on;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- A converted Lead's link moves to its Contact, keeping the values both sides agreed on (server).
create or replace function public.source_link_move(p_source uuid, p_from text, p_to text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l source_links%rowtype;
begin
  select * into l from source_links where source_id = p_source and object = 'contact' and external_id = p_from and deleted_at is null;
  if l.local_id is null or p_to is null or p_to = p_from then
    return null;
  end if;
  update source_links set deleted_at = now(), updated_at = now() where source_id = p_source and object = 'contact' and external_id = p_from;
  -- The Contact may already be linked to someone (it came in first): that link stays.
  insert into source_links (workspace_id, source_id, object, external_id, local_id, last_values, blocked_at)
  values (l.workspace_id, p_source, 'contact', p_to, l.local_id, l.last_values, l.blocked_at)
  on conflict (source_id, object, external_id) do update set deleted_at = null, updated_at = now()
    where source_links.deleted_at is not null and not exists (
      select 1 from source_links o where o.source_id = p_source and o.object = 'contact' and o.local_id = l.local_id and o.deleted_at is null and o.external_id <> p_to);
  return l.local_id;
end;
$$;

-- Contacts to push: 043's, less those marked Do not sync.
create or replace function public.push_candidates(p_source uuid, p_after text, p_limit int default 200, p_ids uuid[] default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select * from sources where id = p_source)
  select coalesce(jsonb_agg(x order by x->>'updated_at', x->>'id'), '[]') from (
    select jsonb_build_object(
      'id', c.id, 'updated_at', to_char(c.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'email', c.email, 'email_clean', c.email_clean, 'first_name', c.first_name, 'last_name', c.last_name, 'title', c.title, 'phone', c.phone,
      'country', c.country, 'region', c.region, 'timezone', c.timezone, 'lifecycle', c.lifecycle, 'lead_status', c.lead_status, 'fields', c.fields,
      'score', c.score, 'score_band', c.score_band, 'owner_crm', c.owner_crm_id, 'sources', c.field_sources,
      'company_name', co.name, 'company_domain', co.domain,
      'external_id', l.external_id, 'last', l.last_values,
      'suppressed', exists (select 1 from suppressions su where su.workspace_id = c.workspace_id and su.email_clean = c.email_clean)) x
    from s join contacts c on c.workspace_id = s.workspace_id and c.deleted_at is null
    left join companies co on co.id = c.company_id
    left join source_links l on l.source_id = s.id and l.object = 'contact' and l.local_id = c.id and l.deleted_at is null
    where ((p_ids is null and (p_after is null or (c.updated_at, c.id::text) > (split_part(p_after, '|', 1)::timestamptz, split_part(p_after, '|', 2))))
       or c.id = any(p_ids))
      and l.blocked_at is null
    order by c.updated_at, c.id
    limit least(p_limit, 1000)
  ) y;
$$;

-- Activity for linked contacts (220), less those marked Do not sync.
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
      and l.blocked_at is null
    where not exists (select 1 from activity_out a where a.source_id = s.id and a.event_id = e.id)
    order by e.at, e.id
    limit least(greatest(p_limit, 1), 500)
  ) y;
$$;

-- The sync log for the Salesforce sheet, newest first, 50 at a time: who, what changed, why. Filters: failed, skipped.
create or replace function public.sync_log_list(p_source uuid, p_filter text default 'all', p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s sources%rowtype;
begin
  select * into s from sources where id = p_source;
  if s.id is null or not is_member(s.workspace_id) then
    raise exception 'Source not found';
  end if;
  return coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from (
    select jsonb_build_object('id', g.id, 'at', g.at, 'direction', g.direction, 'object', g.object, 'action', g.action,
      'local_id', g.local_id, 'external_id', g.external_id, 'fields', g.fields, 'error', g.error, 'reason', g.reason,
      'before', g.before, 'after', g.after, 'retried_at', g.retried_at,
      'email', c.email, 'name', nullif(trim(concat_ws(' ', c.first_name, c.last_name)), '')) x
    from sync_log g left join contacts c on c.id = g.local_id and g.object in ('contact', 'campaign_member')
    where g.source_id = p_source and (p_before is null or g.id < p_before)
      and case coalesce(p_filter, 'all') when 'failed' then g.action = 'error' when 'skipped' then g.action = 'skip' else true end
    order by g.id desc
    limit 50) y), '[]');
end;
$$;

-- Retry failed rows from the log: their people go out again in one job per source. Owners only, up to 500 rows.
create or replace function public.sync_log_retry(p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  if coalesce(array_length(p_ids, 1), 0) > 500 then
    raise exception 'Pick up to 500 rows';
  end if;
  if exists (select 1 from sync_log g where g.id = any(p_ids) and not is_owner(g.workspace_id)) then
    raise exception 'Only owners can retry';
  end if;
  for r in
    with picked as (
      update sync_log g set retried_at = now()
      where g.id = any(p_ids) and g.action = 'error' and g.object = 'contact' and g.local_id is not null and g.retried_at is null
      returning g.workspace_id, g.source_id, g.local_id)
    select workspace_id, source_id, array_agg(distinct local_id) as ids, count(*) as c from picked group by workspace_id, source_id
  loop
    perform enqueue_job(r.workspace_id, 'crm_sync_out', 'retry:' || gen_random_uuid()::text,
      jsonb_build_object('source_id', r.source_id, 'ids', to_jsonb(r.ids)), 0, 3);
    n := n + r.c;
  end loop;
  return n;
end;
$$;

-- The log keeps 30 days.
create or replace function public.prune_sync() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform prune_batch('public.sync_log', format('at < %L', now() - interval '30 days'));
  perform prune_batch('public.source_runs', format('started_at < %L', now() - interval '90 days'));
  perform prune_batch('public.hook_events', format('done_at is not null and done_at < %L', now() - interval '7 days'));
  perform prune_batch('public.hook_events', format('received_at < %L', now() - interval '30 days'));
  perform prune_batch('public.activity_out', format('claimed_at < %L', now() - interval '7 days'));
  perform prune_batch('public.source_event_keys', format('at < %L', now() - interval '13 months'));
end;
$$;

create index if not exists sync_log_source_id on public.sync_log (source_id, id desc);

revoke execute on function public.source_api_save(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.source_api_save(uuid, bigint, bigint) to service_role;
revoke execute on function public.source_links_block(uuid, text[], boolean) from public, anon, authenticated;
grant execute on function public.source_links_block(uuid, text[], boolean) to service_role;
revoke execute on function public.source_link_move(uuid, text, text) from public, anon, authenticated;
grant execute on function public.source_link_move(uuid, text, text) to service_role;
revoke execute on function public.activity_candidates(uuid, int) from public, anon, authenticated;
grant execute on function public.activity_candidates(uuid, int) to service_role;
revoke execute on function public.sync_log_list(uuid, text, bigint) from public, anon;
grant execute on function public.sync_log_list(uuid, text, bigint) to authenticated, service_role;
revoke execute on function public.sync_log_retry(bigint[]) from public, anon;
grant execute on function public.sync_log_retry(bigint[]) to authenticated, service_role;
revoke execute on function public.prune_sync() from public, anon, authenticated;
