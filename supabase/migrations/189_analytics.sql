-- Analytics and Home (docs/audienceful-gaps-plan.md G8 and G9): one function answers "is my email working?" for a
-- period, from tables Claritia already keeps. Home reads the same function for the last 7 days.
--   people: everyone on a list now (not deleted, not suppressed); people_before: those of them who were on a list
--     before the period started.
--   sent, opened, clicked: email messages sent in the period (test sends left out). Opens leave out bot_open (183),
--     so Apple Mail's privacy fetch and link scanners don't count. The same three for the period before, for the change.
--   growth: people on a list by day; joined (list joins) and left (unsubscribes, complaints and bounces, plus
--     newsletter leaves) in the period.
--   emails: best emails by click rate (at least one sent); workflows: most people finished; sources: where people
--     added in the period came from; forms: fills and bookings.
--   week: meetings booked, form fills, people added and emails sent, for Home's tiles.

create or replace function public.workspace_analytics(p_ws uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 7), 730);
  since timestamptz := date_trunc('day', now()) - make_interval(days => days - 1);
  before timestamptz := since - make_interval(days => days);
  members jsonb;
  cur jsonb;
  prev jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;

  with m as (
    select lm.contact_id, min(lm.added_at) added
    from list_members lm join contacts c on c.id = lm.contact_id
    where lm.workspace_id = p_ws and c.deleted_at is null
      and not exists (select 1 from suppressions s where s.workspace_id = p_ws and s.email_clean = c.email_clean)
    group by lm.contact_id)
  select jsonb_build_object(
    'people', (select count(*) from m),
    'people_before', (select count(*) from m where added < since),
    'series', (select jsonb_agg(jsonb_build_object('d', d, 'n', (select count(*) from m where added < d + 1)) order by d)
               from (select g::date d from generate_series(since::date, current_date, interval '1 day') g) x))
  into members;

  select jsonb_build_object(
    'sent', count(*), 'opened', count(*) filter (where m.first_open_at is not null and not coalesce(m.bot_open, false)),
    'clicked', count(*) filter (where m.first_click_at is not null))
  into cur
  from email_messages m join emails e on e.id = m.email_id
  where m.workspace_id = p_ws and e.kind <> 'test' and m.sent_at >= since;

  select jsonb_build_object(
    'sent', count(*), 'opened', count(*) filter (where m.first_open_at is not null and not coalesce(m.bot_open, false)),
    'clicked', count(*) filter (where m.first_click_at is not null))
  into prev
  from email_messages m join emails e on e.id = m.email_id
  where m.workspace_id = p_ws and e.kind <> 'test' and m.sent_at >= before and m.sent_at < since;

  return jsonb_build_object(
    'days', days,
    'since', since,
    'people', members->'people',
    'people_before', members->'people_before',
    'now', cur,
    'before', prev,
    'growth', jsonb_build_object(
      'series', coalesce(members->'series', '[]'::jsonb),
      'joined', (select count(*) from list_members where workspace_id = p_ws and added_at >= since),
      'left', (select count(*) from suppressions where workspace_id = p_ws and at >= since and reason in ('unsubscribed', 'complained', 'bounced'))
            + (select count(*) from subscription_events where workspace_id = p_ws and kind = 'left' and at >= since)),
    'emails', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'subject', t.subject, 'kind', t.kind, 'group_id', t.group_id, 'topic_id', t.topic_id,
               'sent', t.sent, 'opened', t.opened, 'clicked', t.clicked) order by t.ord)
      from (
        select a.*, row_number() over (order by a.clicked::numeric / a.sent desc, a.sent desc, a.id) ord
        from (
          select e.id, e.name, e.subject, e.kind, e.group_id, e.topic_id, count(*) sent,
                 count(*) filter (where m.first_open_at is not null and not coalesce(m.bot_open, false)) opened,
                 count(*) filter (where m.first_click_at is not null) clicked
          from email_messages m join emails e on e.id = m.email_id
          where m.workspace_id = p_ws and e.kind in ('broadcast', 'journey') and m.sent_at >= since
          group by e.id) a
        order by ord
        limit 5) t), '[]'::jsonb),
    'workflows', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'finished', t.finished, 'started', t.started) order by t.finished desc, t.started desc)
      from (
        select r.workflow_id, count(*) filter (where r.status = 'done' and r.ended_at >= since) finished, count(*) filter (where r.started_at >= since) started
        from workflow_runs r where r.workspace_id = p_ws and (r.started_at >= since or r.ended_at >= since)
        group by r.workflow_id
        order by 2 desc, 3 desc
        limit 5) t join workflows w on w.id = t.workflow_id), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('source', source, 'n', n) order by n desc, source)
      from (select source, count(*) n from contacts where workspace_id = p_ws and deleted_at is null and created_at >= since group by source order by 2 desc limit 6) s), '[]'::jsonb),
    'forms', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'fills', t.fills, 'bookings', t.bookings) order by t.fills desc, t.bookings desc)
      from (
        select s.form_id, count(*) fills,
               (select count(*) from meetings mt join submissions s2 on s2.id = mt.submission_id
                where s2.form_id = s.form_id and mt.status in ('booked', 'held', 'no_show') and mt.created_at >= since) bookings
        from submissions s
        where s.workspace_id = p_ws and s.created_at >= since and not coalesce(s.spam, false) and not coalesce(s.test, false)
        group by s.form_id
        order by 2 desc
        limit 8) t join forms f on f.id = t.form_id), '[]'::jsonb),
    'week', jsonb_build_object(
      'meetings', (select count(*) from meetings where workspace_id = p_ws and status in ('booked', 'held', 'no_show') and created_at >= now() - interval '7 days'),
      'fills', (select count(*) from submissions where workspace_id = p_ws and not coalesce(spam, false) and not coalesce(test, false) and created_at >= now() - interval '7 days'),
      'people', (select count(*) from contacts where workspace_id = p_ws and deleted_at is null and created_at >= now() - interval '7 days'),
      'sent', (select count(*) from email_messages m join emails e on e.id = m.email_id where m.workspace_id = p_ws and e.kind <> 'test' and m.sent_at >= now() - interval '7 days'))
  );
end;
$$;
revoke execute on function public.workspace_analytics(uuid, int) from public, anon;
grant execute on function public.workspace_analytics(uuid, int) to authenticated, service_role;
