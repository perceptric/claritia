-- 237: Salesforce safety (docs/salesforce-import-plan.md step 1). Salesforce is the boss, and nothing is written twice:
--   who goes out as a new Lead   push_new 'new' (people who came in after Sync was turned on, and anyone who fills a
--                                form, never an uploaded list) or 'list' (one list the owner picked); 'all' stays
--   opt-outs both ways           links remember the unsubscribe they told Salesforce about, and a person who signs up
--                                again from their own link is unticked there
--   one create at a time         crm_creates holds an email while its record is being made, so a slow answer or a
--                                second worker never makes a second Lead
--   opt-outs with To Salesforce  a source that only sends still reads opt-outs, bounces, deletes and conversions
-- Safe to run twice.

alter table public.source_links add column if not exists opt_out_at timestamptz;
alter table public.source_links add column if not exists opt_in_due boolean not null default false;
alter table public.source_links add column if not exists consent_try_at timestamptz;

create table if not exists public.crm_creates (
  source_id uuid not null references public.sources(id) on delete cascade,
  email text not null check (length(email) <= 254),
  at timestamptz not null default now(),
  primary key (source_id, email)
);
alter table public.crm_creates enable row level security;
revoke all on public.crm_creates from anon, authenticated;

-- Settings: 221's checks, plus who goes out as a new Lead.
create or replace function public.source_settings_ok(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
    and coalesce(p->'objects'->>'contacts', 'in') in ('both', 'in', 'off')
    and coalesce(p->'objects'->>'companies', 'in') in ('both', 'in', 'off')
    and coalesce(p->'objects'->>'opportunities', 'in') in ('in', 'off')
    and coalesce(p->'objects'->>'lists', 'in') in ('in', 'off')
    and coalesce(p->'objects'->>'suppressions', 'in') in ('in', 'off')
    and coalesce(p->>'push_new', 'lifecycle') in ('all', 'lifecycle', 'none', 'new', 'list')
    and (p->>'push_new' is distinct from 'list' or p->>'push_list' is not null)
    and coalesce(p->>'basis', 'none') in ('opt_in', 'soft_opt_in', 'legitimate_interest', 'none')
    and coalesce(jsonb_typeof(p->'activity'), 'boolean') = 'boolean'
    and coalesce(jsonb_typeof(p->'sync'), 'boolean') = 'boolean'
    and coalesce(p->>'direction', 'both') in ('both', 'in', 'out')
    and coalesce((p->>'every_min')::int, 60) between 2 and 1440
    and (p->>'list_id' is null or p->>'list_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    and (p->>'push_list' is null or p->>'push_list' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    and coalesce(jsonb_typeof(p->'fields'), 'object') = 'object'
    and not exists (select 1 from jsonb_each(coalesce(p->'fields', '{}')) f(k, v)
                    where jsonb_typeof(f.v) <> 'string' or not sync_rule_ok(f.k, f.v #>> '{}'))
    and (select count(*) from jsonb_object_keys(coalesce(p->'fields', '{}'))) <= 100
    and coalesce(jsonb_typeof(p->'daily_cap'), 'number') = 'number'
    and coalesce((p->>'daily_cap')::numeric, 80) between 10 and 90;
$$;

-- An owner's save. The last API reading and the day new people count from are the server's own. A choice that lets
-- more people out (everyone, or a list) reads everyone again, since the push cursor is past them.
create or replace function public.source_settings_save(p_id uuid, p_name text, p_settings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  s sources%rowtype;
  was text;
  is_now text := p_settings->>'push_new';
  since text;
begin
  select * into s from sources where id = p_id;
  if s.id is null or not is_owner(s.workspace_id) then
    raise exception 'Only owners can change sources';
  end if;
  if not source_settings_ok(p_settings) then
    raise exception 'Bad settings';
  end if;
  if is_now = 'list' and not exists (select 1 from lists l where l.id = (p_settings->>'push_list')::uuid and l.workspace_id = s.workspace_id) then
    raise exception 'List not found';
  end if;
  was := s.settings->>'push_new';
  -- New people count from when the owner turned Sync on, or chose New people again.
  since := s.settings->>'push_since';
  if is_now = 'new' and (since is null or was is distinct from 'new'
      or (coalesce((p_settings->>'sync')::boolean, false) and not coalesce((s.settings->>'sync')::boolean, false))) then
    since := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
  end if;
  update sources set name = coalesce(nullif(trim(left(p_name, 120)), ''), name),
         settings = (p_settings - 'api' - 'push_since') || jsonb_strip_nulls(jsonb_build_object('api', s.settings->'api', 'push_since', since)),
         push_cursor = case when is_now in ('all', 'list') and (was is distinct from is_now or s.settings->>'push_list' is distinct from p_settings->>'push_list')
                            then null else push_cursor end,
         next_run_at = least(next_run_at, now() + make_interval(mins => coalesce((p_settings->>'every_min')::int, 60)))
  where id = p_id;
end;
$$;

-- Whether a person with no record in the CRM may go out as a new one, by the source's push_new. New people are those a
-- form, a meeting or a teammate added. People from an uploaded list, another tool or the email API (an app's own users)
-- go out once they fill a form.
create or replace function public.push_new_ok(s public.sources, c public.contacts) returns boolean
language sql stable set search_path = public as $$
  select case s.settings->>'push_new'
    when 'all' then true
    when 'list' then exists (select 1 from list_members m where m.contact_id = c.id and m.list_id = (s.settings->>'push_list')::uuid)
    when 'new' then
      (c.created_at >= (s.settings->>'push_since')::timestamptz and c.source in ('form', 'meeting', 'manual'))
      or exists (select 1 from contact_events e where e.workspace_id = c.workspace_id and e.contact_id = c.id
                 and e.kind in ('form.submitted', 'meeting.booked') and e.at >= (s.settings->>'push_since')::timestamptz)
    when 'none' then false
    else c.lifecycle is not null and c.lifecycle <> 'subscriber'
  end;
$$;

-- Contacts to push: 221's, with whether a new one may go and whether the person opted out (unsubscribed or marked
-- spam; a bounce is not an opt-out).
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
      'new_ok', l.external_id is null and push_new_ok((select t from sources t where t.id = p_source), c),
      'opted_out', exists (select 1 from suppressions su where su.workspace_id = c.workspace_id and su.email_clean = c.email_clean and su.reason in ('unsubscribed', 'complained')),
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

-- How many people a choice would send as new Leads, for the confirm on the Salesforce sheet.
create or replace function public.push_new_count(p_id uuid, p_mode text, p_list uuid default null) returns int
language plpgsql stable security definer set search_path = public as $$
declare
  s sources%rowtype;
begin
  select * into s from sources where id = p_id;
  if s.id is null or not is_member(s.workspace_id) then
    raise exception 'Source not found';
  end if;
  s.settings := s.settings || jsonb_build_object('push_new', p_mode, 'push_list', p_list);
  return (select count(*) from contacts c where c.workspace_id = s.workspace_id and c.deleted_at is null
          and not exists (select 1 from source_links l where l.source_id = s.id and l.object = 'contact' and l.local_id = c.id and l.deleted_at is null)
          and push_new_ok(s, c));
end;
$$;

-- Links for these external ids, with whether the person signed up again and Salesforce hasn't heard yet.
create or replace function public.source_links_get(p_source uuid, p_object text, p_external text[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(l.external_id, jsonb_build_object('local_id', l.local_id, 'values', l.last_values, 'deleted', l.deleted_at is not null,
    'blocked', l.blocked_at is not null, 'opt_in_due', l.opt_in_due,
    'email_clean', (select c.email_clean from contacts c where c.id = l.local_id and p_object = 'contact' and c.deleted_at is null))), '{}')
  from source_links l where l.source_id = p_source and l.object = p_object and l.external_id = any(p_external);
$$;

-- Opt-outs and sign-ups Salesforce hasn't heard about, for linked people not marked Do not sync. One that was refused
-- is tried again a day later.
create or replace function public.consent_candidates(p_source uuid, p_limit int default 200) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x), '[]') from (
    select jsonb_build_object('external_id', l.external_id, 'local_id', l.local_id, 'out', su.at is not null) x
    from source_links l join contacts c on c.id = l.local_id and c.deleted_at is null
    left join suppressions su on su.workspace_id = c.workspace_id and su.email_clean = c.email_clean and su.reason in ('unsubscribed', 'complained')
    where l.source_id = p_source and l.object = 'contact' and l.deleted_at is null and l.blocked_at is null
      and (l.consent_try_at is null or l.consent_try_at < now() - interval '1 day')
      and case when su.at is not null then l.opt_out_at is null or l.opt_out_at < su.at else l.opt_in_due end
    order by l.external_id
    limit least(greatest(p_limit, 1), 200)
  ) y;
$$;

create or replace function public.consent_done(p_source uuid, p_ok text[], p_failed text[]) returns void
language sql security definer set search_path = public as $$
  update source_links set opt_out_at = now(), opt_in_due = false, consent_try_at = null
  where source_id = p_source and object = 'contact' and external_id = any(p_ok);
  update source_links set consent_try_at = now()
  where source_id = p_source and object = 'contact' and external_id = any(p_failed);
$$;

-- A person who unsubscribed and signs up again from their own link is unticked in Salesforce too.
create or replace function public.suppressions_opt_in() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update source_links l set opt_in_due = true, consent_try_at = null
  from contacts c, sources s
  where c.workspace_id = old.workspace_id and c.email_clean = old.email_clean and c.deleted_at is null
    and l.local_id = c.id and l.object = 'contact' and l.deleted_at is null and s.id = l.source_id and s.kind = 'salesforce';
  return null;
end;
$$;
drop trigger if exists suppressions_opt_in on public.suppressions;
create trigger suppressions_opt_in after delete on public.suppressions
  for each row when (old.reason = 'unsubscribed') execute function public.suppressions_opt_in();

-- One create at a time per email. Returns the emails this caller may create; one held by another call, or by a create
-- that never got an answer, frees itself after 10 minutes.
create or replace function public.crm_create_claim(p_source uuid, p_emails text[]) returns text[]
language sql security definer set search_path = public as $$
  with got as (
    insert into crm_creates (source_id, email) select p_source, e from (select distinct lower(x) e from unnest(p_emails) x) y order by e
    on conflict (source_id, email) do update set at = now() where crm_creates.at < now() - interval '10 minutes'
    returning email)
  select coalesce(array_agg(email), '{}') from got;
$$;

create or replace function public.crm_create_free(p_source uuid, p_emails text[]) returns void
language sql security definer set search_path = public as $$
  delete from crm_creates where source_id = p_source and email in (select lower(x) from unnest(p_emails) x);
$$;

-- Each minute (cron): 220's, with two changes. To Salesforce also reads (opt-outs, bounces, deletes and conversions
-- alone, src/lib/sources/sync.ts), and an opt-out queues a round without a change to the person.
create or replace function public.sources_due() returns int
language plpgsql security definer set search_path = public as $$
declare
  s record;
  n int := 0;
begin
  for s in
    select so.id, so.workspace_id from sources so
    where so.kind = 'salesforce' and so.status = 'active' and so.next_run_at <= now() and crm_syncs(so)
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

-- Sync used to send everyone, uploaded lists included, without asking. Those sources move to New people, counted from
-- now; people already linked keep syncing.
update public.sources
set settings = settings || jsonb_build_object('push_new', 'new', 'push_since', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
where kind = 'salesforce' and settings->>'push_new' = 'all' and settings->>'push_since' is null;

revoke execute on function public.push_new_ok(public.sources, public.contacts) from public, anon, authenticated;
revoke execute on function public.push_new_count(uuid, text, uuid) from public, anon;
grant execute on function public.push_new_count(uuid, text, uuid) to authenticated, service_role;
revoke execute on function public.consent_candidates(uuid, int) from public, anon, authenticated;
grant execute on function public.consent_candidates(uuid, int) to service_role;
revoke execute on function public.consent_done(uuid, text[], text[]) from public, anon, authenticated;
grant execute on function public.consent_done(uuid, text[], text[]) to service_role;
revoke execute on function public.suppressions_opt_in() from public, anon, authenticated;
revoke execute on function public.crm_create_claim(uuid, text[]) from public, anon, authenticated;
grant execute on function public.crm_create_claim(uuid, text[]) to service_role;
revoke execute on function public.crm_create_free(uuid, text[]) from public, anon, authenticated;
grant execute on function public.crm_create_free(uuid, text[]) to service_role;

notify pgrst, 'reload schema';
