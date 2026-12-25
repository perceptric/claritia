-- 238: Follow-ups that stop on their own (docs/b2b-workflows.md).
--   A workflow whose body says "stopOn": ["booked"] ends for a contact who books a time. The booking comes from the
--   team's own calendar, shown on a form's thank-you or on the page an email's calendar link opens, or from the API.
--   Anyone on the team can also stop a contact's follow-ups: from Slack, the contact's panel or the API.
--   Both are kept as events of the contact, lead.booked and lead.stopped. They are not meeting.booked: that one is a
--   meeting made in Claritia, and it goes to customers' webhooks and to Salesforce.
--   followup_stop ends the waiting runs itself, so nothing is woken early. A run a worker holds at that moment is
--   caught by workflow_stopped, which the worker asks right before anything goes to the contact.
--   Transactional runs and a form's own workflow (the thank-you, the team's note) never stop this way.
-- Safe to run twice.

-- Why a run has to end now: 'booked', 'stopped', or null. A time can be booked on the thank-you before the run starts.
create or replace function public.workflow_stopped(p_run uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when r.tx or w.form_id is not null or r.contact_id is null then null
    when exists (select 1 from contact_events e where e.contact_id = r.contact_id and e.kind = 'lead.stopped' and e.at >= r.started_at) then 'stopped'
    when v.body->'stopOn' ? 'booked'
     and exists (select 1 from contact_events e where e.contact_id = r.contact_id and e.kind = 'lead.booked' and e.at >= r.started_at - interval '1 hour') then 'booked'
  end
  from workflow_runs r join workflows w on w.id = r.workflow_id
  join workflow_versions v on v.workflow_id = r.workflow_id and v.version = r.version
  where r.id = p_run;
$$;

-- Records why, ends the contact's waiting follow-ups and takes back their emails that haven't gone. How many ended.
create or replace function public.followup_stop(p_ws uuid, p_contact uuid, p_why text, p_via text, p_by uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  c contacts%rowtype;
  kind_ text := case p_why when 'booked' then 'lead.booked' when 'stopped' then 'lead.stopped' end;
  ids uuid[];
begin
  if kind_ is null then raise exception 'Unknown reason'; end if;
  select * into c from contacts where id = p_contact and workspace_id = p_ws and deleted_at is null;
  if c.id is null then raise exception 'not_found'; end if;
  -- The same signal twice (a second press, a page that reports again) is one event.
  if not exists (select 1 from contact_events e where e.contact_id = c.id and e.kind = kind_ and e.at > now() - interval '10 minutes'
                 and not exists (select 1 from workflow_runs r where r.contact_id = c.id and not r.tx and r.started_at > e.at and r.status in ('active', 'waiting'))) then
    if to_regclass('partitions.contact_events_' || to_char(now(), 'YYYY_MM')) is null then
      perform contact_events_roll();
    end if;
    insert into contact_events (workspace_id, contact_id, kind, data, source)
    values (p_ws, c.id, kind_, jsonb_strip_nulls(jsonb_build_object('via', left(p_via, 40), 'by', p_by)), 'followups');
  end if;
  with ended as (
    update workflow_runs r set status = 'exited', exit_reason = case p_why when 'booked' then 'meeting booked' else 'follow-ups stopped' end,
      ended_at = now(), wait = null, claimed_at = null
    from workflows w, workflow_versions v
    where r.contact_id = c.id and r.workspace_id = p_ws and not r.tx and r.status in ('active', 'waiting') and r.at_step is not null
      and (r.claimed_at is null or r.claimed_at < now() - interval '2 minutes')
      and w.id = r.workflow_id and w.form_id is null and v.workflow_id = r.workflow_id and v.version = r.version
      and (p_why = 'stopped' or v.body->'stopOn' ? 'booked')
    returning r.id)
  select coalesce(array_agg(id), '{}') into ids from ended;
  update workflow_steps_done set status = 'skipped', result = jsonb_build_object('why', case p_why when 'booked' then 'meeting booked' else 'follow-ups stopped' end), at = now()
  where run_id = any(ids) and status = 'running';
  delete from workflow_run_data where run_id = any(ids);
  -- An email already queued by one of them, held back by a send limit or a quiet hour.
  update email_messages m set status = 'skipped', skip_reason = 'canceled'
  where m.contact_id = c.id and m.status = 'queued' and m.dedupe like 'wf:%' and split_part(m.dedupe, ':', 2) = any(select x::text from unnest(ids) x);
  return cardinality(ids);
end;
$$;

-- From a form's thank-you: the answer they just sent says who they are. Null while the answer has no contact yet.
create or replace function public.followup_booked_answer(p_form uuid, p_submission uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  s submissions%rowtype;
begin
  -- A day: long enough to choose a time, too short for an old answer to speak for someone.
  select * into s from submissions where id = p_submission and form_id = p_form and created_at > now() - interval '1 day';
  if s.id is null or s.contact_id is null or s.spam or s.test then return null; end if;
  return followup_stop(s.workspace_id, s.contact_id, 'booked', 'form');
exception when raise_exception then return null;
end;
$$;

-- What the calendar page of an email's link shows: only for an email of a workflow that ends on a booking.
create or replace function public.followup_meeting(p_message uuid, p_link int) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('url', (coalesce(ev.links, e.links))[p_link + 1], 'workspace_id', m.workspace_id, 'contact_id', m.contact_id, 'email', m.to_email,
    'first_name', c.first_name, 'last_name', c.last_name,
    'team', coalesce(nullif(btrim(k.book->>'name'), ''), case when ws.named is distinct from false then nullif(btrim(ws.name), '') end),
    'logo', k.logo_url)
  from email_messages m
  join emails e on e.id = m.email_id
  left join email_variants ev on ev.email_id = e.id and ev.key = coalesce(m.variant, e.ab->>'winner')
  join contacts c on c.id = m.contact_id and c.deleted_at is null
  join workspaces ws on ws.id = m.workspace_id
  left join brand_kits k on k.id = ws.brand_kit_id
  join workflow_runs r on m.dedupe like 'wf:%' and r.id::text = split_part(m.dedupe, ':', 2)
  join workflow_versions v on v.workflow_id = r.workflow_id and v.version = r.version
  where m.id = p_message and not m.test and v.body->'stopOn' ? 'booked';
$$;

-- From Slack's button: anyone on the team, for the lead of one run.
create or replace function public.followup_stop_run(p_ws uuid, p_run uuid, p_user uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
begin
  if not exists (select 1 from workspace_members where workspace_id = p_ws and user_id = p_user) then raise exception 'not_member'; end if;
  select contact_id into cid from workflow_runs where id = p_run and workspace_id = p_ws;
  if cid is null then raise exception 'not_found'; end if;
  return followup_stop(p_ws, cid, 'stopped', 'slack', p_user);
end;
$$;

-- From the API: by email. Null when nobody in Audiences has it.
create or replace function public.followup_stop_email(p_ws uuid, p_email text, p_why text) returns int
language plpgsql security definer set search_path = public as $$
declare
  cid uuid;
begin
  select id into cid from contacts where workspace_id = p_ws and email_clean = lower(btrim(p_email)) and deleted_at is null limit 1;
  if cid is null then return null; end if;
  return followup_stop(p_ws, cid, p_why, 'api');
end;
$$;

-- The contact's panel: the workflows still following up with them, and what ended the last ones.
create or replace function public.contact_followups(p_contact uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c contacts%rowtype;
begin
  select * into c from contacts where id = p_contact and deleted_at is null;
  if c.id is null or not is_member(c.workspace_id) then raise exception 'Person not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'workflow_id', w.id, 'name', w.name) order by r.started_at desc)
    from workflow_runs r join workflows w on w.id = r.workflow_id
    where r.contact_id = c.id and not r.tx and w.form_id is null and r.status in ('active', 'waiting')), '[]');
end;
$$;

create or replace function public.contact_followups_stop(p_contact uuid, p_why text default 'stopped') returns int
language plpgsql security definer set search_path = public as $$
declare
  c contacts%rowtype;
begin
  select * into c from contacts where id = p_contact and deleted_at is null;
  if c.id is null or not is_member(c.workspace_id) then raise exception 'Person not found'; end if;
  return followup_stop(c.workspace_id, c.id, p_why, 'contact', auth.uid());
end;
$$;

-- A person's activity (212) also shows a booked time and who stopped the follow-ups.
create or replace function public.audience_person(p_ws uuid, p_contact uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c contacts;
  e record;
  acts jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into c from contacts x where x.id = p_contact and x.workspace_id = p_ws and x.deleted_at is null;
  if c.id is null then raise exception 'Person not found'; end if;
  select count(*) filter (where m.sent_at is not null)::int received,
         count(*) filter (where message_engaged(m))::int opened,
         count(*) filter (where m.first_click_at is not null)::int clicked,
         count(*) filter (where m.sent_at >= now() - interval '180 days')::int recent,
         count(*) filter (where m.sent_at >= now() - interval '180 days' and message_engaged(m))::int recent_opened
    into e from email_messages m where m.contact_id = c.id and not m.test;
  select coalesce(jsonb_agg(a order by a->>'at' desc), '[]') into acts from (
    select a from (
      select jsonb_build_object('kind', 'added', 'text', coalesce(c.source, ''), 'at', c.created_at) a
      union all
      select jsonb_build_object('kind', 'joined', 'text', l.name, 'at', lm.added_at)
        from list_members lm join lists l on l.id = lm.list_id where lm.contact_id = c.id
      union all
      select jsonb_build_object('kind', 'opened', 'text', coalesce(nullif(em.name, ''), em.subject), 'at', coalesce(m.first_open_at, m.first_click_at))
        from email_messages m join emails em on em.id = m.email_id where m.contact_id = c.id and not m.test and message_engaged(m)
      union all
      select jsonb_build_object('kind', 'clicked', 'text', coalesce(nullif(em.name, ''), em.subject), 'at', m.first_click_at)
        from email_messages m join emails em on em.id = m.email_id where m.contact_id = c.id and not m.test and m.first_click_at is not null
      union all
      select jsonb_build_object('kind', 'form', 'text', coalesce(fo.name, 'a form'), 'at', f.created_at)
        from form_submissions f left join forms fo on fo.id = f.form_id where f.contact_id = c.id
      union all
      select jsonb_build_object('kind', 'meeting', 'text', coalesce(t.name, 'a meeting'), 'at', mt.created_at)
        from meetings mt left join meeting_types t on t.id = mt.type_id where mt.contact_id = c.id and mt.status in ('booked', 'held', 'no_show')
      union all
      select jsonb_build_object('kind', case ev.kind when 'lead.booked' then 'meeting' else 'stopped' end, 'text', case ev.kind when 'lead.booked' then 'a meeting' else '' end, 'at', ev.at)
        from contact_events ev where ev.contact_id = c.id and ev.kind in ('lead.booked', 'lead.stopped')
      union all
      select jsonb_build_object('kind', 'unsubscribed', 'text', '', 'at', s.at)
        from suppressions s where s.workspace_id = p_ws and s.email_clean = c.email_clean and s.reason in ('manual', 'unsubscribed')
    ) x where a->>'at' is not null
    order by a->>'at' desc limit 50
  ) y;
  return jsonb_build_object(
    'id', c.id, 'email', c.email, 'first_name', c.first_name, 'last_name', c.last_name,
    'status', contact_email_status(p_ws, c.id, c.email_clean),
    'stars', contact_stars(e.recent, e.recent_opened),
    'received', e.received, 'opened', e.opened, 'clicked', e.clicked,
    'forms', (select count(*) from form_submissions f where f.contact_id = c.id),
    'meetings', (select count(*) from meetings mt where mt.contact_id = c.id and mt.status in ('booked', 'held', 'no_show')),
    'lists', coalesce((select jsonb_agg(l.name order by l.name) from list_members lm join lists l on l.id = lm.list_id where lm.contact_id = c.id), '[]'),
    'tags', coalesce((select jsonb_agg(t.name order by lower(t.name)) from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = c.id), '[]'),
    'activity', acts);
end;
$$;

-- The person a Slack step writes to, with the form answer that started the run: without Slack, the lead alert of a
-- workflow that ends on a booking goes to them by email, with those answers.
create or replace function public.workflow_slack(p_run uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('sealed', (select s.sealed from slack_installs s where s.workspace_id = r.workspace_id),
    'email', (select u.email from auth.users u join workspace_members m on m.user_id = u.id and m.workspace_id = r.workspace_id where u.id = p_user),
    'submission', coalesce(r.submission_id::text, (select e.data->>'submission_id' from contact_events e where r.key like 'ev:%' and e.id::text = substr(r.key, 4) and e.contact_id = r.contact_id and e.kind = 'form.submitted')))
  from workflow_runs r where r.id = p_run;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['workflow_stopped(uuid)', 'followup_stop(uuid, uuid, text, text, uuid)', 'followup_booked_answer(uuid, uuid)', 'followup_meeting(uuid, int)',
                           'followup_stop_run(uuid, uuid, uuid)', 'followup_stop_email(uuid, text, text)', 'workflow_slack(uuid, uuid)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  foreach f in array array['contact_followups(uuid)', 'contact_followups_stop(uuid, text)', 'audience_person(uuid, uuid)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;

notify pgrst, 'reload schema';
