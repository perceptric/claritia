-- Whole pages of people for Tia (docs/tia-data-plan.md).
-- audience_people gains p_skip: people brought in together share one created_at, so p_before alone steps over some of
-- them. It sorts and answers as before. audience_ids gives everyone in a list, segment or with a tag at once, to change
-- them together; it says no to more than p_max, so a part is never taken for all. Safe to run twice.

drop function if exists audience_people(uuid, text, timestamptz, int, uuid, text, boolean, uuid, uuid[], text);
create or replace function audience_people(p_ws uuid, p_q text DEFAULT NULL::text, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50, p_list uuid DEFAULT NULL::uuid, p_sort text DEFAULT 'added'::text, p_desc boolean DEFAULT true, p_segment uuid DEFAULT NULL::uuid, p_tags uuid[] DEFAULT NULL::uuid[], p_ready text DEFAULT NULL::text, p_skip integer DEFAULT 0)
 RETURNS TABLE(id uuid, email text, first_name text, last_name text, phone text, title text, country text, lists text[], source text, created_at timestamp with time zone, status text, last_sent timestamp with time zone, email_check text, email_check_reason text, tags text[], fields jsonb, received integer, opened integer, clicked integer, forms integer, meetings integer, stars integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
 SET jit TO 'off'
AS $function$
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
    limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_skip, 0), 0)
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
$function$;
revoke all on function audience_people(uuid, text, timestamptz, int, uuid, text, boolean, uuid, uuid[], text, int) from public, anon;
grant execute on function audience_people(uuid, text, timestamptz, int, uuid, text, boolean, uuid, uuid[], text, int) to authenticated, service_role;

create or replace function audience_ids(p_ws uuid, p_list uuid default null, p_segment uuid default null, p_tag uuid default null, p_max int default 5000)
returns uuid[] language plpgsql stable set search_path = public as $$
declare
  ids uuid[];
begin
  select coalesce(array_agg(x.id), '{}') into ids from (
    select c.id from contacts c
    where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null
      and (p_list is null or exists (select 1 from list_members lm where lm.list_id = p_list and lm.contact_id = c.id))
      and (p_segment is null or c.id in (select audience_segment_ids(p_ws, p_segment)))
      and (p_tag is null or exists (select 1 from contact_tags ct where ct.tag_id = p_tag and ct.contact_id = c.id))
    limit p_max + 1) x;
  if cardinality(ids) > p_max then raise exception 'Change up to % people at a time', p_max; end if;
  return ids;
end;
$$;
revoke all on function audience_ids(uuid, uuid, uuid, uuid, int) from public, anon;
grant execute on function audience_ids(uuid, uuid, uuid, uuid, int) to authenticated, service_role;

notify pgrst, 'reload schema';
