-- 264: Audiences and data sources. Safe to run twice, and safe while the last app version still runs.
-- Repairs here only ever add opt-outs.
--   email_block_clean        also drops invisible characters, as cleanEmail does now
--   move_apply, app_intake   people are matched by the cleaned address, so an unsubscribe in Mailchimp, Kit, beehiiv or
--                            Shopify reaches the person; an app event is applied once
--   contacts_merge_server    an opt-out on either side wins
--   campaign_rule_check, audience_field_delete
--                            a filter on a deleted field stops the send, and a field in use can't be deleted
--   audience_tag_merge       segments and drafts follow the merged tag
--   contact_file_apply, contact_file_finish, contact_import_log.unread
--                            counts the values an import couldn't read
--   contact_dupes_find       a phone or name many people share isn't a sign of duplicates
--   list_check_clean         any number of invalid addresses
--   source_ran               a failing sync keeps trying, up to an hour apart; only a refused sign-in stops it
--   source_links_put, source_links_person
--                            several Salesforce Accounts can be one company
--   source_links_get, source_links_by_email
--                            say when the person was deleted here, and which record a person is linked to
--   source_refresh_claim     one job renews a sign-in at a time

-- Consent -----------------------------------------------------------------------------------------------------------

-- The address a contact is matched by: the same rules as cleanEmail (src/lib/email/address.ts), without punycode.
create or replace function public.email_block_clean(p_email text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select case when l.local = '' then e.v else l.local || '@' || d.domain end
  from (select lower(btrim(regexp_replace(coalesce(p_email, ''),
    '[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFFB]', '', 'g'))) v) e,
  lateral (select case split_part(e.v, '@', 2) when 'googlemail.com' then 'gmail.com' when 'me.com' then 'icloud.com' when 'mac.com' then 'icloud.com'
                       when 'protonmail.com' then 'proton.me' else split_part(e.v, '@', 2) end domain) d,
  lateral (select case when d.domain in ('yahoo.com', 'yahoo.co.uk', 'yahoo.co.jp', 'ymail.com', 'rocketmail.com') then split_part(e.v, '@', 1)
                       else split_part(split_part(e.v, '@', 1), '+', 1) end part) p,
  lateral (select case when d.domain = 'gmail.com' then replace(p.part, '.', '') else p.part end local) l
$function$;


create or replace function public.move_apply(p_move uuid, p_rows jsonb, p_issues jsonb, p_cursor text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m moves;
  i int;
  pk jsonb;
  ws uuid;
  pub publications;
  people int;
  supp int := 0;
  issues int := 0;
  joined int := 0;
  pos int;
  more boolean;
begin
  select * into m from moves where id = p_move for update;
  if m.id is null or m.status <> 'running' then return jsonb_build_object('more', false); end if;
  ws := m.workspace_id;
  select ord - 1 into i from jsonb_array_elements(m.picks) with ordinality q(v, ord) where not coalesce((v->>'finished')::boolean, false) order by ord limit 1;
  if i is null then return jsonb_build_object('more', false); end if;
  pk := m.picks->i;
  -- An empty page can arrive as an empty array or as {} (how a driver sends []).
  if p_rows is null or p_rows = '{}'::jsonb then p_rows := '[]'; end if;
  if p_issues is null or p_issues = '{}'::jsonb then p_issues := '[]'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then raise exception 'Send up to 2,000 people at a time'; end if;
  if jsonb_typeof(coalesce(p_issues, '[]')) <> 'array' or jsonb_array_length(coalesce(p_issues, '[]')) > 100 then raise exception 'Send up to 100 issues at a time'; end if;
  perform set_config('claritia.quiet_join', 'on', true);

  create temp table if not exists _move (email text, shown text, first_name text, last_name text, status text, joined timestamptz, tags text[], fields jsonb, tags_only boolean, contact_id uuid) on commit drop;
  truncate _move;
  insert into _move (email, shown, first_name, last_name, status, joined, tags, fields, tags_only)
  select distinct on (k.email)
         k.email, lower(btrim(r->>'email')), left(nullif(btrim(r->>'first_name'), ''), 100), left(nullif(btrim(r->>'last_name'), ''), 100),
         case when r->>'status' in ('subscribed', 'unsubscribed', 'cleaned', 'complained') then r->>'status' else 'none' end,
         case when r->>'joined_at' ~ '^\d{4}-\d{2}-\d{2}T' then least((r->>'joined_at')::timestamptz, now()) end,
         array(select distinct left(btrim(t), 60) from jsonb_array_elements_text(case when jsonb_typeof(r->'tags') = 'array' then r->'tags' else '[]' end) t where btrim(t) <> '' limit 50),
         case when jsonb_typeof(r->'fields') = 'object' then (select coalesce(jsonb_object_agg(k, left(v, 500)), '{}') from jsonb_each_text(r->'fields') f(k, v) where k ~ '^[a-z0-9_]{1,40}$' and k <> 'tags') else '{}' end,
         coalesce((r->>'tags_only')::boolean, false)
  from jsonb_array_elements(p_rows) r, lateral (select coalesce(nullif(r->>'email_clean', ''), email_block_clean(r->>'email')) email) k
  where k.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(r->>'email') <= 254
  -- One row a person: a leaving status wins over subscribed, so a duplicate can't undo it.
  order by k.email, coalesce((r->>'tags_only')::boolean, false), case r->>'status' when 'complained' then 0 when 'unsubscribed' then 1 when 'cleaned' then 2 when 'none' then 3 else 4 end;

  -- People who left, first: suppressed before anyone is saved. The address they're matched by, and the one the tool has.
  supp := suppress(ws, m.tool, coalesce((select jsonb_agg(jsonb_build_object('email_clean', email, 'reason', status)) from _move
                                         where not tags_only and status in ('unsubscribed', 'cleaned', 'complained')), '[]'), m.import_id);
  perform suppress(ws, m.tool, coalesce((select jsonb_agg(jsonb_build_object('email_clean', lower(btrim(r->>'email')), 'reason', r->>'status')) from jsonb_array_elements(p_rows) r
                                         where not coalesce((r->>'tags_only')::boolean, false) and r->>'status' in ('unsubscribed', 'cleaned', 'complained')
                                           and lower(btrim(r->>'email')) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(r->>'email') <= 254), '[]'), m.import_id);

  if exists (select 1 from _move where not tags_only) then
    perform contacts_upsert(ws, m.tool, (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'email', shown, 'email_clean', email, 'first_name', first_name, 'last_name', last_name, 'fields', fields,
      'basis', case when status = 'subscribed' then 'opt_in' end))) from _move where not tags_only), m.import_id);
  end if;
  update _move v set contact_id = c.id from contacts c where c.workspace_id = ws and c.email_clean = v.email and c.deleted_at is null;
  select count(*) into people from _move where not tags_only and contact_id is not null;

  -- Their sign-up date, when this move made them.
  update contacts c set created_at = v.joined from _move v
  where c.id = v.contact_id and v.joined is not null and c.import_id = m.import_id and v.joined < c.created_at;
  update consents k set at = v.joined from _move v
  where k.contact_id = v.contact_id and k.import_id = m.import_id and v.joined is not null and v.joined < k.at;

  update contacts c set fields = jsonb_set(coalesce(c.fields, '{}'), '{tags}', to_jsonb(array(
           select distinct t from unnest(coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(c.fields->'tags') = 'array' then c.fields->'tags' else '[]' end)), '{}') || v.tags) t order by t limit 100)))
  from _move v where c.id = v.contact_id and cardinality(v.tags) > 0;

  -- Joining: subscribed and not suppressed (here or before this move).
  if pk->>'kind' = 'newsletter' then
    select * into pub from publications where topic_id = (pk->>'topic_id')::uuid and workspace_id = ws;
    if pub.topic_id is not null then
      select count(*) filter (where newsletter_join(pub.topic_id, v.contact_id, m.tool)) into joined from _move v
      where not v.tags_only and v.status = 'subscribed' and v.contact_id is not null
        and not exists (select 1 from suppressions x where x.workspace_id = ws and x.email_clean = v.email);
      update subscriptions u set at = v.joined from _move v
      where u.contact_id = v.contact_id and u.topic_id = pub.topic_id and v.joined is not null and v.joined < u.at;
      select coalesce(max(group_position) + 1, 0) into pos from emails where group_id = pub.group_id;
      with ins as (
        insert into emails (workspace_id, name, kind, subject, preheader, html, text, status, group_id, group_position, topic_id, imported_at, import_key)
        select ws, left(btrim(x->>'subject'), 200), 'broadcast', left(btrim(x->>'subject'), 300), left(coalesce(x->>'preheader', ''), 300), x->>'html', '', 'sent',
               pub.group_id, pos + (o - 1)::int, pub.topic_id, least((x->>'at')::timestamptz, now()), m.tool || ':' || left(x->>'id', 100)
        from jsonb_array_elements(coalesce(p_issues, '[]')) with ordinality q(x, o)
        where btrim(coalesce(x->>'subject', '')) <> '' and coalesce(x->>'html', '') <> '' and length(x->>'html') <= 500000
          and x->>'at' ~ '^\d{4}-\d{2}-\d{2}T' and coalesce(x->>'id', '') <> ''
        on conflict (workspace_id, import_key) where import_key is not null do nothing
        returning 1)
      select count(*) into issues from ins;
    end if;
  else
    with ins as (
      insert into list_members (list_id, contact_id, workspace_id, added_at)
      select (pk->>'list_id')::uuid, v.contact_id, ws, coalesce(v.joined, now()) from _move v
      where not v.tags_only and v.status = 'subscribed' and v.contact_id is not null
        and exists (select 1 from lists l where l.id = (pk->>'list_id')::uuid and l.workspace_id = ws)
        and not exists (select 1 from suppressions x where x.workspace_id = ws and x.email_clean = v.email)
      on conflict (list_id, contact_id) do nothing
      returning 1)
    select count(*) into joined from ins;
  end if;

  pk := pk || jsonb_build_object('done', coalesce((pk->>'done')::int, 0) + people, 'cursor', p_cursor, 'finished', p_cursor is null);
  m.picks := jsonb_set(m.picks, array[i::text], pk);
  more := exists (select 1 from jsonb_array_elements(m.picks) q where not coalesce((q->>'finished')::boolean, false));
  update moves set
    picks = m.picks,
    step = step + 1,
    counts = jsonb_build_object(
      'people', coalesce((counts->>'people')::int, 0) + people,
      'joined', coalesce((counts->>'joined')::int, 0) + joined,
      'suppressed', coalesce((counts->>'suppressed')::int, 0) + supp,
      'issues', coalesce((counts->>'issues')::int, 0) + issues),
    status = case when more then 'running' else 'done' end,
    finished_at = case when more then null else now() end
  where id = p_move;
  if more then
    perform enqueue_job(ws, 'move_page', p_move::text || ':' || (m.step + 1), jsonb_build_object('move_id', p_move), 0, 5);
  else
    update imports set status = 'done', finished_at = now() where id = m.import_id and status = 'running';
  end if;
  return jsonb_build_object('more', more, 'people', people, 'joined', joined, 'suppressed', supp, 'issues', issues);
end;
$function$;

create or replace function public.app_intake(p_source uuid, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s record;
  lid uuid;
  r jsonb;
  em text;
  basis text;
  res jsonb;
  cid uuid;
  quiet boolean;
  saved int := 0;
  joined int := 0;
  events int := 0;
  k int;
begin
  select id, workspace_id, kind, settings into s from sources where id = p_source and status <> 'disconnected';
  if s.id is null then return jsonb_build_object('saved', 0); end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then raise exception 'Send up to 1,000 people at a time'; end if;
  -- The list picked, when it's still this workspace's and isn't a newsletter's (those follow their subscribers).
  select l.id into lid from lists l
  where l.id = case when s.settings->>'list_id' ~ '^[0-9a-f-]{36}$' then (s.settings->>'list_id')::uuid end
    and l.workspace_id = s.workspace_id
    and not exists (select 1 from publications p where p.list_id = l.id);
  if to_regclass('partitions.contact_events_' || to_char(now(), 'YYYY_MM')) is null then
    perform contact_events_roll();
  end if;

  for r in select x from jsonb_array_elements(p_rows) x loop
    -- A row that names its event is applied once, however often its delivery is run.
    if r ? 'key' then
      insert into source_event_keys (source_id, key) values (s.id, 'app:' || left(r->>'key', 200)) on conflict do nothing;
      continue when not found;
    end if;
    em := coalesce(nullif(r->>'email_clean', ''), email_block_clean(r->>'email'));
    continue when em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(em) > 254;
    if coalesce((r->>'unsubscribed')::boolean, false) then
      insert into suppressions (workspace_id, email_clean, reason, source)
      select s.workspace_id, x, 'unsubscribed', s.kind from (select em x union select lower(btrim(r->>'email'))) a where length(x) <= 254
      on conflict (workspace_id, email_clean) do nothing;
    end if;
    basis := case when coalesce((r->>'marketing')::boolean, false) and not coalesce((r->>'unsubscribed')::boolean, false) then 'opt_in' end;
    res := contacts_upsert(s.workspace_id, s.kind, jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'email', btrim(r->>'email'), 'email_clean', em, 'first_name', r->>'first_name', 'last_name', r->>'last_name',
      'phone', r->>'phone', 'country', r->>'country', 'basis', basis))));
    cid := (res->'ids'->>0)::uuid;
    continue when cid is null;
    saved := saved + 1;
    quiet := coalesce((r->>'backfill')::boolean, false);
    if lid is not null then
      perform set_config('claritia.quiet_join', case when quiet then 'on' else '' end, true);
      insert into list_members (list_id, contact_id, workspace_id) values (lid, cid, s.workspace_id) on conflict do nothing;
      get diagnostics k = row_count;
      joined := joined + k;
      perform set_config('claritia.quiet_join', '', true);
    end if;
    if not quiet and coalesce(r->>'event', '') ~ '^[a-z][a-z0-9_.]{1,60}$' then
      insert into contact_events (workspace_id, contact_id, kind, data, source)
      values (s.workspace_id, cid, 'product.used', coalesce(r->'data', '{}') || jsonb_build_object('name', r->>'event'), s.kind);
      events := events + 1;
    end if;
    if not quiet and coalesce(r->>'checkout', '') <> '' then
      perform enqueue_job(s.workspace_id, 'app_checkout', 'checkout:' || s.id || ':' || left(r->>'checkout', 120),
        jsonb_build_object('source_id', s.id, 'contact_id', cid, 'token', left(r->>'checkout', 120), 'data', coalesce(r->'data', '{}')), 3600, 3);
    end if;
  end loop;
  return jsonb_build_object('saved', saved, 'joined', joined, 'events', events);
end;
$function$;

create or replace function public.contacts_merge_server(p_keep uuid, p_drop uuid, p_why text DEFAULT 'manual'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k contacts%rowtype;
  d contacts%rowtype;
  c record;
  r record;
  ch text;
  out_of text[];
begin
  select * into k from contacts where id = p_keep and deleted_at is null for update;
  select * into d from contacts where id = p_drop and deleted_at is null for update;
  if k.id is null or d.id is null or k.workspace_id <> d.workspace_id or k.id = d.id then
    raise exception 'Contact not found';
  end if;
  -- An opt-out of either person is the merged person's, whatever was recorded after it: they sign up again from their own link.
  out_of := array(select x.channel from (values ('email'), ('sms')) x(channel)
    where exists (select 1 from unnest(array[k.id, d.id]) p(id), lateral (
        select status from consents where contact_id = p.id and channel = x.channel order by at desc, id desc limit 1) last where last.status = 'withdrawn')
      or (x.channel = 'email' and exists (select 1 from suppressions s where s.workspace_id = k.workspace_id and s.email_clean in (k.email_clean, d.email_clean)
                                          and s.reason in ('unsubscribed', 'complained', 'manual'))));

  update contacts set
    first_name = coalesce(first_name, d.first_name), last_name = coalesce(last_name, d.last_name), title = coalesce(title, d.title),
    phone = coalesce(phone, d.phone), country = coalesce(country, d.country), region = coalesce(region, d.region),
    timezone = coalesce(timezone, d.timezone), lifecycle = coalesce(lifecycle, d.lifecycle), lead_status = coalesce(lead_status, d.lead_status),
    company_id = coalesce(company_id, d.company_id), owner_user_id = coalesce(owner_user_id, d.owner_user_id),
    owner_crm_id = coalesce(owner_crm_id, d.owner_crm_id), linkedin_url = coalesce(linkedin_url, d.linkedin_url),
    first_touch = coalesce(first_touch, d.first_touch),
    fields = d.fields || fields, field_sources = d.field_sources || field_sources, source_ids = d.source_ids || source_ids,
    updated_at = now()
  where id = k.id;

  -- Subscriptions: on a topic both have, the stricter state wins; the rest move.
  update subscriptions ks set status = ds.status, at = ds.at
  from subscriptions ds
  where ks.contact_id = k.id and ds.contact_id = d.id and ds.topic_id = ks.topic_id and ks.status = 'subscribed' and ds.status <> 'subscribed';
  delete from subscriptions ds where ds.contact_id = d.id and exists (select 1 from subscriptions ks where ks.contact_id = k.id and ks.topic_id = ds.topic_id);
  update subscriptions set contact_id = k.id where contact_id = d.id;

  -- Links to tools: one per tool per person.
  update source_links l set deleted_at = now(), updated_at = now()
  where l.local_id = d.id and l.object = 'contact' and l.deleted_at is null
    and exists (select 1 from source_links o where o.source_id = l.source_id and o.object = 'contact' and o.local_id = k.id and o.deleted_at is null);
  update source_links set local_id = k.id, updated_at = now() where local_id = d.id and object = 'contact';

  for c in select * from contact_columns() loop
    begin
      execute format('update %s set %I = $1 where %I = $2', c.tbl, c.col, c.col) using k.id, d.id;
    exception when unique_violation then
      -- Row by row: a row the kept person already has goes.
      for r in execute format('select tableoid, ctid from %s where %I = $1', c.tbl, c.col) using d.id loop
        begin
          execute format('update %s set %I = $1 where tableoid = $2 and ctid = $3', c.tbl, c.col) using k.id, r.tableoid, r.ctid;
        exception when unique_violation then
          execute format('delete from %s where tableoid = $1 and ctid = $2', c.tbl) using r.tableoid, r.ctid;
        end;
      end loop;
    end;
  end loop;

  if 'email' = any(out_of) and k.email_clean is not null then
    perform suppress(k.workspace_id, 'merge', jsonb_build_array(jsonb_build_object('email_clean', k.email_clean, 'reason', 'unsubscribed')));
  end if;
  foreach ch in array out_of loop
    insert into consents (workspace_id, contact_id, channel, basis, status, source, at)
    select k.workspace_id, k.id, ch, coalesce((select basis from consents where contact_id = k.id and channel = ch and basis <> 'none' order by at desc limit 1), 'opt_in'),
           'withdrawn', 'merge', clock_timestamp()
    where (select status from consents where contact_id = k.id and channel = ch order by at desc, id desc limit 1) is distinct from 'withdrawn';
  end loop;

  delete from contact_dupes where a = d.id or b = d.id;
  update contacts set deleted_at = now(), merged_into = k.id, updated_at = now() where id = d.id;
  if to_regclass('partitions.contact_events_' || to_char(now(), 'YYYY_MM')) is null then
    perform contact_events_roll();
  end if;
  insert into contact_events (workspace_id, contact_id, kind, data, source)
  values (k.workspace_id, k.id, 'contact.merged', jsonb_build_object('email', d.email, 'why', left(coalesce(p_why, 'manual'), 40)), 'merge');
end;
$function$;

create or replace function public.campaign_rule_check(p_ws uuid, p_rule jsonb)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c jsonb;
  gone text;
begin
  perform audience_rule_where(p_rule);
  for c in
    select x from jsonb_path_query(p_rule, '$.groups[*].conds[*]') x
    union all
    select y from jsonb_path_query(p_rule, '$.groups[*].conds[*]') x
      join segments s on x->>'kind' = 'segment' and s.id::text = x->>'segment' and s.workspace_id = p_ws
      cross join lateral jsonb_path_query(s.rule, '$.groups[*].conds[*]') y
  loop
    gone := case
      when c->>'kind' = 'list' and not exists (select 1 from lists where id = (c->>'list')::uuid and workspace_id = p_ws) then 'list'
      when c->>'kind' = 'segment' and not exists (select 1 from segments where id = (c->>'segment')::uuid and workspace_id = p_ws and rule is not null) then 'segment'
      -- A field some people still have counts, listed or not: a move from another tool keeps its own.
      when c->>'kind' = 'field' and not exists (select 1 from fields where workspace_id = p_ws and object = 'contact' and key = c->>'key')
        and not exists (select 1 from contacts where workspace_id = p_ws and deleted_at is null and fields ? (c->>'key')) then 'field'
      when c->>'kind' = 'tag' and not exists (select 1 from tags where id = (c->>'tag')::uuid and workspace_id = p_ws) then 'tag'
      when c->>'kind' = 'form' and c ? 'form' and not exists (select 1 from forms where id = (c->>'form')::uuid and workspace_id = p_ws) then 'form'
      when c->>'kind' = 'workflow' and not exists (select 1 from workflows where id = (c->>'workflow')::uuid and workspace_id = p_ws) then 'workflow'
      when c->>'kind' = 'post' and not exists (select 1 from emails where id = (c->>'email')::uuid and workspace_id = p_ws) then 'email'
    end;
    if gone is not null then raise exception 'The filter uses a deleted %. Edit the filter', gone; end if;
  end loop;
end;
$function$;

create or replace function public.audience_field_delete(p_ws uuid, p_key text, p_count integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n int;
  used text;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if not exists (select 1 from fields where workspace_id = p_ws and object = 'contact' and key = p_key) then raise exception 'Field not found'; end if;
  select string_agg(name, ', ') into used from (
    select name from (select name, rule from segments where workspace_id = p_ws and rule is not null
                      union all select name, setup->'rule' from emails where workspace_id = p_ws and kind = 'broadcast' and status = 'draft') u
    where jsonb_path_exists(rule, '$.groups[*].conds[*] ? (@.kind == "field" && @.key == $k)', jsonb_build_object('k', p_key))
    order by name limit 3) x;
  if used is not null then raise exception 'This field is used in: %. Remove it from those filters first', used; end if;
  select count(*) into n from contacts where workspace_id = p_ws and deleted_at is null and fields ? p_key
    and fields->p_key <> 'null'::jsonb and fields->p_key <> '""'::jsonb;
  if n > 0 and p_count is distinct from n then raise exception '% people have this field. Confirm again.', n; end if;
  update contacts set fields = fields - p_key, field_sources = field_sources - ('f.' || p_key) where workspace_id = p_ws and fields ? p_key;
  delete from fields where workspace_id = p_ws and object = 'contact' and key = p_key;
  return n;
end;
$function$;

-- Segments, imports and lists ---------------------------------------------------------------------------------------

create or replace function public.audience_tag_merge(p_ws uuid, p_from uuid, p_into uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- An id is the same text wherever a filter holds it.
  update segments set rule = replace(rule::text, p_from::text, p_into::text)::jsonb, updated_at = now()
  where workspace_id = p_ws and strpos(rule::text, p_from::text) > 0;
  update emails set setup = replace(setup::text, p_from::text, p_into::text)::jsonb
  where workspace_id = p_ws and kind = 'broadcast' and status = 'draft' and strpos(setup::text, p_from::text) > 0;
  delete from tags where id = p_from;
  return n;
end;
$function$;

create or replace function public.contact_file_apply(p_id uuid, p_from integer, p_to integer, p_bytes bigint, p_rows jsonb, p_counts jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  foreach k in array array['skipped', 'disposable', 'shared', 'dead', 'fixed', 'unread'] loop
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
$function$;

create or replace function public.contact_file_finish(p_id uuid, p_error text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  f contact_files;
  c jsonb;
begin
  select * into f from contact_files where id = p_id for update;
  if f.id is null or f.status in ('done', 'failed') then return false; end if;
  update contact_files set status = case when p_error is null then 'done' else 'failed' end, error = left(p_error, 500),
    bytes_done = case when p_error is null then size else bytes_done end, finished_at = now()
  where id = p_id;
  c := f.counts;
  insert into contact_import_log (workspace_id, list_id, list_name, file_name, rows_in, added, created, skipped, disposable,
    shared, dead, fixed, unread, consent, created_by)
  values (f.workspace_id, f.list_id, f.list_name, f.file_name, f.rows_done, coalesce((c->>'added')::int, 0),
    coalesce((c->>'created')::int, 0), coalesce((c->>'skipped')::int, 0), coalesce((c->>'disposable')::int, 0),
    coalesce((c->>'shared')::int, 0), coalesce((c->>'dead')::int, 0), coalesce((c->>'fixed')::int, 0), coalesce((c->>'unread')::int, 0), f.consent, f.created_by);
  return true;
end;
$function$;

create or replace function public.contact_dupes_find(p_ws uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n int;
begin
  -- Pairs from before the limit below, a part each night.
  delete from contact_dupes where ctid = any(array(
    select p.ctid from contact_dupes p join contacts c on c.id = p.a
    where p.workspace_id = p_ws and not p.dismissed and p.why = 'phone' and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') in (
      select regexp_replace(phone, '[^0-9]', '', 'g') from contacts where workspace_id = p_ws and deleted_at is null and phone is not null group by 1 having count(*) > 5)
    limit 200000));
  with people as (
    select id, regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') as digits, lower(btrim(first_name)) as f, lower(btrim(last_name)) as l, company_id
    from contacts where workspace_id = p_ws and deleted_at is null
  ),
  -- More than 5 people with one phone or one name share it (a switchboard, a test name): pairing them all says nothing.
  live as (
    select *, count(*) over (partition by digits) <= 5 as own_phone, count(*) over (partition by f, l, company_id) <= 5 as own_name from people
  ),
  pairs as (
    select x.id as a, y.id as b, 'phone' as why from live x join live y on y.digits = x.digits and x.id < y.id where length(x.digits) >= 7 and x.own_phone
    union all
    select x.id, y.id, 'name_company' from live x join live y on y.f = x.f and y.l = x.l and y.company_id = x.company_id and x.id < y.id
    where x.company_id is not null and x.f <> '' and x.l <> '' and x.own_name
  )
  insert into contact_dupes (workspace_id, a, b, why)
  select distinct on (a, b) p_ws, a, b, why from pairs order by a, b, why
  on conflict (a, b) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$function$;

create or replace function public.list_check_clean(p_ws uuid, p_check uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k list_checks;
  n int;
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can leave people out'; end if;
  select * into k from list_checks where id = p_check and workspace_id = p_ws for update;
  if k.id is null then raise exception 'Check not found'; end if;
  if k.status <> 'done' then raise exception 'The check is still running'; end if;
  if k.cleaned_at is not null then return k.cleaned; end if;
  -- suppress takes 10,000 at a time.
  select coalesce(sum(suppress(p_ws, 'list_check', b.part)), 0) into n from (
    select jsonb_agg(jsonb_build_object('email_clean', x.email_clean, 'reason', 'cleaned')) part from (
      select c.email_clean, row_number() over () r
      from list_members m join contacts c on c.id = m.contact_id
      where m.list_id = k.list_id and c.deleted_at is null and c.email_clean is not null and c.email_check = 'invalid'
        and not exists (select 1 from suppressions s where s.workspace_id = p_ws and s.email_clean = c.email_clean)) x
    group by (x.r - 1) / 10000) b;
  update list_checks set cleaned = coalesce(n, 0), cleaned_at = now() where id = p_check;
  insert into audit_log (workspace_id, actor, action, target, data) values (p_ws, auth.uid(), 'list.cleaned', k.list_id::text, jsonb_build_object('check', p_check, 'cleaned', coalesce(n, 0)));
  return coalesce(n, 0);
end;
$function$;

-- Salesforce ----------------------------------------------------------------------------------------------------------

create or replace function public.source_ran(p_id uuid, p_error text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update sources set
    last_run_at = now(),
    last_error = left(p_error, 1000),
    errors_in_row = case when p_error is null then 0 else errors_in_row + 1 end,
    status = case when status in ('paused', 'disconnected') then status when p_error is null then 'active' when errors_in_row + 1 >= 5 and p_error like 'Reconnect:%' then 'error' else status end,
    -- Each failure in a row doubles the wait, up to an hour. Only a refused sign-in needs a person.
    next_run_at = now() + case when p_error is null then make_interval(mins => coalesce((settings->>'every_min')::int, 60))
      else make_interval(mins => least(60, coalesce((settings->>'every_min')::int, 60) * (2 ^ least(errors_in_row + 1, 6))::int)) end
  where id = p_id;
end;
$function$;

create or replace function public.source_links_put(p_source uuid, p_object text, p_rows jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ws uuid := (select workspace_id from sources where id = p_source);
begin
  -- Another external record that held this local id lets go of it (a merge on the other side). A company keeps them all:
  -- two Accounts with one website are one company here.
  update source_links l set deleted_at = now(), updated_at = now()
  from jsonb_to_recordset(p_rows) r(external_id text, local_id uuid)
  where p_object <> 'company' and l.source_id = p_source and l.object = p_object and l.local_id = r.local_id and l.external_id <> r.external_id and l.deleted_at is null;
  insert into source_links (workspace_id, source_id, object, external_id, local_id, last_values)
  select distinct on (r.external_id) ws, p_source, p_object, r.external_id, r.local_id, r.values
  from jsonb_to_recordset(p_rows) r(external_id text, local_id uuid, values jsonb)
  where r.external_id is not null and r.local_id is not null
  on conflict (source_id, object, external_id) do update set local_id = excluded.local_id, last_values = excluded.last_values, deleted_at = null, updated_at = now();
end;
$function$;

create or replace function public.source_links_get(p_source uuid, p_object text, p_external text[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_object_agg(l.external_id, jsonb_build_object('local_id', l.local_id, 'values', l.last_values, 'deleted', l.deleted_at is not null,
    'blocked', l.blocked_at is not null, 'opt_in_due', l.opt_in_due,
    'email_clean', (select c.email_clean from contacts c where c.id = l.local_id and p_object = 'contact' and c.deleted_at is null),
    -- Deleted here, while the tool still has them: the link remembers it.
    'gone', p_object = 'contact' and not exists (select 1 from contacts c where c.id = l.local_id and c.deleted_at is null)
            and exists (select 1 from source_links o where o.local_id = l.local_id and o.source_id = p_source and o.object = 'contact' and o.deleted_at is null))), '{}')
  from source_links l where l.source_id = p_source and l.object = p_object and l.external_id = any(p_external);
$function$;

-- The people here with these addresses, each with the record they're linked to (null without one).
create or replace function public.source_links_by_email(p_source uuid, p_emails text[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(c.email_clean, l.external_id), '{}')
  from sources s join contacts c on c.workspace_id = s.workspace_id and c.deleted_at is null and c.email_clean = any(p_emails)
  left join source_links l on l.source_id = s.id and l.object = 'contact' and l.local_id = c.id and l.deleted_at is null
  where s.id = p_source;
$$;
revoke execute on function public.source_links_by_email(uuid, text[]) from public, anon, authenticated;
grant execute on function public.source_links_by_email(uuid, text[]) to service_role;

-- Renewing a sign-in, one job at a time: some tools' refresh tokens work once. True when this caller may renew; the
-- others wait and read what it saved. A crashed one lets go after 30 seconds.
create or replace function public.source_refresh_claim(p_id uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update source_secrets set refreshing_until = case when p_on then now() + interval '30 seconds' end
  where source_id = p_id and (not p_on or refreshing_until is null or refreshing_until < now());
  return found;
end;
$$;
revoke execute on function public.source_refresh_claim(uuid, boolean) from public, anon, authenticated;
grant execute on function public.source_refresh_claim(uuid, boolean) to service_role;

-- Syncs an outage stopped start again. One with a refused sign-in stays stopped until someone reconnects it.
update public.sources set status = 'active', next_run_at = now()
where kind = 'salesforce' and status = 'error' and coalesce(last_error, '') not like 'Reconnect:%';

-- Repairs: only opt-outs are added --------------------------------------------------------------------------------------

-- The contacts saved as a tool spelled them, read once: the pattern skips the addresses that can't be one.
drop table if exists _odd;
create temp table _odd as
select x.id, x.workspace_id, x.email_clean was, k.email now
from (select id, workspace_id, email_clean from public.contacts
      where deleted_at is null and email_clean ~ '[+]|[.].*@gmail[.]com$|@(googlemail|me|mac|protonmail)[.]com$|[^ -~]' offset 0) x,
  lateral (select email_block_clean(x.email_clean) email offset 0) k
where k.email <> x.email_clean and k.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$';

-- An unsubscribe or a complaint saved under another spelling of an address reaches the address the person is matched by.
-- Blocks made by hand were settled in 257.
insert into public.suppressions (workspace_id, email_clean, reason, source, at)
select s.workspace_id, k.email, 'unsubscribed', min(s.source), min(s.at)
from public.suppressions s, lateral (select email_block_clean(s.email_clean) email offset 0) k
where s.reason in ('unsubscribed', 'complained') and k.email <> s.email_clean and k.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
group by s.workspace_id, k.email
on conflict (workspace_id, email_clean) do nothing;

-- And the other way: a second contact of that person, saved as the tool spelled it.
insert into public.suppressions (workspace_id, email_clean, reason, source, at)
select distinct on (o.workspace_id, o.was) o.workspace_id, o.was, 'unsubscribed', s.source, s.at
from _odd o join public.suppressions s on s.workspace_id = o.workspace_id and s.email_clean = o.now and s.reason in ('unsubscribed', 'complained', 'manual')
on conflict (workspace_id, email_clean) do nothing;

-- Topics: the stricter of the two contacts' choices.
update public.subscriptions b set status = 'unsubscribed', at = now()
from _odd x join public.contacts y on y.workspace_id = x.workspace_id and y.email_clean = x.now and y.deleted_at is null
  join public.subscriptions a on a.contact_id in (x.id, y.id) and a.status = 'unsubscribed'
where b.contact_id in (x.id, y.id) and b.contact_id <> a.contact_id and b.topic_id = a.topic_id and b.status = 'subscribed';

-- Contacts saved as a tool spelled them take the address they're matched by, with their emails still to go. One whose
-- person has a contact already stays as it is, and so does an erased address: that hash is what blocks it.
do $$
declare
  c record;
begin
  for c in
    select x.* from _odd x
    where not exists (select 1 from public.erasures e where e.workspace_id = x.workspace_id and e.value_hash = sha256(convert_to(x.was, 'UTF8')))
  loop
    begin
      update public.contacts set email_clean = c.now where id = c.id;
      -- Whatever kept email from the old spelling keeps it from the new one. Their receipts still go, unless they bounce.
      insert into public.suppressions (workspace_id, email_clean, reason, source, at)
      select workspace_id, c.now, case when reason in ('bounced', 'cleaned') then reason else 'unsubscribed' end, source, at
      from public.suppressions where workspace_id = c.workspace_id and email_clean = c.was
      on conflict (workspace_id, email_clean) do nothing;
      update public.email_messages set to_email = c.now where contact_id = c.id and status = 'queued' and lower(to_email) = c.was;
    exception when unique_violation then null;
    end;
  end loop;
end $$;

drop table _odd;

-- Merges from before: an opt-out of someone merged in reaches the contact kept, unless they signed up on a form since.
with recursive merged as (
  select d.workspace_id, d.email_clean, d.deleted_at, d.merged_into as kept from public.contacts d where d.merged_into is not null
  union
  select m.workspace_id, m.email_clean, m.deleted_at, c.merged_into from merged m join public.contacts c on c.id = m.kept where c.merged_into is not null
)
insert into public.suppressions (workspace_id, email_clean, reason, source, at)
select k.workspace_id, k.email_clean, 'unsubscribed', 'merge', min(s.at)
from merged m join public.contacts k on k.id = m.kept and k.deleted_at is null and k.email_clean is not null
join public.suppressions s on s.workspace_id = m.workspace_id and s.email_clean = m.email_clean and s.reason in ('unsubscribed', 'complained', 'manual')
where not exists (select 1 from public.consents o where o.contact_id = k.id and o.channel = 'email' and o.status = 'granted' and source_class(o.source) = 'form' and o.at > m.deleted_at)
group by k.workspace_id, k.email_clean
on conflict (workspace_id, email_clean) do nothing;

-- Tables, last: these locks hold until the migration ends -------------------------------------------------------------

alter table public.contact_import_log add column if not exists unread integer not null default 0;
alter table public.source_secrets add column if not exists refreshing_until timestamptz;

-- One record of a tool per person; a company may be several of its records.
create unique index if not exists source_links_person on public.source_links (source_id, object, local_id) where deleted_at is null and object <> 'company';
drop index if exists public.source_links_local;
