-- 270: Emails and Audiences load faster, and form fills count again.
--   Filled a form   the ready-made audience, a segment's form condition and a person's forms read form_submissions, which
--                   nothing has written since 045. They read submissions now, where every older fill was copied then.
--                   Spam and tests never count.
--   email_campaigns, audience_ready_counts, audience_stats   read each table once for the workspace, where they looked
--                   every email or person up one at a time. Same numbers.
--   audience_people picks the page first, and reads the details of those people only.
--   workflow_rows   the Workflows list: each draft's trigger and the shape of its steps, without the emails' content.
-- Safe to run twice.

-- ── Form fills ───────────────────────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.audience_rule_cond(p_c jsonb, p_ref text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare
  k text := p_c->>'kind';
  op text := coalesce(p_c->>'op', 'is');
  uuid_re text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v text := format('(%s->>''value'')', p_ref);
  topic text := format('(%s->>''topic'')::uuid', p_ref);
  fv text := format('(c.fields->>(%s->>''key''))', p_ref);
  since text := format('now() - make_interval(days => (%s->>''days'')::int)', p_ref);
  opened text := '(m.first_open_at is not null and not coalesce(m.bot_open, false))';
  clicked text := '(m.first_click_at is not null)';
  sub text;
  neg boolean := false;
begin
  if jsonb_typeof(p_c) <> 'object' then raise exception 'Check the conditions'; end if;
  if p_c ? 'value' and (jsonb_typeof(p_c->'value') not in ('string', 'number') or length(p_c->>'value') > 200) then
    raise exception 'Check the conditions';
  end if;
  if k in ('status', 'stars', 'joined', 'came_from', 'paid') and coalesce(p_c->>'topic', '') !~ uuid_re then raise exception 'Pick a newsletter'; end if;
  if k in ('recent', 'form', 'meeting', 'event') and p_c ? 'days'
     and (coalesce(p_c->>'days', '') !~ '^\d{1,3}$' or (p_c->>'days')::int not between 1 and 365) then
    raise exception 'Pick 1 to 365 days';
  end if;
  case k
  when 'tag' then
    if coalesce(p_c->>'tag', '') !~ uuid_re then raise exception 'Pick a tag'; end if;
    if op not in ('is', 'is_not') then raise exception 'Check the conditions'; end if;
    sub := format('c.id in (select ct.contact_id from contact_tags ct where ct.tag_id = (%s->>''tag'')::uuid)', p_ref);
    neg := op = 'is_not';
  when 'field' then
    if coalesce(p_c->>'key', '') !~ '^[a-z][a-z0-9_]{0,39}$' then raise exception 'Pick a field'; end if;
    if op in ('before', 'after') and coalesce(p_c->>'value', '') !~ '^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$' then raise exception 'Enter a date like 2026-03-31'; end if;
    if op in ('more', 'less') and try_numeric(p_c->>'value') is null then raise exception 'Enter a number'; end if;
    if op in ('is', 'is_not', 'contains') and coalesce(p_c->>'value', '') = '' then raise exception 'Enter a value'; end if;
    sub := case op
      when 'is' then format('lower(%s) = lower(%s)', fv, v)
      when 'is_not' then format('lower(coalesce(%s, '''')) <> lower(%s)', fv, v)
      when 'contains' then format('strpos(lower(coalesce(%s, '''')), lower(%s)) > 0', fv, v)
      when 'empty' then format('coalesce(%s, '''') = ''''', fv)
      when 'not_empty' then format('coalesce(%s, '''') <> ''''', fv)
      when 'before' then format('%s < %s', fv, v)
      when 'after' then format('%s > %s', fv, v)
      when 'more' then format('try_numeric(%s) > try_numeric(%s)', fv, v)
      when 'less' then format('try_numeric(%s) < try_numeric(%s)', fv, v)
    end;
    if sub is null then raise exception 'Check the conditions'; end if;
  when 'status' then
    if coalesce(p_c->>'value', '') not in ('subscribed', 'cold', 'pending', 'unsubscribed', 'bounced', 'complained', 'blocked') then raise exception 'Pick a status'; end if;
    if op not in ('is', 'is_not') then raise exception 'Check the conditions'; end if;
    sub := case when p_c->>'value' = 'pending'
      then format('c.id in (select n.contact_id from newsletter_unconfirmed_rows(%s) n)', topic)
      else format('c.id in (select s.contact_id from subscriptions s where s.topic_id = %s and reader_status(s.status, s.cold_at) = %s)', topic, v) end;
    neg := op = 'is_not';
  when 'stars' then
    if coalesce(p_c->>'value', '') !~ '^[1-5]$' or op not in ('at_least', 'at_most') then raise exception 'Pick 1 to 5 stars'; end if;
    sub := format('c.id in (select r.contact_id from reader_star_rows r where r.topic_id = %s and r.stars %s (%s)::int)', topic,
                  case op when 'at_least' then '>=' else '<=' end, v);
  when 'joined' then
    if coalesce(p_c->>'value', '') !~ '^\d{4}-\d{2}-\d{2}$' or op not in ('before', 'after') then raise exception 'Enter a date like 2026-03-31'; end if;
    sub := format('c.id in (select s.contact_id from subscriptions s where s.topic_id = %s and s.status = ''subscribed'' and %s)', topic,
                  case op when 'before' then format('s.at < (%s)::date', v) else format('s.at >= (%s)::date + 1', v) end);
  when 'came_from' then
    if coalesce(p_c->>'value', '') !~ '^[a-z_]{1,40}$' then raise exception 'Pick where they came from'; end if;
    sub := format('c.id in (select e.contact_id from subscription_events e where e.topic_id = %s and e.kind = ''joined'' and e.source = %s)', topic, v);
  when 'post' then
    if coalesce(p_c->>'email', '') !~ uuid_re then raise exception 'Pick a campaign'; end if;
    if op not in ('opened', 'clicked', 'not_opened', 'not_clicked') then raise exception 'Check the conditions'; end if;
    sub := format('c.id in (select m.contact_id from email_messages m where m.email_id = (%s->>''email'')::uuid and m.contact_id is not null and %s)', p_ref,
                  case when op in ('opened', 'not_opened') then opened else clicked end);
    neg := op like 'not_%';
  when 'recent' then
    if coalesce(p_c->>'days', '') = '' then raise exception 'Pick 1 to 365 days'; end if;
    if op not in ('opened', 'clicked', 'not_opened', 'not_clicked') then raise exception 'Check the conditions'; end if;
    if p_c ? 'topic' and coalesce(p_c->>'topic', '') !~ uuid_re then raise exception 'Pick a newsletter'; end if;
    -- Every campaign (211); a newsletter's posts when one is named.
    sub := format('c.id in (select m.contact_id from email_messages m join emails e on e.id = m.email_id where e.kind = ''broadcast'' %s and m.contact_id is not null and %s >= %s)',
                  case when p_c ? 'topic' then format('and e.topic_id = %s', topic) else '' end,
                  case when op in ('opened', 'not_opened') then 'case when not coalesce(m.bot_open, false) then m.first_open_at end' else 'm.first_click_at' end,
                  since);
    neg := op like 'not_%';
  when 'paid' then
    if op not in ('is', 'is_not') then raise exception 'Check the conditions'; end if;
    sub := format('c.id in (select ps.contact_id from paid_subscriptions ps where ps.topic_id = %s and paid_now(ps))', topic);
    neg := op = 'is_not';
  when 'country' then
    if coalesce(p_c->>'value', '') !~ '^[A-Za-z]{2}$' or op not in ('is', 'is_not') then raise exception 'Pick a country'; end if;
    sub := format('upper(coalesce(c.country, '''')) = upper(%s)', v);
    neg := op = 'is_not';
  when 'list' then
    if coalesce(p_c->>'list', '') !~ uuid_re or op not in ('is', 'is_not') then raise exception 'Pick a list'; end if;
    sub := format('c.id in (select lm.contact_id from list_members lm where lm.list_id = (%s->>''list'')::uuid)', p_ref);
    neg := op = 'is_not';
  when 'segment' then
    -- The segment's people, read once (the subquery doesn't depend on the row). A segment of another workspace only
    -- names that workspace's people, which never match here.
    if coalesce(p_c->>'segment', '') !~ uuid_re or op not in ('is', 'is_not') then raise exception 'Pick a segment'; end if;
    sub := format('c.id in (select x from segments sg, lateral segment_contacts(sg.workspace_id, sg.id) x where sg.id = (%s->>''segment'')::uuid and sg.rule is not null)', p_ref);
    neg := op = 'is_not';
  when 'form' then
    if op not in ('did', 'did_not') then raise exception 'Check the conditions'; end if;
    if p_c ? 'form' and coalesce(p_c->>'form', '') !~ uuid_re then raise exception 'Pick a form'; end if;
    sub := format('c.id in (select f.contact_id from submissions f where f.contact_id is not null and not f.spam and not f.test %s %s)',
                  case when p_c ? 'form' then format('and f.form_id = (%s->>''form'')::uuid', p_ref) else '' end,
                  case when p_c ? 'days' then format('and f.created_at >= %s', since) else '' end);
    neg := op = 'did_not';
  when 'meeting' then
    if op not in ('did', 'did_not') then raise exception 'Check the conditions'; end if;
    sub := format('c.id in (select mt.contact_id from meetings mt where mt.contact_id is not null and mt.status in (''booked'', ''no_show'') %s)',
                  case when p_c ? 'days' then format('and mt.created_at >= %s', since) else '' end);
    neg := op = 'did_not';
  when 'workflow' then
    if coalesce(p_c->>'workflow', '') !~ uuid_re or op not in ('is', 'is_not') then raise exception 'Pick a workflow'; end if;
    sub := format('c.id in (select r.contact_id from workflow_runs r where r.workflow_id = (%s->>''workflow'')::uuid and r.contact_id is not null)', p_ref);
    neg := op = 'is_not';
  when 'event' then
    if coalesce(p_c->>'value', '') = '' or op not in ('did', 'did_not') then raise exception 'Pick an event'; end if;
    sub := format('c.id in (select ev.contact_id from contact_events ev where ev.kind = ''api.event'' and ev.data->>''name'' = %s %s)', v,
                  case when p_c ? 'days' then format('and ev.at >= %s', since) else '' end);
    neg := op = 'did_not';
  when 'added' then
    if coalesce(p_c->>'value', '') !~ '^\d{4}-\d{2}-\d{2}$' or op not in ('before', 'after') then raise exception 'Enter a date like 2026-03-31'; end if;
    sub := case op when 'before' then format('c.created_at < (%s)::date', v) else format('c.created_at >= (%s)::date + 1', v) end;
  else
    raise exception 'Check the conditions';
  end case;
  return case when neg then format('not coalesce((%s), false)', sub) else format('coalesce((%s), false)', sub) end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.audience_person(p_ws uuid, p_contact uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        from submissions f left join forms fo on fo.id = f.form_id where f.contact_id = c.id and not f.spam and not f.test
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
    'forms', (select count(*) from submissions f where f.contact_id = c.id and not f.spam and not f.test),
    'meetings', (select count(*) from meetings mt where mt.contact_id = c.id and mt.status in ('booked', 'held', 'no_show')),
    'lists', coalesce((select jsonb_agg(l.name order by l.name) from list_members lm join lists l on l.id = lm.list_id where lm.contact_id = c.id), '[]'),
    'tags', coalesce((select jsonb_agg(t.name order by lower(t.name)) from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = c.id), '[]'),
    'activity', acts);
end;
$function$;

-- ── Ready-made audiences, one read of each table ─────────────────────────────────────────────────────────────────

-- The people in one ready-made audience. Takes the place of audience_ready_match, which asked about one person.
create or replace function public.audience_ready_ids(p_ws uuid, p_ready text)
returns setof uuid language plpgsql stable set search_path = public as $$
begin
  case p_ready
  when 'opened_30' then
    return query select distinct m.contact_id from email_messages m
      where m.workspace_id = p_ws and m.contact_id is not null and not m.test
        and message_engaged(m) and greatest(m.first_open_at, m.first_click_at) >= now() - interval '30 days';
  when 'never_opened' then
    return query select m.contact_id from email_messages m
      where m.workspace_id = p_ws and m.contact_id is not null and not m.test
      group by m.contact_id having bool_or(m.sent_at is not null) and not bool_or(message_engaged(m));
  when 'booked' then
    return query select distinct mt.contact_id from meetings mt
      where mt.workspace_id = p_ws and mt.contact_id is not null and mt.status in ('booked', 'held', 'no_show');
  when 'filled' then
    return query select distinct f.contact_id from submissions f
      where f.workspace_id = p_ws and f.contact_id is not null and not f.spam and not f.test;
  when 'stale' then
    return query select c.id from contacts c where c.workspace_id = p_ws and c.deleted_at is null and c.stale_at is not null;
  when 'duplicates' then
    return query select p.a from contact_dupes p where p.workspace_id = p_ws and not p.dismissed
      union select p.b from contact_dupes p where p.workspace_id = p_ws and not p.dismissed;
  else return;
  end case;
end;
$$;
revoke execute on function public.audience_ready_ids(uuid, text) from public, anon;
grant execute on function public.audience_ready_ids(uuid, text) to authenticated, service_role;

create or replace function public.audience_ready_counts(p_ws uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  with m as (
    select m.contact_id,
      bool_or(message_engaged(m) and greatest(m.first_open_at, m.first_click_at) >= now() - interval '30 days') opened_30,
      bool_or(m.sent_at is not null) and not bool_or(message_engaged(m)) never_opened
    from email_messages m where m.workspace_id = p_ws and m.contact_id is not null and not m.test
    group by m.contact_id
  )
  select jsonb_build_object(
    'opened_30', count(*) filter (where m.opened_30),
    'never_opened', count(*) filter (where m.never_opened),
    'booked', count(b.id),
    'filled', count(f.id),
    'stale', count(*) filter (where c.stale_at is not null))
    into out
  from contacts c
  left join m on m.contact_id = c.id
  left join audience_ready_ids(p_ws, 'booked') b(id) on b.id = c.id
  left join audience_ready_ids(p_ws, 'filled') f(id) on f.id = c.id
  where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null;
  return out || jsonb_build_object('duplicates',
    (select count(*) from contact_dupes p join contacts ca on ca.id = p.a and ca.deleted_at is null join contacts cb on cb.id = p.b and cb.deleted_at is null
     where p.workspace_id = p_ws and not p.dismissed));
end;
$$;

-- Everyone's email status, as contact_email_status reads one person's: a block first, then the last consent. left_at is
-- when they left: the suppression's time, or the withdrawn consent's. A member's workspace only: it reads the tables
-- itself, so the planner knows how many people there are.
create or replace function public.audience_statuses(p_ws uuid)
returns table (contact_id uuid, status text, left_at timestamptz) language plpgsql stable security definer rows 10000 set search_path = public as $$
begin
  if p_ws is null or not is_member(p_ws) then return; end if;
  return query with consent as (
    select distinct on (k.contact_id) k.contact_id, k.status,
      max(k.at) filter (where k.status = 'withdrawn') over (partition by k.contact_id) withdrawn_at
    from consents k where k.workspace_id = p_ws and k.channel = 'email'
    order by k.contact_id, k.at desc
  )
  select c.id,
    coalesce(case s.reason when 'manual' then 'unsubscribed' when 'cleaned' then 'bounced' else s.reason end,
             case k.status when 'granted' then 'subscribed' when 'withdrawn' then 'unsubscribed' end, 'no consent'),
    coalesce(case when s.reason in ('manual', 'unsubscribed') then s.at end, k.withdrawn_at)
  from contacts c
  left join suppressions s on s.workspace_id = p_ws and s.email_clean = c.email_clean
  left join consent k on k.contact_id = c.id
  where c.workspace_id = p_ws and c.deleted_at is null;
end;
$$;
revoke execute on function public.audience_statuses(uuid) from public, anon;
grant execute on function public.audience_statuses(uuid) to authenticated, service_role;

create or replace function public.audience_stats(p_ws uuid, p_list uuid default null, p_segment uuid default null, p_ready text default null, p_tags uuid[] default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  with people as (
    select c.created_at, st.status, st.left_at
      from contacts c
      join audience_statuses(p_ws) st on st.contact_id = c.id
     where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null
       and (p_list is null or exists (select 1 from list_members lm where lm.list_id = p_list and lm.contact_id = c.id))
       and (p_segment is null or c.id in (select audience_segment_ids(p_ws, p_segment)))
       and (p_ready is null or c.id in (select audience_ready_ids(p_ws, p_ready)))
       and (coalesce(cardinality(p_tags), 0) = 0 or not exists (
         select 1 from unnest(p_tags) t(id) where not exists (select 1 from contact_tags ct where ct.contact_id = c.id and ct.tag_id = t.id)))
  )
  select jsonb_build_object(
    'people', count(*),
    'subscribed', count(*) filter (where status = 'subscribed'),
    'new_30', count(*) filter (where created_at >= now() - interval '30 days'),
    'new_before', count(*) filter (where created_at >= now() - interval '60 days' and created_at < now() - interval '30 days'),
    'unsubscribed', count(*) filter (where status = 'unsubscribed'),
    'unsubscribed_30', count(*) filter (where status = 'unsubscribed' and left_at >= now() - interval '30 days'))
    into out from people;
  return out;
end;
$$;

-- ── The people table: the page first, then its details ───────────────────────────────────────────────────────────

create or replace function public.audience_people(p_ws uuid, p_q text default null, p_before timestamptz default null, p_limit int default 50, p_list uuid default null,
  p_sort text default 'added', p_desc boolean default true, p_segment uuid default null, p_tags uuid[] default null, p_ready text default null)
returns table (id uuid, email text, first_name text, last_name text, phone text, title text, country text, lists text[], source text, created_at timestamptz, status text,
  last_sent timestamptz, email_check text, email_check_reason text, tags text[], fields jsonb, received int, opened int, clicked int, forms int, meetings int, stars int)
language sql stable set search_path = public as $$
  with found as (
    select c.id,
      -- Only the column it sorts by is read for everyone.
      case p_sort when 'first' then lower(c.first_name) when 'last' then lower(c.last_name) when 'email' then lower(c.email) when 'phone' then c.phone
        when 'title' then lower(c.title) when 'country' then c.country when 'status' then st.status
        when 'from' then c.source when 'check' then c.email_check end word,
      case when p_sort = 'last_email' then (select max(m.sent_at) from email_messages m where m.contact_id = c.id) end mailed,
      case when p_sort = 'stars' then (
        select contact_stars(count(*)::int, count(*) filter (where message_engaged(m))::int)
          from email_messages m where m.contact_id = c.id and not m.test and m.sent_at >= now() - interval '180 days') end star,
      c.created_at added
    from contacts c
    left join audience_statuses(case when p_sort = 'status' then p_ws end) st on st.contact_id = c.id
    where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null
      and (p_list is null or exists (select 1 from list_members lm where lm.list_id = p_list and lm.contact_id = c.id))
      -- A segment that isn't this workspace's (or was deleted) matches no one.
      and (p_segment is null or c.id in (select audience_segment_ids(p_ws, p_segment)))
      and (p_ready is null or c.id in (select audience_ready_ids(p_ws, p_ready)))
      and (coalesce(cardinality(p_tags), 0) = 0 or not exists (
        select 1 from unnest(p_tags) t(id) where not exists (select 1 from contact_tags ct where ct.contact_id = c.id and ct.tag_id = t.id)))
      and (p_before is null or c.created_at < p_before)
      and contact_found(c, p_q)
  ), page as (
    -- Empty ones last either way. The same order again below.
    select * from found p order by case when not p_desc then p.word end asc nulls last, case when p_desc then p.word end desc nulls last,
    case when not p_desc then p.mailed end asc nulls last, case when p_desc then p.mailed end desc nulls last,
    case when not p_desc then p.star end asc nulls last, case when p_desc then p.star end desc nulls last,
    case when not p_desc and p_sort = 'added' then p.added end asc, p.added desc, p.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
  )
  select c.id, c.email, c.first_name, c.last_name, c.phone, c.title, c.country,
    coalesce((select array_agg(l.name order by l.name) from list_members lm join lists l on l.id = lm.list_id where lm.contact_id = c.id), '{}'),
    c.source, c.created_at,
    contact_email_status(c.workspace_id, c.id, c.email_clean),
    e.last_sent, c.email_check, c.email_check_reason,
    coalesce((select array_agg(t.name order by lower(t.name)) from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = c.id), '{}'),
    coalesce(c.fields, '{}'::jsonb) - 'tags',
    e.received, e.opened, e.clicked,
    (select count(*)::int from submissions f where f.contact_id = c.id and not f.spam and not f.test),
    (select count(*)::int from meetings mt where mt.contact_id = c.id and mt.status in ('booked', 'held', 'no_show')),
    contact_stars(e.recent, e.recent_opened)
  from page p
  join contacts c on c.id = p.id
  cross join lateral (
    select max(m.sent_at) last_sent,
           count(*) filter (where not m.test and m.sent_at is not null)::int received,
           count(*) filter (where not m.test and message_engaged(m))::int opened,
           count(*) filter (where not m.test and m.first_click_at is not null)::int clicked,
           count(*) filter (where not m.test and m.sent_at >= now() - interval '180 days')::int recent,
           count(*) filter (where not m.test and m.sent_at >= now() - interval '180 days' and message_engaged(m))::int recent_opened
      from email_messages m where m.contact_id = c.id
  ) e
  order by case when not p_desc then p.word end asc nulls last, case when p_desc then p.word end desc nulls last,
    case when not p_desc then p.mailed end asc nulls last, case when p_desc then p.mailed end desc nulls last,
    case when not p_desc then p.star end asc nulls last, case when p_desc then p.star end desc nulls last,
    case when not p_desc and p_sort = 'added' then p.added end asc, p.added desc, p.id;
$$;

-- Compiling it (JIT) takes longer than running it (086).
alter function public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean, uuid, uuid[], text) set jit = off;

-- Nothing asks about one person at a time any more.
drop function if exists public.audience_ready_match(uuid, text);

-- ── One-time sends and their numbers ─────────────────────────────────────────────────────────────────────────────

create or replace function public.email_campaigns(p_ws uuid, p_limit int default 200, p_email uuid default null)
returns table (id uuid, name text, subject text, status text, created_at timestamptz, updated_at timestamptz, first_sent timestamptz, recipients int, sent int, delivered int,
  clicked int, unsubscribed int, bounced int, complained int, send_at timestamptz, waiting int, opened int, meetings int, forms int, ab jsonb)
language sql stable set search_path = public as $$
  with e as (
    select x.* from emails x
    where x.workspace_id = p_ws and x.kind = 'broadcast' and x.status <> 'archived' and x.ab_of is null and (p_email is null or x.id = p_email)
  ), m as (
    select m.email_id,
      min(m.sent_at) first_sent,
      count(*)::int recipients,
      count(m.sent_at)::int sent,
      count(m.delivered_at)::int delivered,
      count(m.first_click_at)::int clicked,
      count(m.unsubscribed_at)::int unsubscribed,
      count(*) filter (where m.bounced = 'hard' or m.status = 'bounced')::int bounced,
      count(m.complained_at)::int complained,
      count(*) filter (where m.status = 'queued')::int waiting,
      count(*) filter (where m.status in ('queued', 'sending'))::int going,
      count(m.first_open_at)::int opened
    from email_messages m where m.email_id in (select e.id from e)
    group by m.email_id
  ), clicks as (
    select m.email_id, m.contact_id, m.workspace_id, m.first_click_at at from email_messages m
    where m.email_id in (select e.id from e) and m.first_click_at is not null and m.contact_id is not null
  ), met as (
    -- What a click led to: a meeting booked or a form filled in the 7 days after it.
    select k.email_id, count(*)::int n from clicks k
    join meetings x on x.contact_id = k.contact_id and x.workspace_id = k.workspace_id and x.created_at >= k.at and x.created_at < k.at + interval '7 days'
    group by k.email_id
  ), filled as (
    select k.email_id, count(*)::int n from clicks k
    join submissions s on s.contact_id = k.contact_id and s.workspace_id = k.workspace_id and not s.spam and s.created_at >= k.at and s.created_at < k.at + interval '7 days'
    group by k.email_id
  )
  select e.id, e.name, e.subject,
    case
      when e.status = 'draft' then 'draft'
      when e.paused_at is not null and coalesce(m.going, 0) > 0 then 'paused'
      when e.status in ('scheduled', 'sending') and e.ab is not null and e.ab->>'winner' is null and coalesce(e.send_at, now()) <= now() then 'testing'
      when e.status in ('scheduled', 'sending') and coalesce(m.going, 0) = 0 then 'sent'
      when e.status in ('scheduled', 'sending') and coalesce(m.sent, 0) = 0 and coalesce(e.send_at, now()) > now() then 'scheduled'
      when e.status in ('scheduled', 'sending') then 'sending'
      else e.status
    end,
    e.created_at, e.updated_at, m.first_sent,
    coalesce(m.recipients, 0), coalesce(m.sent, 0), coalesce(m.delivered, 0), coalesce(m.clicked, 0), coalesce(m.unsubscribed, 0), coalesce(m.bounced, 0),
    coalesce(m.complained, 0), e.send_at, coalesce(m.waiting, 0), coalesce(m.opened, 0), coalesce(met.n, 0), coalesce(filled.n, 0), e.ab
  from e
  left join m on m.email_id = e.id
  left join met on met.email_id = e.id
  left join filled on filled.email_id = e.id
  order by coalesce(m.first_sent, e.send_at, e.updated_at) desc
  limit least(greatest(coalesce(p_limit, 200), 1), 5000);
$$;
drop function if exists public.email_led_to(public.email_messages);

-- ── The Workflows list ───────────────────────────────────────────────────────────────────────────────────────────

-- A workflow's steps as their ids, kinds and branches, which is what counting its emails takes (check.ts, cleanSteps).
create or replace function public.workflow_shape(p_steps jsonb, p_depth int default 0)
returns jsonb language plpgsql immutable set search_path = public as $$
begin
  if p_depth > 4 or jsonb_typeof(p_steps) is distinct from 'array' then return '[]'; end if;
  return coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', s->'id', 'kind', s->'kind',
      'yes', case when s ? 'yes' then workflow_shape(s->'yes', p_depth + 1) end, 'no', case when s ? 'no' then workflow_shape(s->'no', p_depth + 1) end,
      'a', case when s ? 'a' then workflow_shape(s->'a', p_depth + 1) end, 'b', case when s ? 'b' then workflow_shape(s->'b', p_depth + 1) end)) order by o)
    from jsonb_array_elements(p_steps) with ordinality x(s, o)), '[]');
end;
$$;
revoke execute on function public.workflow_shape(jsonb, int) from public, anon;
grant execute on function public.workflow_shape(jsonb, int) to authenticated, service_role;

create or replace function public.workflow_rows(p_ws uuid)
returns table (id uuid, name text, status text, folder_id uuid, meeting_kind text, draft jsonb, updated_at timestamptz, live_version int, form_id uuid, forms jsonb)
language sql stable set search_path = public as $$
  select w.id, w.name, w.status, w.folder_id, w.meeting_kind,
    jsonb_build_object('trigger', w.draft->'trigger', 'tx', w.draft->'tx', 'steps', workflow_shape(w.draft->'steps')),
    w.updated_at, w.live_version, w.form_id, case when f.id is not null then jsonb_build_object('status', f.status) end
  from workflows w left join forms f on f.id = w.form_id
  where w.workspace_id = p_ws order by w.created_at;
$$;
revoke execute on function public.workflow_rows(uuid) from public, anon;
grant execute on function public.workflow_rows(uuid) to authenticated, service_role;
