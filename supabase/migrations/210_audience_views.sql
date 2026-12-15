-- 210: Audiences' views (docs/redesign-plan.md R2). audience_people also opens a saved segment (p_segment) and keeps
-- only people with every tag picked (p_tags, the "Tag is" filter), and returns each person's tags and custom fields
-- for the Tags column and the field columns. Everything else is as in 175.

drop function if exists public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean);

-- The people in a saved segment of this workspace. Members; anyone else, or another workspace's segment, gets no one.
create or replace function public.audience_segment_ids(p_ws uuid, p_segment uuid) returns setof uuid
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb := (select s.rule from segments s where s.id = p_segment and s.workspace_id = p_ws and s.rule is not null);
begin
  if r is null or not is_member(p_ws) then return; end if;
  return query select x from audience_rule_ids(p_ws, r) x;
end;
$$;
revoke execute on function public.audience_segment_ids(uuid, uuid) from public, anon;
grant execute on function public.audience_segment_ids(uuid, uuid) to authenticated, service_role;

create or replace function public.audience_people(
  p_ws uuid, p_q text default null, p_before timestamptz default null, p_limit int default 50, p_list uuid default null,
  p_sort text default 'added', p_desc boolean default true, p_segment uuid default null, p_tags uuid[] default null
)
returns table (
  id uuid, email text, first_name text, last_name text, phone text, title text, country text, lists text[],
  source text, created_at timestamptz, status text, last_sent timestamptz, email_check text, email_check_reason text,
  tags text[], fields jsonb
)
language sql stable set search_path = public as $$
  with people as (
    select c.id, c.email, c.first_name, c.last_name, c.phone, c.title, c.country,
      coalesce((select array_agg(l.name order by l.name) from list_members lm join lists l on l.id = lm.list_id where lm.contact_id = c.id), '{}') lists,
      c.source, c.created_at,
      coalesce(
        (select case s.reason when 'manual' then 'unsubscribed' when 'cleaned' then 'bounced' else s.reason end from suppressions s where s.workspace_id = c.workspace_id and s.email_clean = c.email_clean),
        (select case k.status when 'granted' then 'subscribed' when 'withdrawn' then 'unsubscribed' else 'no consent' end
           from consents k where k.contact_id = c.id and k.channel = 'email' order by k.at desc limit 1),
        'no consent') status,
      (select max(m.sent_at) from email_messages m where m.contact_id = c.id) last_sent,
      c.email_check, c.email_check_reason,
      coalesce((select array_agg(t.name order by lower(t.name)) from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = c.id), '{}') tags,
      coalesce(c.fields, '{}'::jsonb) - 'tags' fields
    from contacts c
    where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null
      and (p_list is null or exists (select 1 from list_members lm where lm.list_id = p_list and lm.contact_id = c.id))
      -- A segment that isn't this workspace's (or was deleted) matches no one.
      and (p_segment is null or c.id in (select audience_segment_ids(p_ws, p_segment)))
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
    case when not p_desc and p_sort = 'added' then created_at end asc,
    created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;
revoke execute on function public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean, uuid, uuid[]) from public, anon;
grant execute on function public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean, uuid, uuid[]) to authenticated, service_role;

notify pgrst, 'reload schema';
