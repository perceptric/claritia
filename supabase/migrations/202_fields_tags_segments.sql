-- 202: Fields, tags and segments in Audiences, posts sent to some readers, and import and export additions
-- (docs/transactional-newsletter-v4-plan.md K9, K10; docs/v4-ka.md).
--   Fields: the contact fields of 033 (fields, object 'contact'), at most 150 per workspace, with how many people
--     hold each. Types: text, number, date, checkbox (yes/no) and select (one of a list).
--   Tags: their own table, with contact_tags. The tags kept in contacts.fields.tags (moves, 188) are copied over, and
--     a trigger copies the ones written there later.
--   Segments: segments.rule (v4 rows have it; the 037 rows don't). A rule is groups of conditions, all of or any of
--     inside a group, groups joined by any of, and a group marked exclude leaves its people out. audience_rule_where
--     turns a rule into SQL from a whitelist of kinds and operators; every value is read from the rule passed as $2,
--     never pasted into the query. src/lib/emails/segmentSql.ts checks rules the same way in the app.
--   Posts to some readers: newsletter_post_send sends a post like email_campaign_send, then in the same transaction
--     drops the messages of readers outside the picked tags, segments and stars, and of cold readers when the
--     newsletter skips them. Nothing is sent before the transaction ends, so nobody outside gets it.
--   Imports: tags (each row tagged, source import), Add to newsletter, and Blank cells clear fields, inside the
--     contacts_import job (196) and the small import route.
--   Exports: reader_exports, read by the reader_export job, which uploads the CSV and emails a link that lasts 5 days.

-- Fields -------------------------------------------------------------------------------------------------------------

-- Every contact field with how many people hold a value. Members.
create or replace function public.audience_fields(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return coalesce((
    with used as (
      select k, count(*) n from contacts c, jsonb_each(c.fields) e(k, v)
      where c.workspace_id = p_ws and c.deleted_at is null and v <> 'null'::jsonb and v <> '""'::jsonb and k <> 'tags'
      group by k
    )
    select jsonb_agg(jsonb_build_object('key', f.key, 'label', f.label, 'type', f.type, 'options', f.options, 'used', coalesce(u.n, 0))
                     order by f.position, f.created_at)
    from fields f left join used u on u.k = f.key
    where f.workspace_id = p_ws and f.object = 'contact'
  ), '[]'::jsonb);
end;
$$;

-- Make a field (p_key null) or change one's name and options; the key and type stay. Members.
create or replace function public.audience_field_save(p_ws uuid, p_key text, p_label text, p_type text, p_options jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  nm text := btrim(coalesce(p_label, ''));
  opts jsonb := coalesce((select jsonb_agg(distinct left(btrim(o), 80)) from jsonb_array_elements_text(coalesce(p_options, '[]')) o where btrim(o) <> ''), '[]');
  base text;
  k text;
  n int := 1;
  reserved text[] := '{email,name,first_name,last_name,title,phone,company,country,region,timezone,source,tags,status,stars,joined,basis}';
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if length(nm) not between 1 and 80 then raise exception 'Give the field a name'; end if;
  if jsonb_array_length(opts) > 100 then raise exception 'Keep it to 100 choices'; end if;
  if p_key is not null then
    update fields set label = nm, options = case when type = 'select' then opts else options end, updated_at = now()
    where workspace_id = p_ws and object = 'contact' and key = p_key;
    if not found then raise exception 'Field not found'; end if;
    return p_key;
  end if;
  if p_type not in ('text', 'number', 'date', 'checkbox', 'select') then raise exception 'Pick a type'; end if;
  if p_type = 'select' and jsonb_array_length(opts) = 0 then raise exception 'Add at least one choice'; end if;
  perform pg_advisory_xact_lock(hashtextextended('fields:' || p_ws::text, 0));
  if (select count(*) from fields where workspace_id = p_ws and object = 'contact') >= 150 then raise exception 'You have 150 fields, the most there can be'; end if;
  base := left(trim(both '_' from regexp_replace(lower(nm), '[^a-z0-9]+', '_', 'g')), 36);
  if base !~ '^[a-z]' then base := left('f_' || base, 36); end if;
  base := trim(trailing '_' from base);
  k := base;
  while k = any(reserved) or exists (select 1 from fields where workspace_id = p_ws and object = 'contact' and key = k) loop
    n := n + 1;
    k := base || '_' || n;
  end loop;
  insert into fields (workspace_id, object, key, label, type, options, position)
  values (p_ws, 'contact', k, nm, p_type, case when p_type = 'select' then opts else '[]' end,
          coalesce((select max(position) + 1 from fields where workspace_id = p_ws and object = 'contact'), 1));
  return k;
end;
$$;

-- Delete a field and its values. A field people hold needs p_count to be that number (the confirm showed it).
create or replace function public.audience_field_delete(p_ws uuid, p_key text, p_count int) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if not exists (select 1 from fields where workspace_id = p_ws and object = 'contact' and key = p_key) then raise exception 'Field not found'; end if;
  select count(*) into n from contacts where workspace_id = p_ws and deleted_at is null and fields ? p_key
    and fields->p_key <> 'null'::jsonb and fields->p_key <> '""'::jsonb;
  if n > 0 and p_count is distinct from n then raise exception '% people have this field. Confirm again.', n; end if;
  update contacts set fields = fields - p_key, field_sources = field_sources - ('f.' || p_key) where workspace_id = p_ws and fields ? p_key;
  delete from fields where workspace_id = p_ws and object = 'contact' and key = p_key;
  return n;
end;
$$;

-- Tags ---------------------------------------------------------------------------------------------------------------

create table if not exists public.tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index if not exists tags_name on public.tags (workspace_id, lower(name));
alter table public.tags enable row level security;
drop policy if exists "members read" on public.tags;
create policy "members read" on public.tags for select using (is_member(workspace_id));
revoke all on public.tags from anon;
revoke insert, update, delete on public.tags from authenticated;

create table if not exists public.contact_tags (
  contact_id uuid not null references public.contacts (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  added_at timestamptz not null default now(),
  source text not null default 'manual' check (length(source) between 1 and 40),
  primary key (contact_id, tag_id)
);
create index if not exists contact_tags_tag on public.contact_tags (tag_id);
create index if not exists contact_tags_ws on public.contact_tags (workspace_id);
alter table public.contact_tags enable row level security;
drop policy if exists "members read" on public.contact_tags;
create policy "members read" on public.contact_tags for select using (is_member(workspace_id));
revoke all on public.contact_tags from anon;
revoke insert, update, delete on public.contact_tags from authenticated;

-- Tag people by tag names, making the tags that don't exist yet. Returns how many tags were added.
create or replace function public.contacts_tag_names(p_ws uuid, p_contacts uuid[], p_names text[], p_source text) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
  names text[] := array(select distinct on (lower(left(btrim(x), 60))) left(btrim(x), 60) from unnest(coalesce(p_names, '{}')) x where btrim(x) <> '' limit 50);
begin
  if cardinality(names) = 0 or cardinality(coalesce(p_contacts, '{}')) = 0 then return 0; end if;
  insert into tags (workspace_id, name) select p_ws, x from unnest(names) x on conflict (workspace_id, lower(name)) do nothing;
  insert into contact_tags (contact_id, tag_id, workspace_id, source)
  select c.id, t.id, p_ws, left(coalesce(nullif(p_source, ''), 'manual'), 40)
  from contacts c join tags t on t.workspace_id = p_ws and lower(t.name) = any(array(select lower(x) from unnest(names) x))
  where c.id = any(p_contacts) and c.workspace_id = p_ws
  on conflict (contact_id, tag_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- The tags already in contacts.fields.tags.
insert into tags (workspace_id, name)
select distinct on (c.workspace_id, lower(left(btrim(t), 60))) c.workspace_id, left(btrim(t), 60)
from contacts c, jsonb_array_elements_text(c.fields->'tags') t
where jsonb_typeof(c.fields->'tags') = 'array' and btrim(t) <> '' and c.deleted_at is null
on conflict (workspace_id, lower(name)) do nothing;
insert into contact_tags (contact_id, tag_id, workspace_id, source)
select c.id, g.id, c.workspace_id, 'move'
from contacts c, jsonb_array_elements_text(c.fields->'tags') t, tags g
where jsonb_typeof(c.fields->'tags') = 'array' and c.deleted_at is null and g.workspace_id = c.workspace_id and lower(g.name) = lower(left(btrim(t), 60))
on conflict (contact_id, tag_id) do nothing;

-- Tags written to contacts.fields.tags later (moves) are copied too.
create or replace function public.contact_fields_tags() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(new.fields->'tags') = 'array' then
    perform contacts_tag_names(new.workspace_id, array[new.id], array(select jsonb_array_elements_text(new.fields->'tags')), 'move');
  end if;
  return new;
end;
$$;
drop trigger if exists contacts_fields_tags_new on public.contacts;
create trigger contacts_fields_tags_new after insert on public.contacts
for each row when (new.fields ? 'tags') execute function public.contact_fields_tags();
drop trigger if exists contacts_fields_tags on public.contacts;
create trigger contacts_fields_tags after update of fields on public.contacts
for each row when (new.fields ? 'tags' and new.fields->'tags' is distinct from old.fields->'tags') execute function public.contact_fields_tags();

-- Every tag with how many people have it. Members.
create or replace function public.audience_tags(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'count', (select count(*) from contact_tags ct where ct.tag_id = t.id)) order by lower(t.name))
    from tags t where t.workspace_id = p_ws
  ), '[]'::jsonb);
end;
$$;

-- Make a tag (p_id null) or rename one. Returns its id. Members.
create or replace function public.audience_tag_save(p_ws uuid, p_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nm text := btrim(coalesce(p_name, ''));
  tid uuid;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if length(nm) not between 1 and 60 then raise exception 'Give the tag a name under 60 characters'; end if;
  if exists (select 1 from tags where workspace_id = p_ws and lower(name) = lower(nm) and id is distinct from p_id) then
    raise exception 'There''s a tag with that name. Merge into it instead.';
  end if;
  if p_id is null then
    insert into tags (workspace_id, name) values (p_ws, nm) returning id into tid;
    return tid;
  end if;
  update tags set name = nm where id = p_id and workspace_id = p_ws returning id into tid;
  if tid is null then raise exception 'Tag not found'; end if;
  return tid;
end;
$$;

-- Merge a tag into another: its people get the other tag, and it's deleted. Members.
create or replace function public.audience_tag_merge(p_ws uuid, p_from uuid, p_into uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_from = p_into then raise exception 'Pick another tag'; end if;
  if (select count(*) from tags where workspace_id = p_ws and id in (p_from, p_into)) <> 2 then raise exception 'Tag not found'; end if;
  insert into contact_tags (contact_id, tag_id, workspace_id, added_at, source)
  select contact_id, p_into, workspace_id, added_at, source from contact_tags where tag_id = p_from
  on conflict (contact_id, tag_id) do nothing;
  get diagnostics n = row_count;
  delete from tags where id = p_from;
  return n;
end;
$$;

create or replace function public.audience_tag_delete(p_ws uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  delete from tags where id = p_id and workspace_id = p_ws;
  if not found then raise exception 'Tag not found'; end if;
end;
$$;

-- Tag or untag people (bulk actions, the reader's panel). Returns how many changed. Members.
create or replace function public.contacts_tag(p_ws uuid, p_contacts uuid[], p_tag uuid, p_on boolean) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if not exists (select 1 from tags where id = p_tag and workspace_id = p_ws) then raise exception 'Tag not found'; end if;
  if cardinality(coalesce(p_contacts, '{}')) > 5000 then raise exception 'Tag up to 5,000 people at a time'; end if;
  if p_on then
    insert into contact_tags (contact_id, tag_id, workspace_id, source)
    select c.id, p_tag, p_ws, 'manual' from contacts c where c.id = any(p_contacts) and c.workspace_id = p_ws and c.deleted_at is null
    on conflict (contact_id, tag_id) do nothing;
  else
    delete from contact_tags where tag_id = p_tag and contact_id = any(p_contacts);
  end if;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- One person's tags. Members.
create or replace function public.contact_tag_list(p_contact uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by lower(t.name)), '[]'::jsonb)
  from contact_tags ct join tags t on t.id = ct.tag_id
  where ct.contact_id = p_contact and is_member(ct.workspace_id);
$$;

-- The reader's panel (201) with their tags.
create or replace function public.publication_reader(p_topic uuid, p_contact uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  s subscriptions;
  pending boolean;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  select * into s from subscriptions where topic_id = p_topic and contact_id = p_contact;
  pending := exists (select 1 from newsletter_unconfirmed_rows(p_topic) n where n.contact_id = p_contact);
  return publication_subscriber(p_topic, p_contact) || jsonb_build_object(
    'status', case when pending then 'pending' else reader_status(s.status, s.cold_at) end,
    'stars', case when s.status = 'subscribed' then reader_stars(s.last_engaged_at, s.at, reader_paid_now(p_topic, p_contact)) end,
    'last_engaged_at', s.last_engaged_at,
    'fields', (select fields - 'tags' from contacts where id = p_contact),
    'tags', contact_tag_list(p_contact));
end;
$$;

-- Segments -----------------------------------------------------------------------------------------------------------

alter table public.segments add column if not exists rule jsonb check (rule is null or jsonb_typeof(rule) = 'object');

-- One condition as SQL. p_c is the condition (checked here), p_ref the SQL that reads the same condition from the
-- rule passed as $2, so values never go into the query text. Raises on anything outside the whitelist.
create or replace function public.audience_rule_cond(p_c jsonb, p_ref text) returns text
language plpgsql immutable set search_path = public as $$
declare
  k text := p_c->>'kind';
  op text := coalesce(p_c->>'op', 'is');
  uuid_re text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v text := format('(%s->>''value'')', p_ref);
  topic text := format('(%s->>''topic'')::uuid', p_ref);
  fv text := format('(c.fields->>(%s->>''key''))', p_ref);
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
    if coalesce(p_c->>'email', '') !~ uuid_re then raise exception 'Pick a post'; end if;
    if op not in ('opened', 'clicked', 'not_opened', 'not_clicked') then raise exception 'Check the conditions'; end if;
    sub := format('c.id in (select m.contact_id from email_messages m where m.email_id = (%s->>''email'')::uuid and m.contact_id is not null and %s)', p_ref,
                  case when op in ('opened', 'not_opened') then opened else clicked end);
    neg := op like 'not_%';
  when 'recent' then
    if coalesce(p_c->>'days', '') !~ '^\d{1,3}$' or (p_c->>'days')::int not between 1 and 365 then raise exception 'Pick 1 to 365 days'; end if;
    if op not in ('opened', 'clicked', 'not_opened', 'not_clicked') then raise exception 'Check the conditions'; end if;
    if p_c ? 'topic' and coalesce(p_c->>'topic', '') !~ uuid_re then raise exception 'Pick a newsletter'; end if;
    sub := format('c.id in (select m.contact_id from email_messages m join emails e on e.id = m.email_id where e.kind = ''broadcast'' and e.topic_id is not null %s and m.contact_id is not null and %s >= now() - make_interval(days => (%s->>''days'')::int))',
                  case when p_c ? 'topic' then format('and e.topic_id = %s', topic) else '' end,
                  case when op in ('opened', 'not_opened') then 'case when not coalesce(m.bot_open, false) then m.first_open_at end' else 'm.first_click_at' end,
                  p_ref);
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
  else
    raise exception 'Check the conditions';
  end case;
  return case when neg then format('not coalesce((%s), false)', sub) else format('coalesce((%s), false)', sub) end;
end;
$$;

-- A whole rule as SQL over contacts c, reading values from $2 (the rule).
create or replace function public.audience_rule_where(p_rule jsonb) returns text
language plpgsql immutable set search_path = public as $$
declare
  groups jsonb := p_rule->'groups';
  g int;
  i int;
  grp jsonb;
  parts text[];
  ins text[] := '{}';
  outs text[] := '{}';
  total int := 0;
begin
  if jsonb_typeof(p_rule) <> 'object' or jsonb_typeof(groups) <> 'array' or jsonb_array_length(groups) = 0 then raise exception 'Add a condition'; end if;
  if jsonb_array_length(groups) > 10 then raise exception 'Use up to 10 groups'; end if;
  for g in 0 .. jsonb_array_length(groups) - 1 loop
    grp := groups->g;
    if jsonb_typeof(grp->'conds') <> 'array' or jsonb_array_length(grp->'conds') = 0 then raise exception 'Add a condition to each group'; end if;
    if coalesce(grp->>'match', 'all') not in ('all', 'any') then raise exception 'Check the conditions'; end if;
    parts := '{}';
    for i in 0 .. jsonb_array_length(grp->'conds') - 1 loop
      total := total + 1;
      if total > 50 then raise exception 'Use up to 50 conditions'; end if;
      parts := parts || audience_rule_cond(grp->'conds'->i, format('($2->''groups''->%s->''conds''->%s)', g, i));
    end loop;
    if coalesce((grp->>'exclude')::boolean, false) then
      outs := outs || ('(' || array_to_string(parts, case when grp->>'match' = 'any' then ' or ' else ' and ' end) || ')');
    else
      ins := ins || ('(' || array_to_string(parts, case when grp->>'match' = 'any' then ' or ' else ' and ' end) || ')');
    end if;
  end loop;
  return case when cardinality(ins) > 0 then '(' || array_to_string(ins, ' or ') || ')' else 'true' end
      || case when cardinality(outs) > 0 then ' and not (' || array_to_string(outs, ' or ') || ')' else '' end;
end;
$$;

-- The people a rule matches.
create or replace function public.audience_rule_ids(p_ws uuid, p_rule jsonb) returns setof uuid
language plpgsql stable security definer set search_path = public as $$
begin
  return query execute 'select c.id from contacts c where c.workspace_id = $1 and c.deleted_at is null and ' || audience_rule_where(p_rule)
    using p_ws, p_rule;
end;
$$;

-- The live count and the first people as a rule is built. Members.
create or replace function public.audience_rule_preview(p_ws uuid, p_rule jsonb, p_limit int default 20) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return (
    with ids as (select x from audience_rule_ids(p_ws, p_rule) x)
    select jsonb_build_object(
      'count', (select count(*) from ids),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'name', nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) order by c.created_at desc)
        from (select c.* from contacts c join ids on ids.x = c.id order by c.created_at desc limit least(greatest(coalesce(p_limit, 20), 1), 100)) c
      ), '[]'::jsonb))
  );
end;
$$;

-- Saved segments with their counts. Members.
create or replace function public.audience_segments(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'rule', s.rule, 'updated_at', s.updated_at,
                     'count', (select count(*) from audience_rule_ids(p_ws, s.rule))) order by lower(s.name))
    from segments s where s.workspace_id = p_ws and s.rule is not null
  ), '[]'::jsonb);
end;
$$;

create or replace function public.audience_segment_save(p_ws uuid, p_id uuid, p_name text, p_rule jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nm text := btrim(coalesce(p_name, ''));
  sid uuid;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if length(nm) not between 1 and 120 then raise exception 'Give the segment a name'; end if;
  perform audience_rule_where(p_rule);
  if p_id is null then
    if (select count(*) from segments where workspace_id = p_ws and rule is not null) >= 200 then raise exception 'You have 200 segments, the most there can be'; end if;
    insert into segments (workspace_id, name, rule, created_by) values (p_ws, nm, p_rule, auth.uid()) returning id into sid;
    return sid;
  end if;
  update segments set name = nm, rule = p_rule, updated_at = now() where id = p_id and workspace_id = p_ws and rule is not null returning id into sid;
  if sid is null then raise exception 'Segment not found'; end if;
  return sid;
end;
$$;

create or replace function public.audience_segment_delete(p_ws uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  delete from segments where id = p_id and workspace_id = p_ws and rule is not null;
  if not found then raise exception 'Segment not found'; end if;
end;
$$;

-- A saved segment's people. Service.
create or replace function public.segment_contacts(p_ws uuid, p_segment uuid) returns setof uuid
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb := (select rule from segments where id = p_segment and workspace_id = p_ws);
begin
  if r is null then raise exception 'Segment not found'; end if;
  return query select x from audience_rule_ids(p_ws, r) x;
end;
$$;

-- Posts to some readers ----------------------------------------------------------------------------------------------

-- Of p_ids, the readers a post's filter keeps: in any picked tag or segment, within the stars, and not cold when the
-- newsletter skips cold readers. Null when nothing narrows it.
create or replace function public.reader_filter_keep(p_ws uuid, p_topic uuid, p_ids uuid[], p_filter jsonb) returns uuid[]
language plpgsql stable security definer set search_path = public as $$
declare
  f jsonb := coalesce(p_filter, '{}');
  uuid_re text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  tag_ids uuid[];
  seg_ids uuid[];
  lo int := greatest(coalesce(nullif(f->>'stars_min', '')::int, 1), 1);
  hi int := least(coalesce(nullif(f->>'stars_max', '')::int, 5), 5);
  skip boolean := coalesce((select skip_cold from publications where topic_id = p_topic), false);
  keep uuid[] := coalesce(p_ids, '{}');
begin
  if jsonb_typeof(f) <> 'object' then raise exception 'Check who gets it'; end if;
  tag_ids := array(select t.id from tags t where t.workspace_id = p_ws and t.id::text in (
    select x from jsonb_array_elements_text(case when jsonb_typeof(f->'tags') = 'array' then f->'tags' else '[]' end) x where x ~ uuid_re));
  seg_ids := array(select s.id from segments s where s.workspace_id = p_ws and s.rule is not null and s.id::text in (
    select x from jsonb_array_elements_text(case when jsonb_typeof(f->'segments') = 'array' then f->'segments' else '[]' end) x where x ~ uuid_re));
  if jsonb_array_length(case when jsonb_typeof(f->'tags') = 'array' then f->'tags' else '[]' end) > cardinality(tag_ids)
     or jsonb_array_length(case when jsonb_typeof(f->'segments') = 'array' then f->'segments' else '[]' end) > cardinality(seg_ids) then
    raise exception 'A tag or segment was deleted. Pick again.';
  end if;
  if lo > hi then raise exception 'Check the stars'; end if;
  if cardinality(tag_ids) = 0 and cardinality(seg_ids) = 0 and lo = 1 and hi = 5 and not skip then return null; end if;
  if cardinality(tag_ids) > 0 or cardinality(seg_ids) > 0 then
    keep := array(
      select k from unnest(keep) k
      where k in (select ct.contact_id from contact_tags ct where ct.tag_id = any(tag_ids))
         or k in (select x from unnest(seg_ids) sg, lateral audience_rule_ids(p_ws, (select rule from segments where id = sg)) x));
  end if;
  if lo > 1 or hi < 5 then
    keep := array(select k from unnest(keep) k where k in (select r.contact_id from reader_star_rows r where r.topic_id = p_topic and r.stars between lo and hi));
  end if;
  if skip then
    keep := array(select k from unnest(keep) k where k not in (
      select s.contact_id from subscriptions s where s.topic_id = p_topic and s.status = 'subscribed' and s.cold_at is not null));
  end if;
  return keep;
end;
$$;

-- Send a post (the publish route): email_campaign_send, then the readers the filter leaves out are dropped in the
-- same transaction. Nobody left raises, which undoes the send. Service.
create or replace function public.newsletter_post_send(p_ws uuid, p_user uuid, p_email uuid, p_values jsonb, p_filter jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb;
  topic uuid := nullif(p_values->>'topic_id', '')::uuid;
  keep uuid[];
  dropped int;
  left_n int;
begin
  r := email_campaign_send(p_ws, p_user, p_email, p_values);
  if coalesce((r->>'already')::boolean, false) or topic is null then return r; end if;
  keep := reader_filter_keep(p_ws, topic, array(select contact_id from email_messages where email_id = p_email and contact_id is not null), p_filter);
  if keep is null then return r; end if;
  delete from email_messages m where m.email_id = p_email and m.status = 'queued'
    and (m.contact_id is null or m.contact_id not in (select unnest(keep)));
  get diagnostics dropped = row_count;
  select count(*) into left_n from email_messages where email_id = p_email;
  if left_n = 0 then raise exception 'Nobody matches who you picked'; end if;
  return r || jsonb_build_object('queued', left_n, 'left_out', dropped);
end;
$$;

-- How many readers a post would go to, with the filter. Members.
create or replace function public.newsletter_post_count(p_topic uuid, p_audience text, p_filter jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  l uuid;
  ids uuid[];
  keep uuid[];
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  l := case when p_audience = 'paid' then p.paid_list_id else p.list_id end;
  ids := array(select a.id from campaign_audience(p.workspace_id, array[l], false) a where l is not null);
  keep := reader_filter_keep(p.workspace_id, p_topic, ids, p_filter);
  return jsonb_build_object('all', cardinality(ids), 'count', coalesce(cardinality(keep), cardinality(ids)));
end;
$$;

-- Imports ------------------------------------------------------------------------------------------------------------

alter table public.contact_files add column if not exists tags text[] not null default '{}' check (cardinality(tags) <= 20);
alter table public.contact_files add column if not exists topic_id uuid references public.topics (id) on delete set null;
alter table public.contact_files add column if not exists clear jsonb check (clear is null or jsonb_typeof(clear) = 'object');

-- Blank cells clear fields: for each row, the picked columns it left blank are cleared on the person. p_clear is
-- { cols: [first_name, last_name, phone, title, country], custom: [field keys] }. Returns how many people changed.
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
    country = case when 'country' = any(cols) and nullif(btrim(r->>'country'), '') is null then null else c.country end,
    fields = c.fields - array(select k from unnest(custom) k where nullif(btrim(r->'fields'->>k), '') is null),
    updated_at = now()
  from jsonb_array_elements(p_rows) r
  where c.workspace_id = p_ws and c.deleted_at is null and c.email_clean = lower(btrim(r->>'email_clean'));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- A big import with tags, a newsletter to add people to, and blank cells that clear. Checks like 196's, then keeps
-- the extras in the same transaction, before the job can read the import.
create or replace function public.contact_file_start(p_ws uuid, p_id uuid, p_list uuid, p_file_name text, p_size bigint,
  p_parts int, p_head jsonb, p_fields jsonb, p_consent boolean, p_tags text[], p_topic uuid, p_clear jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  tg text[] := array(select distinct left(btrim(x), 60) from unnest(coalesce(p_tags, '{}')) x where btrim(x) <> '' limit 20);
begin
  if p_topic is not null then
    if not exists (select 1 from publications where topic_id = p_topic and workspace_id = p_ws) then raise exception 'Newsletter not found'; end if;
    if not coalesce(p_consent, false) then raise exception 'Tick that they agreed to get email before adding them to a newsletter.'; end if;
  end if;
  perform contact_file_start(p_ws, p_id, p_list, p_file_name, p_size, p_parts, p_head, p_fields, p_consent);
  update contact_files set tags = tg, topic_id = p_topic, clear = case when jsonb_typeof(p_clear) = 'object' then p_clear end where id = p_id;
  return p_id;
end;
$$;

-- 196's batch, plus the import's tags, newsletter and blank cells.
create or replace function public.contact_file_apply(p_id uuid, p_from int, p_to int, p_bytes bigint, p_rows jsonb, p_counts jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f contact_files;
  up jsonb := '{}';
  ids uuid[] := '{}';
  k text;
  merged jsonb := '{}';
  joined int := 0;
begin
  select * into f from contact_files where id = p_id for update;
  if f.id is null or f.status not in ('queued', 'running') then
    return jsonb_build_object('applied', false, 'rows_done', coalesce(f.rows_done, 0), 'over', true);
  end if;
  if f.rows_done <> p_from then return jsonb_build_object('applied', false, 'rows_done', f.rows_done); end if;
  if p_to < p_from or p_to > 1000000 then raise exception 'Bad batch'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'Bad batch'; end if;
  if jsonb_array_length(p_rows) > 0 then
    up := contacts_upsert(f.workspace_id, 'import',
      case when f.consent then (select jsonb_agg(r || '{"basis":"opt_in"}'::jsonb) from jsonb_array_elements(p_rows) r) else p_rows end);
    select coalesce(array_agg(x::uuid), '{}') into ids from jsonb_array_elements_text(coalesce(up->'ids', '[]')) x where x is not null;
    if f.list_id is not null and cardinality(ids) > 0 then
      insert into list_members (list_id, contact_id, workspace_id)
      select f.list_id, c, f.workspace_id from unnest(ids) c
      on conflict (list_id, contact_id) do nothing;
    end if;
    if f.clear is not null then perform contacts_blank_clear(f.workspace_id, p_rows, f.clear); end if;
    if cardinality(f.tags) > 0 and cardinality(ids) > 0 then perform contacts_tag_names(f.workspace_id, ids, f.tags, 'import'); end if;
    if f.topic_id is not null and f.consent and cardinality(ids) > 0 then
      select count(*) into joined from unnest(ids) c where newsletter_join(f.topic_id, c, 'import');
    end if;
  end if;
  foreach k in array array['skipped', 'disposable', 'shared', 'dead', 'fixed'] loop
    merged := merged || jsonb_build_object(k, coalesce((f.counts->>k)::int, 0) + greatest(coalesce((p_counts->>k)::int, 0), 0));
  end loop;
  merged := merged || jsonb_build_object(
    'added', coalesce((f.counts->>'added')::int, 0) + cardinality(ids),
    'created', coalesce((f.counts->>'created')::int, 0) + coalesce((up->>'created')::int, 0))
    || case when f.topic_id is not null then jsonb_build_object('joined', coalesce((f.counts->>'joined')::int, 0) + joined) else '{}'::jsonb end;
  update contact_files set status = 'running', rows_done = p_to, bytes_done = greatest(bytes_done, least(coalesce(p_bytes, 0), size)),
    counts = merged where id = p_id;
  return jsonb_build_object('applied', true, 'rows_done', p_to);
end;
$$;

-- Exports ------------------------------------------------------------------------------------------------------------

create table if not exists public.reader_exports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  topic_id uuid references public.topics (id) on delete cascade,
  segment_id uuid references public.segments (id) on delete cascade,
  status_filter text not null default 'active',
  state text not null default 'queued' check (state in ('queued', 'running', 'done', 'failed')),
  rows int not null default 0,
  path text check (length(path) <= 300),
  error text check (length(error) <= 500),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  expires_at timestamptz,
  mailed_at timestamptz
);
create index if not exists reader_exports_ws on public.reader_exports (workspace_id, created_at desc);
alter table public.reader_exports enable row level security;
drop policy if exists "members read" on public.reader_exports;
create policy "members read" on public.reader_exports for select using (is_member(workspace_id));
revoke all on public.reader_exports from anon;
revoke insert, update, delete on public.reader_exports from authenticated;
insert into storage.buckets (id, name, public) values ('exports', 'exports', false) on conflict (id) do nothing;

-- Rows to export, by contact id after p_after: a newsletter's readers by status, or a segment's people, or both.
create or replace function public.reader_export_query(p_ws uuid, p_topic uuid, p_segment uuid, p_status text, p_after uuid, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  st text := coalesce(nullif(p_status, ''), 'active');
  seg jsonb := case when p_segment is not null then (select rule from segments where id = p_segment and workspace_id = p_ws) end;
begin
  if p_segment is not null and seg is null then raise exception 'Segment not found'; end if;
  if p_topic is not null and not exists (select 1 from publications where topic_id = p_topic and workspace_id = p_ws) then raise exception 'Newsletter not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'email', x.email, 'name', x.name, 'status', x.status, 'stars', x.stars, 'joined', x.joined,
                     'source', x.source, 'tags', x.tags, 'fields', x.fields) order by x.id)
    from (
      select c.id, c.email, nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '') name,
             case when p_topic is not null then reader_status(s.status, s.cold_at) end status,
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
      order by c.id
      limit least(greatest(coalesce(p_limit, 1000), 1), 5000)
    ) x
  ), '[]'::jsonb);
end;
$$;

-- Small exports download at once (up to 5,000 rows). Members.
create or replace function public.reader_export_rows(p_ws uuid, p_topic uuid, p_segment uuid, p_status text, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return jsonb_build_object('rows', reader_export_query(p_ws, p_topic, p_segment, p_status, null, least(coalesce(p_limit, 5000), 5000)),
    'fields', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'label', label) order by position, created_at) from fields where workspace_id = p_ws and object = 'contact'), '[]'::jsonb));
end;
$$;

-- A big export: queued for the reader_export job, which emails the link to whoever asked. Members.
create or replace function public.reader_export_start(p_ws uuid, p_topic uuid, p_segment uuid, p_status text) returns uuid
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
  if (select count(*) from reader_exports where workspace_id = p_ws and state in ('queued', 'running')) >= 3 then
    raise exception 'Three exports are running. Wait for one to finish.';
  end if;
  insert into reader_exports (workspace_id, topic_id, segment_id, status_filter, created_by)
  values (p_ws, p_topic, p_segment, coalesce(nullif(p_status, ''), 'active'), auth.uid()) returning id into eid;
  perform enqueue_job(p_ws, 'reader_export', eid::text, jsonb_build_object('export', eid, 'lane', 'bulk'), 0, 5);
  return eid;
end;
$$;

-- What the job reads: the export, who asked (their email) and the workspace's field names. Service.
create or replace function public.reader_export_get(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', x.id, 'workspace_id', x.workspace_id, 'topic_id', x.topic_id, 'segment_id', x.segment_id, 'status_filter', x.status_filter,
    'state', x.state, 'path', x.path, 'rows', x.rows, 'mailed_at', x.mailed_at, 'to', (select lower(u.email) from auth.users u join workspace_members m on m.user_id = u.id and m.workspace_id = x.workspace_id where u.id = x.created_by),
    'workspace', (select name from workspaces where id = x.workspace_id),
    'what', coalesce((select name from topics where id = x.topic_id), (select name from segments where id = x.segment_id), 'Audience'),
    'fields', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'label', label) order by position, created_at) from fields where workspace_id = x.workspace_id and object = 'contact'), '[]'::jsonb))
  from reader_exports x where x.id = p_id;
$$;

create or replace function public.reader_export_page(p_id uuid, p_after uuid, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  x reader_exports;
begin
  select * into x from reader_exports where id = p_id;
  if x.id is null then raise exception 'Export not found'; end if;
  return reader_export_query(x.workspace_id, x.topic_id, x.segment_id, x.status_filter, p_after, p_limit);
end;
$$;

-- Done (with where the file is and when its link stops working) or failed. Service.
create or replace function public.reader_export_finish(p_id uuid, p_path text, p_rows int, p_error text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update reader_exports set state = case when p_error is null then 'done' else 'failed' end, path = left(p_path, 300), rows = coalesce(p_rows, 0),
    error = left(p_error, 500), finished_at = now(), expires_at = case when p_error is null then now() + interval '5 days' end
  where id = p_id and state in ('queued', 'running');
  return found;
end;
$$;

-- The link went out: a retry never sends it twice. Service.
create or replace function public.reader_export_mailed(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update reader_exports set mailed_at = now() where id = p_id and mailed_at is null;
  return found;
end;
$$;

create or replace function public.reader_export_running(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update reader_exports set state = 'running' where id = p_id and state = 'queued';
  return exists (select 1 from reader_exports where id = p_id and state = 'running');
end;
$$;

-- Grants -------------------------------------------------------------------------------------------------------------

do $$
declare
  fn text;
begin
  foreach fn in array array['contacts_tag_names(uuid, uuid[], text[], text)', 'contact_fields_tags()', 'audience_rule_ids(uuid, jsonb)',
    'segment_contacts(uuid, uuid)', 'reader_filter_keep(uuid, uuid, uuid[], jsonb)', 'newsletter_post_send(uuid, uuid, uuid, jsonb, jsonb)',
    'contacts_blank_clear(uuid, jsonb, jsonb)', 'contact_file_apply(uuid, int, int, bigint, jsonb, jsonb)', 'reader_export_query(uuid, uuid, uuid, text, uuid, int)',
    'reader_export_get(uuid)', 'reader_export_page(uuid, uuid, int)', 'reader_export_finish(uuid, text, int, text)', 'reader_export_running(uuid)', 'reader_export_mailed(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', fn);
  end loop;
  foreach fn in array array['contacts_tag_names(uuid, uuid[], text[], text)', 'audience_rule_ids(uuid, jsonb)', 'segment_contacts(uuid, uuid)',
    'reader_filter_keep(uuid, uuid, uuid[], jsonb)', 'newsletter_post_send(uuid, uuid, uuid, jsonb, jsonb)', 'contacts_blank_clear(uuid, jsonb, jsonb)',
    'contact_file_apply(uuid, int, int, bigint, jsonb, jsonb)', 'reader_export_query(uuid, uuid, uuid, text, uuid, int)', 'reader_export_get(uuid)',
    'reader_export_page(uuid, uuid, int)', 'reader_export_finish(uuid, text, int, text)', 'reader_export_running(uuid)', 'reader_export_mailed(uuid)'] loop
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
  foreach fn in array array['audience_fields(uuid)', 'audience_field_save(uuid, text, text, text, jsonb)', 'audience_field_delete(uuid, text, int)',
    'audience_tags(uuid)', 'audience_tag_save(uuid, uuid, text)', 'audience_tag_merge(uuid, uuid, uuid)', 'audience_tag_delete(uuid, uuid)',
    'contacts_tag(uuid, uuid[], uuid, boolean)', 'contact_tag_list(uuid)', 'publication_reader(uuid, uuid)', 'audience_rule_preview(uuid, jsonb, int)',
    'audience_segments(uuid)', 'audience_segment_save(uuid, uuid, text, jsonb)', 'audience_segment_delete(uuid, uuid)',
    'newsletter_post_count(uuid, text, jsonb)', 'contact_file_start(uuid, uuid, uuid, text, bigint, int, jsonb, jsonb, boolean, text[], uuid, jsonb)',
    'reader_export_rows(uuid, uuid, uuid, text, int)', 'reader_export_start(uuid, uuid, uuid, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated, service_role', fn);
  end loop;
end $$;
revoke execute on function public.audience_rule_cond(jsonb, text) from public, anon, authenticated;
revoke execute on function public.audience_rule_where(jsonb) from public, anon, authenticated;
grant execute on function public.audience_rule_cond(jsonb, text) to service_role;
grant execute on function public.audience_rule_where(jsonb) to service_role;

notify pgrst, 'reload schema';
