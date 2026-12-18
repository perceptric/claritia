-- 222: Salesforce Campaign members (docs/salesforce-hygiene-plan.md H3). A form or a meeting type can be linked to a
-- Salesforce Campaign. Whoever fills the form, or books, comes to a meeting, misses it or cancels, becomes a member
-- of that Campaign with the matching status. Members are written in the activity round, after the person exists in
-- Salesforce; a person with no Salesforce record yet waits for the next round.

create table if not exists public.crm_campaigns (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source_id uuid not null references public.sources (id) on delete cascade,
  thing_kind text not null check (thing_kind in ('form', 'meeting_type')),
  thing_id uuid not null,
  campaign_id text not null check (campaign_id ~ '^[A-Za-z0-9]{15,18}$'),
  campaign_name text not null default '' check (length(campaign_name) <= 255),
  -- Our moment to the Campaign's member status: submitted, booked, held, no_show, canceled.
  statuses jsonb not null default '{}' check (jsonb_typeof(statuses) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (source_id, thing_kind, thing_id)
);
create index if not exists crm_campaigns_thing on public.crm_campaigns (workspace_id, thing_kind, thing_id);
alter table public.crm_campaigns enable row level security;
create policy "members read" on public.crm_campaigns for select using (is_member(workspace_id));
revoke all on public.crm_campaigns from anon;
revoke insert, update, delete on public.crm_campaigns from authenticated;

-- What each person is in each Campaign, as last written, so a status goes out once.
create table if not exists public.crm_campaign_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  source_id uuid not null references public.sources (id) on delete cascade,
  campaign_id text not null,
  contact_id uuid not null,
  status text not null check (length(status) <= 120),
  member_id text check (length(member_id) <= 40),
  event_id uuid,
  error text check (length(error) <= 1000),
  at timestamptz not null default now(),
  primary key (source_id, campaign_id, contact_id)
);
alter table public.crm_campaign_members enable row level security;
create policy "members read" on public.crm_campaign_members for select using (is_member(workspace_id));
revoke all on public.crm_campaign_members from anon;
revoke insert, update, delete on public.crm_campaign_members from authenticated;

-- The statuses a form and a meeting type use, by default.
create or replace function public.crm_campaign_statuses(p_kind text) returns jsonb
language sql immutable as $$
  select case p_kind
    when 'form' then '{"submitted": "Submitted"}'::jsonb
    else '{"booked": "Booked", "held": "Attended", "no_show": "No-show", "canceled": "Canceled"}'::jsonb
  end;
$$;

-- The workspace's Salesforce source that syncs, if any: the one a Campaign can come from.
create or replace function public.crm_campaign_source(p_ws uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select s.id from sources s where s.workspace_id = p_ws and crm_syncs(s) order by s.created_at limit 1;
$$;

-- A form's or meeting type's Campaign link, for its On Submission or Workflows tab: the source when Salesforce Sync
-- is on (no source: the row is hidden), and the linked Campaign.
create or replace function public.crm_campaign_get(p_kind text, p_thing uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid;
  sid uuid;
begin
  ws := case p_kind when 'form' then (select workspace_id from forms where id = p_thing)
                    when 'meeting_type' then (select workspace_id from meeting_types where id = p_thing) end;
  if ws is null or not is_member(ws) then
    raise exception 'Not found';
  end if;
  sid := crm_campaign_source(ws);
  if sid is null then
    return jsonb_build_object('source_id', null);
  end if;
  return jsonb_build_object('source_id', sid, 'statuses', crm_campaign_statuses(p_kind),
    'link', (select jsonb_build_object('campaign_id', c.campaign_id, 'campaign_name', c.campaign_name, 'statuses', c.statuses)
             from crm_campaigns c where c.source_id = sid and c.thing_kind = p_kind and c.thing_id = p_thing));
end;
$$;

-- Link (or unlink, with a null Campaign). The server checks the Campaign has every status first (server).
create or replace function public.crm_campaign_set(p_source uuid, p_kind text, p_thing uuid, p_campaign text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare
  s sources%rowtype;
  ws uuid;
begin
  select * into s from sources where id = p_source;
  ws := case p_kind when 'form' then (select workspace_id from forms where id = p_thing)
                    when 'meeting_type' then (select workspace_id from meeting_types where id = p_thing) end;
  if s.id is null or ws is null or ws <> s.workspace_id then
    raise exception 'Not found';
  end if;
  if p_campaign is null then
    delete from crm_campaigns where source_id = p_source and thing_kind = p_kind and thing_id = p_thing;
    return;
  end if;
  insert into crm_campaigns (workspace_id, source_id, thing_kind, thing_id, campaign_id, campaign_name, statuses)
  values (ws, p_source, p_kind, p_thing, p_campaign, left(coalesce(p_name, ''), 255), crm_campaign_statuses(p_kind))
  on conflict (source_id, thing_kind, thing_id) do update
    set campaign_id = excluded.campaign_id, campaign_name = excluded.campaign_name, statuses = excluded.statuses, updated_at = now();
end;
$$;

-- Members to write: form fills and meeting moments from the last 3 days, for people Salesforce has (not marked Do not
-- sync), whose Campaign status isn't that one already. The newest moment per person and Campaign wins.
create or replace function public.crm_member_candidates(p_source uuid, p_limit int default 200) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select * from sources where id = p_source),
  moments as (
    select e.id as event_id, e.at, e.contact_id, c.campaign_id, c.statuses->>(
             case e.kind when 'form.submitted' then 'submitted' when 'meeting.booked' then 'booked' when 'meeting.rescheduled' then 'booked'
                         when 'meeting.held' then 'held' when 'meeting.no_show' then 'no_show' when 'meeting.canceled' then 'canceled' end) as status
    from s join contact_events e on e.workspace_id = s.workspace_id and e.at > now() - interval '3 days'
      and e.kind in ('form.submitted', 'meeting.booked', 'meeting.rescheduled', 'meeting.held', 'meeting.no_show', 'meeting.canceled')
    join crm_campaigns c on c.source_id = s.id and (
      (c.thing_kind = 'form' and e.kind = 'form.submitted' and c.thing_id = nullif(e.data->>'form_id', '')::uuid)
      or (c.thing_kind = 'meeting_type' and e.kind like 'meeting.%' and c.thing_id = nullif(e.data->>'type_id', '')::uuid))
  ),
  latest as (
    select distinct on (m.contact_id, m.campaign_id) m.* from moments m where m.status is not null
    order by m.contact_id, m.campaign_id, m.at desc, m.event_id desc
  )
  select coalesce(jsonb_agg(jsonb_build_object('event_id', l.event_id, 'contact_id', l.contact_id, 'campaign_id', l.campaign_id,
                                               'status', l.status, 'external_id', k.external_id, 'member_id', cm.member_id)), '[]')
  from (select * from latest limit least(greatest(p_limit, 1), 500)) l
  join s on true
  join source_links k on k.source_id = s.id and k.object = 'contact' and k.local_id = l.contact_id and k.deleted_at is null and k.blocked_at is null
  left join crm_campaign_members cm on cm.source_id = s.id and cm.campaign_id = l.campaign_id and cm.contact_id = l.contact_id
  where cm.contact_id is null or (cm.status <> l.status and cm.event_id is distinct from l.event_id);
$$;

-- What the activity round wrote: [{contact_id, campaign_id, status, member_id, event_id, error}] (server).
create or replace function public.crm_members_done(p_source uuid, p_rows jsonb) returns void
language sql security definer set search_path = public as $$
  insert into crm_campaign_members (workspace_id, source_id, campaign_id, contact_id, status, member_id, event_id, error)
  select s.workspace_id, s.id, r.campaign_id, r.contact_id, r.status, r.member_id, r.event_id, left(r.error, 1000)
  from sources s, jsonb_to_recordset(p_rows) r(contact_id uuid, campaign_id text, status text, member_id text, event_id uuid, error text)
  where s.id = p_source
  on conflict (source_id, campaign_id, contact_id) do update
    set status = excluded.status, member_id = coalesce(excluded.member_id, crm_campaign_members.member_id),
        event_id = excluded.event_id, error = excluded.error, at = now();
$$;

-- A linked Campaign brings the activity round even when no new activity came for the Tasks.
create index if not exists crm_campaigns_source on public.crm_campaigns (source_id);

revoke execute on function public.crm_campaign_source(uuid) from public, anon, authenticated;
revoke execute on function public.crm_campaign_get(text, uuid) from public, anon;
grant execute on function public.crm_campaign_get(text, uuid) to authenticated, service_role;
revoke execute on function public.crm_campaign_set(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.crm_campaign_set(uuid, text, uuid, text, text) to service_role;
revoke execute on function public.crm_member_candidates(uuid, int) from public, anon, authenticated;
grant execute on function public.crm_member_candidates(uuid, int) to service_role;
revoke execute on function public.crm_members_done(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.crm_members_done(uuid, jsonb) to service_role;
