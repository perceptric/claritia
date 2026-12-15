-- 212: Audiences, cleaned up (docs/audiences-clean-plan.md).
--   audience_people          also opens a ready-made view (p_ready: opened_30, never_opened, booked, filled), and gives
--                            each person's activity (emails got, opened and clicked, forms filled, meetings booked) and
--                            stars, 1 to 5, from how many of the emails of the last 180 days they opened.
--   audience_stats           the numbers over the table for the view on screen: people, subscribed, new in 30 days
--                            (and the 30 before), unsubscribed (and in the last 30 days).
--   audience_ready_counts    how many people each ready-made view holds.
--   audience_person          one person's panel: status, stars, counts, lists, tags and what they did, newest first.
-- Everything else is as in 210.

-- A message that counts as opened: a person's open (never a mail scanner's), or any click.
create or replace function public.message_engaged(m email_messages) returns boolean
language sql immutable as $$ select (m.first_open_at is not null and not coalesce(m.bot_open, false)) or m.first_click_at is not null $$;

-- Stars from the last 180 days: 1 plus 4 times the share of emails opened, rounded; null with no email in that time.
create or replace function public.contact_stars(p_received int, p_opened int) returns int
language sql immutable as $$ select case when coalesce(p_received, 0) = 0 then null else least(5, 1 + round(4.0 * p_opened / p_received))::int end $$;

-- Whether a person is in a ready-made view. Unknown names match no one.
create or replace function public.audience_ready_match(p_contact uuid, p_ready text) returns boolean
language sql stable set search_path = public as $$
  select case p_ready
    when 'opened_30' then exists (select 1 from email_messages m where m.contact_id = p_contact and not m.test
                                    and message_engaged(m) and greatest(m.first_open_at, m.first_click_at) >= now() - interval '30 days')
    when 'never_opened' then exists (select 1 from email_messages m where m.contact_id = p_contact and not m.test and m.sent_at is not null)
                         and not exists (select 1 from email_messages m where m.contact_id = p_contact and not m.test and message_engaged(m))
    when 'booked' then exists (select 1 from meetings mt where mt.contact_id = p_contact and mt.status in ('booked', 'held', 'no_show'))
    when 'filled' then exists (select 1 from form_submissions f where f.contact_id = p_contact)
    else false end
$$;

-- A person's status, as audience_people shows it.
create or replace function public.contact_email_status(p_ws uuid, p_contact uuid, p_email_clean text) returns text
language sql stable set search_path = public as $$
  select coalesce(
    (select case s.reason when 'manual' then 'unsubscribed' when 'cleaned' then 'bounced' else s.reason end
       from suppressions s where s.workspace_id = p_ws and s.email_clean = p_email_clean limit 1),
    (select case k.status when 'granted' then 'subscribed' when 'withdrawn' then 'unsubscribed' else 'no consent' end
       from consents k where k.contact_id = p_contact and k.channel = 'email' order by k.at desc limit 1),
    'no consent')
$$;

drop function if exists public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean, uuid, uuid[]);

create or replace function public.audience_people(
  p_ws uuid, p_q text default null, p_before timestamptz default null, p_limit int default 50, p_list uuid default null,
  p_sort text default 'added', p_desc boolean default true, p_segment uuid default null, p_tags uuid[] default null,
  p_ready text default null
)
returns table (
  id uuid, email text, first_name text, last_name text, phone text, title text, country text, lists text[],
  source text, created_at timestamptz, status text, last_sent timestamptz, email_check text, email_check_reason text,
  tags text[], fields jsonb, received int, opened int, clicked int, forms int, meetings int, stars int
)
language sql stable set search_path = public as $$
  with people as (
    select c.id, c.email, c.first_name, c.last_name, c.phone, c.title, c.country,
      coalesce((select array_agg(l.name order by l.name) from list_members lm join lists l on l.id = lm.list_id where lm.contact_id = c.id), '{}') lists,
      c.source, c.created_at,
      contact_email_status(c.workspace_id, c.id, c.email_clean) status,
      (select max(m.sent_at) from email_messages m where m.contact_id = c.id) last_sent,
      c.email_check, c.email_check_reason,
      coalesce((select array_agg(t.name order by lower(t.name)) from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = c.id), '{}') tags,
      coalesce(c.fields, '{}'::jsonb) - 'tags' fields,
      e.received, e.opened, e.clicked,
      (select count(*)::int from form_submissions f where f.contact_id = c.id) forms,
      (select count(*)::int from meetings mt where mt.contact_id = c.id and mt.status in ('booked', 'held', 'no_show')) meetings,
      contact_stars(e.recent, e.recent_opened) stars
    from contacts c
    cross join lateral (
      select count(*) filter (where m.sent_at is not null)::int received,
             count(*) filter (where message_engaged(m))::int opened,
             count(*) filter (where m.first_click_at is not null)::int clicked,
             count(*) filter (where m.sent_at >= now() - interval '180 days')::int recent,
             count(*) filter (where m.sent_at >= now() - interval '180 days' and message_engaged(m))::int recent_opened
        from email_messages m where m.contact_id = c.id and not m.test
    ) e
    where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null
      and (p_list is null or exists (select 1 from list_members lm where lm.list_id = p_list and lm.contact_id = c.id))
      -- A segment that isn't this workspace's (or was deleted) matches no one.
      and (p_segment is null or c.id in (select audience_segment_ids(p_ws, p_segment)))
      and (p_ready is null or audience_ready_match(c.id, p_ready))
      and (coalesce(cardinality(p_tags), 0) = 0 or not exists (
        select 1 from unnest(p_tags) t(id) where not exists (select 1 from contact_tags ct where ct.contact_id = c.id and ct.tag_id = t.id)))
      and (p_before is null or c.created_at < p_before)
      and (coalesce(btrim(p_q), '') = ''
        or c.email_clean ilike '%' || lower(btrim(p_q)) || '%'
        or (coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) ilike '%' || btrim(p_q) || '%'
        or (length(regexp_replace(p_q, '[^0-9]', '', 'g')) >= 3 and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') like '%' || regexp_replace(p_q, '[^0-9]', '', 'g') || '%'))
  )
  select * from people
  order by
    -- Text columns sort by their words, empty ones last either way.
    case when not p_desc then case p_sort when 'first' then lower(first_name) when 'last' then lower(last_name) when 'email' then lower(email) when 'phone' then phone
      when 'title' then lower(title) when 'country' then country when 'status' then status when 'from' then source when 'check' then email_check end end asc nulls last,
    case when p_desc then case p_sort when 'first' then lower(first_name) when 'last' then lower(last_name) when 'email' then lower(email) when 'phone' then phone
      when 'title' then lower(title) when 'country' then country when 'status' then status when 'from' then source when 'check' then email_check end end desc nulls last,
    case when p_sort = 'last_email' and not p_desc then last_sent end asc nulls last,
    case when p_sort = 'last_email' and p_desc then last_sent end desc nulls last,
    case when p_sort = 'stars' and not p_desc then stars end asc nulls last,
    case when p_sort = 'stars' and p_desc then stars end desc nulls last,
    case when not p_desc and p_sort = 'added' then created_at end asc,
    created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke execute on function public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean, uuid, uuid[], text) from public, anon;
grant execute on function public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean, uuid, uuid[], text) to authenticated, service_role;

-- The numbers over the table, for the view on screen (Everyone, a list, a segment or a ready-made view, and tags).
create or replace function public.audience_stats(
  p_ws uuid, p_list uuid default null, p_segment uuid default null, p_ready text default null, p_tags uuid[] default null
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  with people as (
    select c.id, c.created_at, contact_email_status(p_ws, c.id, c.email_clean) status,
           -- When they left: the suppression's time, or the withdrawn consent's.
           coalesce((select s.at from suppressions s where s.workspace_id = p_ws and s.email_clean = c.email_clean and s.reason in ('manual', 'unsubscribed') limit 1),
                    (select k.at from consents k where k.contact_id = c.id and k.channel = 'email' and k.status = 'withdrawn' order by k.at desc limit 1)) left_at
      from contacts c
     where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null
       and (p_list is null or exists (select 1 from list_members lm where lm.list_id = p_list and lm.contact_id = c.id))
       and (p_segment is null or c.id in (select audience_segment_ids(p_ws, p_segment)))
       and (p_ready is null or audience_ready_match(c.id, p_ready))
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
revoke execute on function public.audience_stats(uuid, uuid, uuid, text, uuid[]) from public, anon;
grant execute on function public.audience_stats(uuid, uuid, uuid, text, uuid[]) to authenticated, service_role;

-- How many people each ready-made view holds.
create or replace function public.audience_ready_counts(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select jsonb_build_object(
    'opened_30', count(*) filter (where audience_ready_match(c.id, 'opened_30')),
    'never_opened', count(*) filter (where audience_ready_match(c.id, 'never_opened')),
    'booked', count(*) filter (where audience_ready_match(c.id, 'booked')),
    'filled', count(*) filter (where audience_ready_match(c.id, 'filled')))
    into out from contacts c where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null;
  return out;
end;
$$;
revoke execute on function public.audience_ready_counts(uuid) from public, anon;
grant execute on function public.audience_ready_counts(uuid) to authenticated, service_role;

-- One person's panel. Their last 50 things, newest first: added, joined a list, opened or clicked an email, filled a
-- form, booked a meeting, unsubscribed.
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
revoke execute on function public.audience_person(uuid, uuid) from public, anon;
grant execute on function public.audience_person(uuid, uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
