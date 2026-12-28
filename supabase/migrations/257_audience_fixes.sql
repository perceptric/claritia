-- 257: Audiences fixes. Safe while the last app version still runs: every call it makes keeps working.
--   suppressions_add/remove  a blocked address also blocks the person it belongs to (jane.doe@gmail.com is janedoe@gmail.com)
--   audience_people          the search also finds an address as it's shown
--   reader_export_*          exports over 5,000 people go to the job, follow the search and tags on screen, and give each status
--   contacts_blank_clear     a value the import couldn't read isn't a blank one
--   import_fields            an import's custom columns become fields
--   audience_person_update   a detail typed by hand outranks the next import

-- Block list --------------------------------------------------------------------------------------------------------

-- The address a contact is matched by: the same rules as cleanEmail (src/lib/email/address.ts), without punycode.
create or replace function public.email_block_clean(p_email text) returns text
language sql immutable set search_path = public as $$
  select case when l.local = '' then e.v else l.local || '@' || d.domain end
  from (select lower(btrim(coalesce(p_email, ''))) v) e,
  lateral (select case split_part(e.v, '@', 2) when 'googlemail.com' then 'gmail.com' when 'me.com' then 'icloud.com' when 'mac.com' then 'icloud.com'
                       when 'protonmail.com' then 'proton.me' else split_part(e.v, '@', 2) end domain) d,
  lateral (select case when d.domain in ('yahoo.com', 'yahoo.co.uk', 'yahoo.co.jp', 'ymail.com', 'rocketmail.com') then split_part(e.v, '@', 1)
                       else split_part(split_part(e.v, '@', 1), '+', 1) end part) p,
  lateral (select case when d.domain = 'gmail.com' then replace(p.part, '.', '') else p.part end local) l
$$;
revoke execute on function public.email_block_clean(text) from public, anon, authenticated;
grant execute on function public.email_block_clean(text) to service_role;

-- Keeps the address as given (transactional emails go to it) and the one its contact is matched by. Gives how many of
-- the addresses are newly blocked.
create or replace function public.suppressions_add(p_ws uuid, p_emails text[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if not (is_member(p_ws) or auth.uid() is null) then raise exception 'Workspace not found'; end if;
  if cardinality(p_emails) > 5000 then raise exception 'Add up to 5,000 addresses at a time'; end if;
  with given as (
    select distinct x from (select regexp_replace(lower(btrim(v)), '^[<"'']+|[>"'']+$', '', 'g') x from unnest(p_emails) v) z
    where x ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(x) <= 254
  ), added as (
    insert into suppressions (workspace_id, email_clean, reason, source)
    select p_ws, e, 'manual', 'block_list' from (select x e from given union select email_block_clean(x) from given) a
    on conflict (workspace_id, email_clean) do nothing
    returning email_clean
  )
  select count(*) into n from given g where exists (select 1 from added a where a.email_clean in (g.x, email_block_clean(g.x)));
  return n;
end;
$$;

-- Unblocks the address, and the one its contact is matched by when only this block put it there. An unsubscribe, a
-- bounce or a complaint on that one stays.
create or replace function public.suppressions_remove(p_ws uuid, p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  e text := lower(btrim(coalesce(p_email, '')));
  gone boolean;
begin
  if not (is_member(p_ws) or auth.uid() is null) then raise exception 'Workspace not found'; end if;
  delete from suppressions where workspace_id = p_ws and email_clean = e and reason <> 'unsubscribed';
  gone := found;
  if gone and email_block_clean(e) <> e then
    delete from suppressions s where s.workspace_id = p_ws and s.email_clean = email_block_clean(e) and s.reason = 'manual' and s.source = 'block_list'
      and not exists (select 1 from suppressions o where o.workspace_id = p_ws and o.source = 'block_list' and o.email_clean <> s.email_clean
                      and email_block_clean(o.email_clean) = s.email_clean);
  end if;
  return gone;
end;
$$;

-- Addresses blocked before today block their person too, except one with a +tag: it may be a test address, and blocking
-- the person's own would also stop their receipts and sign-in codes.
insert into suppressions (workspace_id, email_clean, reason, source, at)
select s.workspace_id, email_block_clean(x.e), 'manual', 'block_list', min(s.at)
from suppressions s, lateral (select regexp_replace(s.email_clean, '^[<"'']+|[>"'']+$', '', 'g') e) x
where s.source = 'block_list' and s.reason = 'manual' and x.e ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and email_block_clean(x.e) <> s.email_clean and x.e not like '%+%@%'
group by s.workspace_id, email_block_clean(x.e)
on conflict (workspace_id, email_clean) do nothing;

-- Search and exports -------------------------------------------------------------------------------------------------

-- Whether a person fits the search: their address as shown or as matched, their name or their phone.
create or replace function public.contact_found(c contacts, p_q text) returns boolean
language sql immutable as $$
  select coalesce(btrim(p_q), '') = ''
    or c.email_clean ilike '%' || lower(btrim(p_q)) || '%'
    or c.email ilike '%' || btrim(p_q) || '%'
    or (coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) ilike '%' || btrim(p_q) || '%'
    or (length(regexp_replace(p_q, '[^0-9]', '', 'g')) >= 3 and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') like '%' || regexp_replace(p_q, '[^0-9]', '', 'g') || '%')
$$;
revoke execute on function public.contact_found(contacts, text) from public, anon;
grant execute on function public.contact_found(contacts, text) to authenticated, service_role;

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
      and contact_found(c, p_q)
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

alter table public.reader_exports add column if not exists q text;
alter table public.reader_exports add column if not exists tag_ids uuid[];
drop function if exists public.reader_export_rows(uuid, uuid, uuid, text, int, uuid);
drop function if exists public.reader_export_start(uuid, uuid, uuid, text, uuid);
drop function if exists public.reader_export_query(uuid, uuid, uuid, text, uuid, int, uuid);

create or replace function public.reader_export_query(p_ws uuid, p_topic uuid, p_segment uuid, p_status text, p_after uuid, p_limit int, p_list uuid default null,
  p_q text default null, p_tags uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  st text := coalesce(nullif(p_status, ''), 'active');
  seg jsonb := case when p_segment is not null then (select rule from segments where id = p_segment and workspace_id = p_ws) end;
begin
  if p_segment is not null and seg is null then raise exception 'Segment not found'; end if;
  if p_list is not null and not exists (select 1 from lists where id = p_list and workspace_id = p_ws) then raise exception 'List not found'; end if;
  if p_topic is not null and not exists (select 1 from publications where topic_id = p_topic and workspace_id = p_ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'email', x.email, 'name', x.name, 'status', x.status, 'stars', x.stars, 'joined', x.joined,
                     'source', x.source, 'tags', x.tags, 'fields', x.fields) order by x.id)
    from (
      select c.id, c.email, nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '') name,
             case when p_topic is not null then reader_status(s.status, s.cold_at) else contact_email_status(p_ws, c.id, c.email_clean) end status,
             case when s.status = 'subscribed' then reader_stars(s.last_engaged_at, s.at, reader_paid_now(p_topic, c.id)) end stars,
             coalesce(s.at, c.created_at) joined,
             coalesce((select e.source from subscription_events e where e.topic_id = p_topic and e.contact_id = c.id and e.kind = 'joined' order by e.at desc limit 1), c.source) source,
             (select string_agg(t.name, ', ' order by lower(t.name)) from contact_tags ct join tags t on t.id = ct.tag_id where ct.contact_id = c.id) tags,
             c.fields - 'tags' fields
      from contacts c
      left join subscriptions s on s.contact_id = c.id and s.topic_id = p_topic
      where c.workspace_id = p_ws and c.deleted_at is null and (p_after is null or c.id > p_after)
        and (p_topic is null
             or (st = 'pending' and c.id in (select n.contact_id from newsletter_unconfirmed_rows(p_topic) n))
             or (s.contact_id is not null and (st = 'all' or (st = 'active' and s.status = 'subscribed')
                 or (st = 'paid' and s.status = 'subscribed' and reader_paid_now(p_topic, c.id)) or reader_status(s.status, s.cold_at) = st)))
        and (seg is null or c.id in (select audience_rule_ids(p_ws, seg)))
        and (p_list is null or exists (select 1 from list_members lm where lm.list_id = p_list and lm.contact_id = c.id))
        and contact_found(c, p_q)
        and (coalesce(cardinality(p_tags), 0) = 0 or not exists (
          select 1 from unnest(p_tags) t(id) where not exists (select 1 from contact_tags ct where ct.contact_id = c.id and ct.tag_id = t.id)))
      order by c.id
      limit least(greatest(coalesce(p_limit, 1000), 1), 5001)
    ) x
  ), '[]'::jsonb);
end;
$$;

-- One row over 5,000 tells the app to start the job instead.
create or replace function public.reader_export_rows(p_ws uuid, p_topic uuid, p_segment uuid, p_status text, p_limit int, p_list uuid default null,
  p_q text default null, p_tags uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return jsonb_build_object('rows', reader_export_query(p_ws, p_topic, p_segment, p_status, null, least(coalesce(p_limit, 5000), 5001), p_list, p_q, p_tags),
    'fields', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'label', label) order by position, created_at) from fields where workspace_id = p_ws and object = 'contact'), '[]'::jsonb));
end;
$$;

create or replace function public.reader_export_start(p_ws uuid, p_topic uuid, p_segment uuid, p_status text, p_list uuid default null,
  p_q text default null, p_tags uuid[] default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  eid uuid;
begin
  if not is_member(p_ws) or auth.uid() is null then raise exception 'Workspace not found'; end if;
  if coalesce(nullif(p_status, ''), 'active') not in ('active', 'subscribed', 'cold', 'pending', 'unsubscribed', 'bounced', 'complained', 'blocked', 'paid', 'all') then
    raise exception 'Unknown status';
  end if;
  if p_topic is not null and not exists (select 1 from publications where topic_id = p_topic and workspace_id = p_ws) then raise exception 'Newsletter not found'; end if;
  if p_segment is not null and not exists (select 1 from segments where id = p_segment and workspace_id = p_ws and rule is not null) then raise exception 'Segment not found'; end if;
  if p_list is not null and not exists (select 1 from lists where id = p_list and workspace_id = p_ws) then raise exception 'List not found'; end if;
  if (select count(*) from reader_exports where workspace_id = p_ws and state in ('queued', 'running')) >= 3 then
    raise exception 'Three exports are running. Wait for one to finish.';
  end if;
  insert into reader_exports (workspace_id, topic_id, segment_id, list_id, status_filter, created_by, q, tag_ids)
  values (p_ws, p_topic, p_segment, p_list, coalesce(nullif(p_status, ''), 'active'), auth.uid(), p_q, p_tags) returning id into eid;
  perform enqueue_job(p_ws, 'reader_export', eid::text, jsonb_build_object('export', eid, 'lane', 'bulk'), 0, 5);
  return eid;
end;
$$;

create or replace function public.reader_export_page(p_id uuid, p_after uuid, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  x reader_exports;
begin
  select * into x from reader_exports where id = p_id;
  if x.id is null then raise exception 'Export not found'; end if;
  return reader_export_query(x.workspace_id, x.topic_id, x.segment_id, x.status_filter, p_after, p_limit, x.list_id, x.q, x.tag_ids);
end;
$$;

revoke execute on function public.reader_export_query(uuid, uuid, uuid, text, uuid, int, uuid, text, uuid[]) from public, anon, authenticated;
grant execute on function public.reader_export_query(uuid, uuid, uuid, text, uuid, int, uuid, text, uuid[]) to service_role;
revoke execute on function public.reader_export_rows(uuid, uuid, uuid, text, int, uuid, text, uuid[]) from public, anon;
revoke execute on function public.reader_export_start(uuid, uuid, uuid, text, uuid, text, uuid[]) from public, anon;
grant execute on function public.reader_export_rows(uuid, uuid, uuid, text, int, uuid, text, uuid[]) to authenticated, service_role;
grant execute on function public.reader_export_start(uuid, uuid, uuid, text, uuid, text, uuid[]) to authenticated, service_role;

-- Imports ------------------------------------------------------------------------------------------------------------

-- A row's `unread` names what its file held but the import couldn't use (a country that isn't one, f.<key> for a
-- custom field): those cells weren't blank, so they clear nothing.
create or replace function public.contacts_blank_clear(p_ws uuid, p_rows jsonb, p_clear jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  cols text[] := array(select x from jsonb_array_elements_text(case when jsonb_typeof(p_clear->'cols') = 'array' then p_clear->'cols' else '[]' end) x
                       where x in ('first_name', 'last_name', 'phone', 'title', 'country'));
  custom text[] := array(select x from jsonb_array_elements_text(case when jsonb_typeof(p_clear->'custom') = 'array' then p_clear->'custom' else '[]' end) x
                         where x ~ '^[a-z0-9_]{1,40}$' and x <> 'tags' limit 200);
  n int;
begin
  if jsonb_typeof(p_rows) <> 'array' or (cardinality(cols) = 0 and cardinality(custom) = 0) then return 0; end if;
  update contacts c set
    first_name = case when 'first_name' = any(cols) and nullif(btrim(r->>'first_name'), '') is null then null else c.first_name end,
    last_name = case when 'last_name' = any(cols) and nullif(btrim(r->>'last_name'), '') is null then null else c.last_name end,
    phone = case when 'phone' = any(cols) and nullif(btrim(r->>'phone'), '') is null then null else c.phone end,
    title = case when 'title' = any(cols) and nullif(btrim(r->>'title'), '') is null then null else c.title end,
    country = case when 'country' = any(cols) and nullif(btrim(r->>'country'), '') is null and not coalesce(r->'unread', '[]') ? 'country' then null else c.country end,
    fields = c.fields - array(select k from unnest(custom) k where nullif(btrim(r->'fields'->>k), '') is null and not coalesce(r->'unread', '[]') ? ('f.' || k)),
    updated_at = now()
  from jsonb_array_elements(p_rows) r
  where c.workspace_id = p_ws and c.deleted_at is null and c.email_clean = lower(btrim(r->>'email_clean'));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- The field each of an import's custom columns goes to, in the columns' order: the field with that name, else the one
-- with its key, else a new text field. Two columns never share a field.
create or replace function public.import_fields(p_ws uuid, p_labels text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare
  l text;
  nm text;
  k text;
  out text[] := '{}';
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if cardinality(p_labels) > 50 then raise exception 'Map up to 50 columns to custom fields'; end if;
  foreach l in array coalesce(p_labels, '{}') loop
    nm := coalesce(nullif(btrim(left(btrim(l), 80)), ''), 'Field');
    select f.key into k from fields f where f.workspace_id = p_ws and f.object = 'contact' and lower(f.label) = lower(nm) and f.key <> all(out)
      order by f.position, f.created_at limit 1;
    -- Only plain letters make a key that means the name.
    if k is null and nm ~ '^[ -~]+$' then
      select f.key into k from fields f where f.workspace_id = p_ws and f.object = 'contact' and f.key <> all(out)
        and f.key = trim(both '_' from left(trim(both '_' from regexp_replace(lower(nm), '[^a-z0-9]+', '_', 'g')), 40));
    end if;
    out := out || coalesce(k, audience_field_save(p_ws, null, nm, 'text', null));
  end loop;
  return out;
end;
$$;
revoke execute on function public.import_fields(uuid, text[]) from public, anon;
grant execute on function public.import_fields(uuid, text[]) to authenticated, service_role;

create or replace function public.audience_person_update(p_ws uuid, p_id uuid, p_patch jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v text;
  done uuid;
begin
  if not is_member(p_ws) then raise exception 'not a member'; end if;
  if jsonb_typeof(p_patch) <> 'object' then raise exception 'bad patch'; end if;
  if p_patch ? 'country' then
    v := upper(btrim(coalesce(p_patch->>'country', '')));
    if v <> '' and v !~ '^[A-Z]{2}$' then raise exception 'Use a two-letter country code, like US.'; end if;
  end if;
  update contacts c set
    first_name = case when p_patch ? 'first_name' then nullif(left(btrim(coalesce(p_patch->>'first_name', '')), 100), '') else c.first_name end,
    last_name = case when p_patch ? 'last_name' then nullif(left(btrim(coalesce(p_patch->>'last_name', '')), 100), '') else c.last_name end,
    phone = case when p_patch ? 'phone' then nullif(left(btrim(coalesce(p_patch->>'phone', '')), 50), '') else c.phone end,
    title = case when p_patch ? 'title' then nullif(left(btrim(coalesce(p_patch->>'title', '')), 120), '') else c.title end,
    country = case when p_patch ? 'country' then nullif(upper(btrim(coalesce(p_patch->>'country', ''))), '') else c.country end,
    -- What changed by hand is marked so: an import ranks below it (merge_values).
    field_sources = c.field_sources || coalesce((
      select jsonb_object_agg(k, jsonb_build_object('s', 'manual', 'at', now())) from jsonb_object_keys(p_patch) k
      where k in ('first_name', 'last_name', 'phone', 'title', 'country')
        and nullif(btrim(coalesce(p_patch->>k, '')), '') is distinct from (to_jsonb(c)->>k)), '{}'),
    updated_at = now()
  where c.id = p_id and c.workspace_id = p_ws and c.deleted_at is null
  returning c.id into done;
  if done is null then raise exception 'person not found'; end if;
  return done;
end;
$$;

-- Imports a deploy stopped lately go on from where they were (the job that read them was marked done).
do $$
declare
  f record;
begin
  for f in select id, workspace_id from contact_files c where status in ('queued', 'running') and created_at > now() - interval '2 days'
    and not exists (select 1 from jobs j where j.workspace_id = c.workspace_id and j.kind = 'contacts_import' and j.key = c.id::text and j.status in ('queued', 'running'))
  loop
    perform enqueue_job(f.workspace_id, 'contacts_import', f.id::text, jsonb_build_object('import', f.id, 'lane', 'bulk'), 0, 8);
  end loop;
end $$;

notify pgrst, 'reload schema';
