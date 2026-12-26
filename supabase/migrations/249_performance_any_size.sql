-- Emails › Performance at any size (docs/performance.md): the report counts what was really sent, and the emails come a
-- page at a time.
--   sent        every kind of email, transactional ones included; tests left out (kind test, and email_messages.test).
--   tracked     sends whose opens Claritia can see: only marketing emails carry the open pixel (src/lib/email/render.ts).
--   clickable   sends whose links Claritia can see: an email an app sent finished (244) keeps its own links.
--   people      everyone with an email address, as Audiences counts them (audience_count, 149), on a list or not.
--   last_at     the last email ever sent, so an empty period can say when that was.
-- One email's row is a campaign, a transactional email, or a workflow with its emails inside, in every version it had.

/* What went out in a stretch of time, one row an email. Both functions below read it, so their totals agree. */
create or replace function public.performance_by_email(p_ws uuid, p_from timestamptz, p_to timestamptz default null)
returns table (email_id uuid, kind text, sent bigint, delivered bigint, failed bigint, tracked bigint, opened bigint, clickable bigint, clicked bigint, unsubscribed bigint, last_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.id, e.kind, a.sent, a.delivered, a.failed, case when e.marketing then a.sent else a.opened end, a.opened, a.clickable, a.clicked, a.unsubscribed, a.last_at
  from (
    select m.email_id, count(*) sent,
           count(*) filter (where m.delivered_at is not null or m.status in ('delivered', 'complained')) delivered,
           count(*) filter (where m.status in ('bounced', 'rejected', 'failed')) failed,
           count(*) filter (where m.first_open_at is not null and not coalesce(m.bot_open, false)) opened,
           count(*) filter (where m.first_click_at is not null or not coalesce((m.tx_extra->>'finished')::boolean, false)) clickable,
           count(*) filter (where m.first_click_at is not null) clicked,
           count(*) filter (where m.unsubscribed_at is not null) unsubscribed,
           max(m.sent_at) last_at
    from email_messages m
    where m.workspace_id = p_ws and m.sent_at >= p_from and (p_to is null or m.sent_at < p_to) and not m.test
    group by m.email_id) a
  join emails e on e.id = a.email_id and e.kind <> 'test';
$$;
revoke execute on function public.performance_by_email(uuid, timestamptz, timestamptz) from public, anon, authenticated;

create or replace function public.workspace_analytics(p_ws uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 7), 730);
  since timestamptz := date_trunc('day', now()) - make_interval(days => days - 1);
  before timestamptz := since - make_interval(days => days);
  members jsonb;
  cur jsonb;
  prev jsonb;
  top jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;

  -- People by day, each day adding to the one before it, over this period and the one before.
  with c as (
    select greatest(created_at, before)::date d, count(*) n
    from contacts where workspace_id = p_ws and deleted_at is null and email is not null group by 1),
  s as (
    select g::date d, sum(coalesce(c.n, 0)) over (order by g) n
    from generate_series(before::date, current_date, interval '1 day') g left join c on c.d = g::date)
  select jsonb_build_object(
    'people', audience_count(p_ws),
    'people_before', coalesce((select n from s where d = since::date - 1), 0),
    'series', (select jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d) from s where d >= since::date),
    'before', (select jsonb_agg(jsonb_build_object('d', d, 'n', n) order by d) from s where d < since::date))
  into members;

  with a as (select * from performance_by_email(p_ws, since)),
  t as (
    select e.id, e.name, e.subject, e.kind, e.group_id, e.topic_id, a.sent, a.opened, a.clicked,
           row_number() over (order by a.clicked::numeric / a.sent desc, a.sent desc, e.id) ord
    from a join emails e on e.id = a.email_id)
  select
    (select jsonb_build_object('sent', coalesce(sum(sent), 0), 'delivered', coalesce(sum(delivered), 0), 'tracked', coalesce(sum(tracked), 0), 'opened', coalesce(sum(opened), 0),
       'clickable', coalesce(sum(clickable), 0), 'clicked', coalesce(sum(clicked), 0), 'unsubscribed', coalesce(sum(unsubscribed), 0)) from a),
    (select jsonb_agg(to_jsonb(t) - 'ord' order by ord) from t where ord <= 5)
  into cur, top;

  select jsonb_build_object('sent', coalesce(sum(sent), 0), 'delivered', coalesce(sum(delivered), 0), 'tracked', coalesce(sum(tracked), 0), 'opened', coalesce(sum(opened), 0),
    'clickable', coalesce(sum(clickable), 0), 'clicked', coalesce(sum(clicked), 0), 'unsubscribed', coalesce(sum(unsubscribed), 0))
  into prev from performance_by_email(p_ws, before, since);

  return jsonb_build_object(
    'days', days,
    'since', since,
    'people', members->'people',
    'people_before', members->'people_before',
    'now', cur,
    'before', prev,
    'last_at', (select m.sent_at from email_messages m join emails e on e.id = m.email_id
                where m.workspace_id = p_ws and m.sent_at is not null and not m.test and e.kind <> 'test' order by m.sent_at desc limit 1),
    'domain', exists (select 1 from sending_domains where workspace_id = p_ws),
    'paused', (select jsonb_build_object('campaigns', s.paused, 'tx', s.tx_paused) from send_settings s where s.workspace_id = p_ws),
    -- The latest sends, listed one by one while there are only a few.
    'recent', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.sent_at desc, r.id)
      from (
        select m.id, m.to_email, m.status, m.skip_reason, m.error, m.send_after, m.sent_at, m.email_id, m.tx, e.kind,
               coalesce(nullif(e.name, ''), e.subject) name,
               m.first_open_at is not null and not coalesce(m.bot_open, false) opened, e.marketing or m.first_open_at is not null tracked,
               m.first_click_at is not null clicked, not coalesce((m.tx_extra->>'finished')::boolean, false) or m.first_click_at is not null clickable,
               (select we.workflow_id from workflow_emails we join workflows w on w.id = we.workflow_id where w.workspace_id = p_ws and we.email_id = m.email_id limit 1) workflow_id
        from email_messages m join emails e on e.id = m.email_id
        where m.workspace_id = p_ws and m.sent_at >= since and not m.test and e.kind <> 'test'
        order by m.sent_at desc, m.id
        limit 9) r), '[]'::jsonb),
    'growth', jsonb_build_object(
      'series', coalesce(members->'series', '[]'::jsonb),
      'before', coalesce(members->'before', '[]'::jsonb),
      'joined', (select count(*) from list_members where workspace_id = p_ws and added_at >= since),
      'left', (select count(*) from suppressions where workspace_id = p_ws and at >= since and reason in ('unsubscribed', 'complained', 'bounced'))
            + (select count(*) from subscription_events where workspace_id = p_ws and kind = 'left' and at >= since)),
    -- The best five by click rate. The page reads performance_emails; a tab still open on the version before reads this.
    'emails', coalesce(top, '[]'::jsonb),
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
      from (select source, count(*) n from contacts where workspace_id = p_ws and deleted_at is null and email is not null and created_at >= since group by source order by 2 desc limit 6) s), '[]'::jsonb),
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
      'sent', (select coalesce(sum(sent), 0) from performance_by_email(p_ws, now() - interval '7 days')))
  );
end;
$$;

/*
 * One page of the period's emails, with how many there are of each kind. p_kind: all, campaign, workflow, transactional
 * or attention (over 1 in 20 failed, from 50 sends). p_sort: last, sent, opened or clicked, the most first unless
 * p_turned; a rate puts emails with fewer than 50 sends after the others, so one lucky send never tops the list.
 */
create or replace function public.performance_emails(p_ws uuid, p_days int default 30, p_kind text default 'all', p_q text default '', p_sort text default 'last', p_turned boolean default false, p_offset int default 0, p_limit int default 10) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  days int := least(greatest(coalesce(p_days, 30), 7), 730);
  since timestamptz := date_trunc('day', now()) - make_interval(days => days - 1);
  term text := lower(btrim(coalesce(p_q, '')));
  few constant int := 50;
  out jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  with flow as (
    select distinct on (we.email_id) we.email_id, we.workflow_id, we.step_id, we.version, w.name
    from workflow_emails we join workflows w on w.id = we.workflow_id
    where w.workspace_id = p_ws order by we.email_id, we.version desc),
  one as (
    select a.*, f.workflow_id, f.step_id, coalesce(f.version, 0) version, f.name flow, coalesce(nullif(e.name, ''), e.subject) name, e.subject
    from performance_by_email(p_ws, since) a join emails e on e.id = a.email_id left join flow f on f.email_id = a.email_id),
  -- A step's emails across the workflow's versions are one email, under its newest subject.
  step as (
    select workflow_id, step_id, (array_agg(subject order by version desc))[1] name, sum(sent) sent, sum(delivered) delivered, sum(failed) failed, sum(tracked) tracked,
           sum(opened) opened, sum(clickable) clickable, sum(clicked) clicked, max(last_at) last_at
    from one where workflow_id is not null group by workflow_id, step_id),
  item as (
    select email_id id, case kind when 'broadcast' then 'campaign' when 'journey' then 'workflow' when 'transactional' then 'transactional' else 'other' end kind,
           name, subject, false flow, sent::numeric sent, delivered::numeric delivered, tracked::numeric tracked, opened::numeric opened, clickable::numeric clickable, clicked::numeric clicked, last_at,
           sent >= few and failed * 20 > sent attention, '[]'::jsonb steps
    from one where workflow_id is null
    union all
    select s.workflow_id, 'workflow', max(o.flow), string_agg(s.name, ' '), true, sum(s.sent), sum(s.delivered), sum(s.tracked), sum(s.opened), sum(s.clickable), sum(s.clicked), max(s.last_at),
           bool_or(s.sent >= few and s.failed * 20 > s.sent) or (sum(s.sent) >= few and sum(s.failed) * 20 > sum(s.sent)),
           jsonb_agg(jsonb_build_object('id', s.step_id, 'name', s.name, 'sent', s.sent, 'delivered', s.delivered, 'tracked', s.tracked, 'opened', s.opened, 'clickable', s.clickable,
             'clicked', s.clicked, 'last_at', s.last_at, 'attention', s.sent >= few and s.failed * 20 > s.sent) order by s.sent desc, s.step_id)
    from step s join (select distinct workflow_id, flow from one where workflow_id is not null) o using (workflow_id) group by s.workflow_id),
  fit as (
    select i.*, coalesce(p_sort, '') in ('opened', 'clicked') and sent < few small,
           case p_sort when 'sent' then sent when 'opened' then opened / nullif(tracked, 0) when 'clicked' then clicked / nullif(clickable, 0) else extract(epoch from last_at) end val
    from item i
    where (coalesce(p_kind, 'all') = 'all' or kind = p_kind or (p_kind = 'attention' and attention))
      and (term = '' or position(term in lower(name)) > 0 or position(term in lower(subject)) > 0)),
  ranked as (
    select f.*, row_number() over (order by small, case when p_turned then val end nulls last, case when not coalesce(p_turned, false) then val end desc nulls last, lower(name), id) ord from fit f)
  select jsonb_build_object(
    'total', (select count(*) from fit),
    'counts', (select jsonb_build_object('all', count(*), 'campaign', count(*) filter (where kind = 'campaign'), 'workflow', count(*) filter (where kind = 'workflow'),
                 'transactional', count(*) filter (where kind = 'transactional'), 'attention', count(*) filter (where attention)) from item),
    'rows', coalesce((select jsonb_agg(to_jsonb(r) - 'ord' - 'val' - 'small' - 'subject' order by ord) from ranked r
      where ord > greatest(coalesce(p_offset, 0), 0) and ord <= greatest(coalesce(p_offset, 0), 0) + least(greatest(coalesce(p_limit, 10), 1), 500)), '[]'::jsonb))
  into out;
  return out;
end;
$$;
revoke execute on function public.performance_emails(uuid, int, text, text, text, boolean, int, int) from public, anon;
grant execute on function public.performance_emails(uuid, int, text, text, text, boolean, int, int) to authenticated, service_role;

notify pgrst, 'reload schema';
