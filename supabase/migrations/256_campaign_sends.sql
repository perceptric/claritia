-- Campaigns: sends that say what will happen (the Email audit of December 2026).
--   address      a marketing campaign needs the workspace's physical address before it sends; without one every message
--                was skipped and the campaign read as sent.
--   the filter   a list, segment, tag, form, workflow or email it names that was deleted refuses the send and the count. An
--                "exclude" on a deleted list matched nobody, so the people it left out got the email.
--   A/B test     kept on the draft (emails.setup.ab), and the winner no longer waits a day more for people who were skipped.
--   copies       the team's copies (emails.copy_of) are canceled, paused and resumed with their campaign.
--   the count    says who is at the workspace's limit of marketing emails (capped), whom the send skips.
--   the list     more than 200 on request, and one campaign's own row, so an old one still has its numbers.

alter table public.emails add column if not exists copy_of uuid references public.emails (id) on delete set null;
create index if not exists emails_copy_of on public.emails (copy_of) where copy_of is not null;

-- Copies still waiting from before this.
update public.emails c set copy_of = e.id
from public.emails e
where c.kind = 'test' and c.copy_of is null and e.kind = 'broadcast' and e.status in ('scheduled', 'sending')
  and c.workspace_id = e.workspace_id and c.name = left(e.name, 190) || ' (copy)' and c.subject = e.subject and c.html = e.html
  and exists (select 1 from public.email_messages m where m.email_id = c.id and m.status = 'queued');

-- Raises unless the rule is well formed and everything it names is still in the workspace, a segment's own rule included.
create or replace function public.campaign_rule_check(p_ws uuid, p_rule jsonb) returns void
language plpgsql stable security definer set search_path = public as $$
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
      when c->>'kind' = 'tag' and not exists (select 1 from tags where id = (c->>'tag')::uuid and workspace_id = p_ws) then 'tag'
      when c->>'kind' = 'form' and c ? 'form' and not exists (select 1 from forms where id = (c->>'form')::uuid and workspace_id = p_ws) then 'form'
      when c->>'kind' = 'workflow' and not exists (select 1 from workflows where id = (c->>'workflow')::uuid and workspace_id = p_ws) then 'workflow'
      when c->>'kind' = 'post' and not exists (select 1 from emails where id = (c->>'email')::uuid and workspace_id = p_ws) then 'email'
    end;
    if gone is not null then raise exception 'The filter uses a deleted %. Edit the filter', gone; end if;
  end loop;
end;
$$;

-- As 211, with the address, the filter's check and copy_of.
create or replace function public.email_campaign_send(p_ws uuid, p_user uuid, p_email uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  send_time timestamptz := coalesce(nullif(p_values->>'send_at', '')::timestamptz, now());
  want uuid[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_values->'lists', '[]'))::uuid), '{}');
  everyone boolean := coalesce((p_values->>'everyone')::boolean, false);
  by_rule boolean := p_values ? 'rule';
  rule jsonb := nullif(p_values->'rule', 'null');
  important boolean := coalesce((p_values->>'important')::boolean, false);
  cc uuid[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_values->'cc', '[]'))::uuid), '{}');
  topic uuid := nullif(p_values->>'topic_id', '')::uuid;
  sender_name text := nullif(btrim(p_values->>'from_name'), '');
  from_addr text := nullif(lower(btrim(p_values->>'from_email')), '');
  reply text := nullif(lower(btrim(p_values->>'reply_to')), '');
  spread int := nullif(p_values->>'spread_hours', '')::int;
  smart boolean := coalesce((p_values->>'smart')::boolean, false);
  ab_in jsonb := nullif(p_values->'ab', 'null');
  versions jsonb := coalesce(p_values->'ab'->'versions', '[]');
  n_versions int;
  share int;
  wait_h int;
  pick_by text;
  aud_n int;
  per_version int;
  v jsonb;
  n int;
  member uuid;
  addr text;
  copy_id uuid;
begin
  if not exists (select 1 from workspace_members where workspace_id = p_ws and user_id = p_user) then raise exception 'Workspace not found'; end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast' for update;
  if e.id is null then raise exception 'Email not found'; end if;
  if e.status <> 'draft' then
    return jsonb_build_object('queued', (select count(*) from email_messages where email_id = e.id), 'status', e.status, 'already', true);
  end if;
  if coalesce(btrim(p_values->>'subject'), '') = '' then raise exception 'Add a subject'; end if;
  if coalesce(p_values->>'html', '') = '' then raise exception 'The email is empty'; end if;
  if not by_rule and not everyone and cardinality(want) = 0 then raise exception 'Pick who gets it'; end if;
  if by_rule and rule is not null then perform campaign_rule_check(p_ws, rule); end if;
  perform send_settings_of(p_ws);
  -- Every message would be skipped without one (email_guard, no_address), and the campaign would read as sent.
  if not important and coalesce(btrim((send_settings_of(p_ws)).address), '') = '' then raise exception 'Add a physical address in Settings › Sender'; end if;
  if send_time > now() + interval '1 year' then raise exception 'Pick a time within a year'; end if;
  if topic is not null and not exists (select 1 from topics where id = topic and workspace_id = p_ws) then raise exception 'Topic not found'; end if;
  if exists (select 1 from unnest(want) x where not exists (select 1 from lists l where l.id = x and l.workspace_id = p_ws)) then raise exception 'List not found'; end if;
  if from_addr is not null and (from_addr !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(from_addr) > 254 or (verified_domain_for(p_ws, from_addr)).id is null) then
    raise exception 'Pick a verified domain';
  end if;
  if sender_name is not null and length(sender_name) > 80 then raise exception 'Keep the From name under 80 characters'; end if;
  if reply is not null and (reply !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(reply) > 254) then raise exception 'Check the reply-to address'; end if;
  if spread is not null and (spread < 1 or spread > 72) then raise exception 'Spread it over 1 to 72 hours'; end if;
  if smart and spread is not null then raise exception 'Pick Intelligent Send or Gradual Send'; end if;
  if cardinality(cc) > 10 then raise exception 'Copy up to 10 people'; end if;
  if exists (select 1 from unnest(cc) u where not exists (select 1 from workspace_members wm where wm.workspace_id = p_ws and wm.user_id = u)) then
    raise exception 'Only people on your team get a copy';
  end if;
  if ab_in is not null then
    if jsonb_typeof(versions) <> 'array' then raise exception 'Add a version B'; end if;
    n_versions := jsonb_array_length(versions) + 1;
    if n_versions < 2 then raise exception 'Add a version B'; end if;
    if n_versions > 4 then raise exception 'Test up to 4 versions'; end if;
    if smart or spread is not null then raise exception 'Intelligent Send and Gradual Send don''t work with an A/B test'; end if;
    share := coalesce(nullif(ab_in->>'share', '')::int, 20);
    wait_h := coalesce(nullif(ab_in->>'wait_hours', '')::int, 4);
    pick_by := coalesce(nullif(ab_in->>'by', ''), 'clicks');
    if share < 10 or share > 50 then raise exception 'Test with 10%% to 50%%'; end if;
    if wait_h not in (1, 2, 4, 8, 12, 24, 48) then raise exception 'Pick a wait of 1 to 48 hours'; end if;
    if pick_by not in ('clicks', 'opens') then raise exception 'Pick the winner by clicks or opens'; end if;
    for v in select value from jsonb_array_elements(versions) loop
      if coalesce(btrim(v->>'subject'), '') = '' then raise exception 'Add a subject to each version'; end if;
      if coalesce(v->>'html', '') = '' then raise exception 'The email is empty'; end if;
    end loop;
    if (select count(*) from jsonb_array_elements(versions) x
        where nullif(x->>'source_email', '') is not null
          and not exists (select 1 from emails s where s.id = (x->>'source_email')::uuid and s.workspace_id = p_ws and s.kind = 'broadcast')) > 0 then
      raise exception 'Email not found';
    end if;
  end if;

  update emails set
    subject = left(btrim(p_values->>'subject'), 300),
    preheader = left(coalesce(p_values->>'preheader', ''), 300),
    html = p_values->>'html',
    text = coalesce(p_values->>'text', ''),
    links = coalesce(array(select jsonb_array_elements_text(coalesce(p_values->'links', '[]'))), '{}'),
    topic_id = topic,
    marketing = not important,
    send_at = send_time,
    from_name = coalesce(sender_name, emails.from_name),
    from_email = coalesce(from_addr, emails.from_email),
    reply_to = coalesce(reply, emails.reply_to),
    spread_hours = spread,
    smart_send = smart,
    audience = case when by_rule then jsonb_build_object('rule', rule, 'everyone', rule is null)
                    else jsonb_build_object('lists', to_jsonb(want), 'everyone', everyone) end,
    status = case when send_time > now() + interval '1 minute' then 'scheduled' else 'sending' end,
    updated_at = now()
  where id = e.id
  returning * into e;

  -- A copy for each person on the team picked, as a test email at the send time (the guard sends tests only to members).
  foreach member in array cc loop
    select lower(u.email) into addr from auth.users u where u.id = member;
    continue when addr is null;
    copy_id := email_create(p_ws, p_user, jsonb_build_object('kind', 'test', 'name', left(e.name, 190) || ' (copy)', 'subject', e.subject,
      'preheader', e.preheader, 'html', e.html, 'text', e.text, 'links', to_jsonb(e.links), 'from_name', e.from_name, 'from_email', e.from_email,
      'marketing', false));
    update emails set copy_of = e.id where id = copy_id;
    insert into email_messages (workspace_id, email_id, to_email, dedupe, send_after)
    values (p_ws, copy_id, addr, copy_id::text || ':' || addr, send_time)
    on conflict (workspace_id, dedupe) do nothing;
  end loop;

  if ab_in is not null then
    select count(*) into aud_n from (
      select 1 from campaign_audience_rule(p_ws, rule) where by_rule
      union all select 1 from campaign_audience(p_ws, want, everyone) where not by_rule) q;
    per_version := floor(aud_n * share / 100.0 / n_versions);
    if per_version < 25 then
      raise exception 'Each version needs at least 25 people in the test; this gives each %', per_version;
    end if;
    delete from email_variants where email_id = e.id;
    insert into email_variants (email_id, workspace_id, key, subject, preheader, html, text, links, source_email)
    select e.id, p_ws, chr(66 + (o - 1)::int), left(btrim(x->>'subject'), 300), left(coalesce(x->>'preheader', ''), 300), x->>'html',
      coalesce(x->>'text', ''), coalesce(array(select jsonb_array_elements_text(coalesce(x->'links', '[]'))), '{}'), nullif(x->>'source_email', '')::uuid
    from jsonb_array_elements(versions) with ordinality as t(x, o);
    update emails set ab = jsonb_build_object('share', share, 'wait_hours', wait_h, 'by', pick_by, 'versions', n_versions,
      'per_version', per_version, 'pick_at', send_time + make_interval(hours => wait_h))
    where id = e.id returning * into e;

    with src as (
      select * from campaign_audience_rule(p_ws, rule) where by_rule
      union all select * from campaign_audience(p_ws, want, everyone) where not by_rule),
    aud as (select a.*, row_number() over (order by md5(e.id::text || a.id::text), a.id) - 1 as r from src a)
    insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, send_after, vars, reply_to, variant, ab_hold)
    select p_ws, e.id, a.id, a.email_clean, e.id::text || ':' || a.id::text,
      case when a.r < per_version * n_versions then send_time else 'infinity'::timestamptz end,
      jsonb_build_object('first_name', a.first_name, 'last_name', a.last_name, 'title', a.title,
        'company', (select c.name from companies c where c.id = a.company_id)),
      e.reply_to,
      case when a.r < per_version * n_versions then chr(65 + (a.r % n_versions)::int) end,
      a.r >= per_version * n_versions
    from aud a
    on conflict (workspace_id, dedupe) do nothing;
    get diagnostics n = row_count;
    perform enqueue_job(p_ws, 'send', p_ws::text, '{}', greatest(0, extract(epoch from send_time - now())::int), 3);
    perform enqueue_job(p_ws, 'ab_pick', e.id::text, jsonb_build_object('email', e.id), greatest(0, extract(epoch from (e.ab->>'pick_at')::timestamptz - now())::int), 5);
    return jsonb_build_object('queued', n, 'status', e.status, 'already', false, 'test', per_version * n_versions);
  end if;
  update emails set ab = null where id = e.id and ab is not null;
  delete from email_variants where email_id = e.id;

  with aud as (
    select * from campaign_audience_rule(p_ws, rule) where by_rule
    union all select * from campaign_audience(p_ws, want, everyone) where not by_rule),
  hrs as (select * from audience_send_hours(p_ws, array(select id from aud)) where smart)
  insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, send_after, vars, reply_to)
  select p_ws, e.id, a.id, a.email_clean, e.id::text || ':' || a.id::text,
    case when smart then smart_time(send_time, h.hr, a.id)
      when spread is null then send_time
      else send_time + make_interval(secs => (row_number() over (order by a.id) - 1) * spread * 3600.0 / count(*) over ()) end,
    jsonb_build_object('first_name', a.first_name, 'last_name', a.last_name, 'title', a.title,
      'company', (select c.name from companies c where c.id = a.company_id)),
    e.reply_to
  from aud a left join hrs h on h.contact_id = a.id
  on conflict (workspace_id, dedupe) do nothing;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Nobody is in that audience'; end if;
  perform enqueue_job(p_ws, 'send', p_ws::text, '{}', greatest(0, extract(epoch from send_time - now())::int), 3);
  return jsonb_build_object('queued', n, 'status', (select status from emails where id = e.id), 'already', false);
end;
$$;

-- As 211, with the A/B test.
create or replace function public.email_setup_save(p_ws uuid, p_email uuid, p_setup jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  s jsonb;
  k text;
  utm jsonb := p_setup->'utm';
  allowed text[] := array['when', 'day', 'time', 'hours', 'rule', 'topic_id', 'from_name', 'from_local', 'from_domain', 'reply_to', 'important', 'skip_limits', 'utm', 'cc', 'ab'];
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if jsonb_typeof(p_setup) <> 'object' then raise exception 'Send an object'; end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast' for update;
  if e.id is null then raise exception 'Email not found'; end if;
  if e.status <> 'draft' then raise exception 'This email is not a draft anymore'; end if;
  for k in select jsonb_object_keys(p_setup) loop
    if not k = any(allowed) then raise exception 'Unknown setting: %', left(k, 40); end if;
  end loop;
  if p_setup ? 'when' and coalesce(p_setup->>'when', '') not in ('now', 'later', 'smart', 'gradual') then raise exception 'Pick when it goes'; end if;
  if p_setup ? 'day' and coalesce(p_setup->>'day', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Pick a day'; end if;
  if p_setup ? 'time' and coalesce(p_setup->>'time', '') !~ '^\d{2}:\d{2}$' then raise exception 'Pick a time'; end if;
  if p_setup ? 'hours' and (jsonb_typeof(p_setup->'hours') <> 'number' or (p_setup->>'hours')::numeric not in (2, 4, 6, 12, 24, 48, 72)) then raise exception 'Pick 2 to 72 hours'; end if;
  if p_setup ? 'rule' and p_setup->'rule' <> 'null'::jsonb then perform audience_rule_where(p_setup->'rule'); end if;
  if p_setup ? 'topic_id' and p_setup->'topic_id' <> 'null'::jsonb
     and not exists (select 1 from topics where workspace_id = p_ws and id::text = p_setup->>'topic_id') then raise exception 'Topic not found'; end if;
  if p_setup ? 'from_name' and length(coalesce(p_setup->>'from_name', '')) > 80 then raise exception 'Keep the From name under 80 characters'; end if;
  if p_setup ? 'from_local' and coalesce(p_setup->>'from_local', '') !~ '^[a-z0-9._+-]{0,64}$' then raise exception 'Check the From address'; end if;
  if p_setup ? 'from_domain' and length(coalesce(p_setup->>'from_domain', '')) > 253 then raise exception 'Pick a verified domain'; end if;
  if p_setup ? 'reply_to' and coalesce(p_setup->>'reply_to', '') <> ''
     and (p_setup->>'reply_to' !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(p_setup->>'reply_to') > 254) then raise exception 'Check the reply-to address'; end if;
  if p_setup ? 'important' and jsonb_typeof(p_setup->'important') <> 'boolean' then raise exception 'Check the delivery settings'; end if;
  if p_setup ? 'skip_limits' and jsonb_typeof(p_setup->'skip_limits') <> 'boolean' then raise exception 'Check the delivery settings'; end if;
  if p_setup ? 'utm' and utm <> 'null'::jsonb then
    if jsonb_typeof(utm) <> 'object' or (utm ? 'on' and jsonb_typeof(utm->'on') <> 'boolean') then raise exception 'Check the link tags'; end if;
    if exists (select 1 from jsonb_each(utm) x where x.key not in ('on', 'source', 'medium', 'campaign')) then raise exception 'Check the link tags'; end if;
    if exists (select 1 from jsonb_each(utm) x where x.key <> 'on' and (jsonb_typeof(x.value) <> 'string' or length(x.value #>> '{}') > 80)) then
      raise exception 'Keep each tag under 80 characters';
    end if;
  end if;
  if p_setup ? 'ab' and p_setup->'ab' <> 'null'::jsonb and (jsonb_typeof(p_setup->'ab') <> 'object' or length((p_setup->'ab')::text) > 10000) then
    raise exception 'Check the A/B test';
  end if;
  if p_setup ? 'cc' then
    if jsonb_typeof(p_setup->'cc') <> 'array' or jsonb_array_length(p_setup->'cc') > 10 then raise exception 'Copy up to 10 people'; end if;
    if exists (select 1 from jsonb_array_elements_text(p_setup->'cc') u
               where u !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  or not exists (select 1 from workspace_members wm where wm.workspace_id = p_ws and wm.user_id = u::uuid)) then
      raise exception 'Only people on your team get a copy';
    end if;
  end if;
  s := coalesce(e.setup, '{}'::jsonb) || p_setup;
  update emails set setup = s, updated_at = now() where id = e.id;
  return s;
end;
$$;

-- As 211, with the filter's check and capped.
create or replace function public.email_campaign_preview(p_ws uuid, p_rule jsonb, p_topic uuid, p_important boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_rule is not null and p_rule <> 'null'::jsonb then perform campaign_rule_check(p_ws, p_rule); end if;
  return (
    with s as (select cap_count, cap_days from send_settings where workspace_id = p_ws),
    -- At the most marketing emails their days allow, as email_guard counts them.
    full_up as (select m.contact_id from email_messages m join emails x on x.id = m.email_id cross join s
      where m.workspace_id = p_ws and m.sent_at > now() - make_interval(days => s.cap_days) and x.marketing and x.kind <> 'test'
      group by m.contact_id, s.cap_count having count(*) >= s.cap_count),
    a as (select x.id, campaign_block_reason(x, case when p_important then null else p_topic end) r from campaign_audience_rule(p_ws, p_rule) x)
    select jsonb_build_object(
      'total', (select count(*) from a),
      'ready', (select count(*) from a where r is null or (p_important and r <> 'suppressed')),
      'suppressed', (select count(*) from a where r = 'suppressed'),
      'no_consent', (select count(*) from a where not p_important and r in ('withdrawn', 'no_basis')),
      'not_subscribed', (select count(*) from a where not p_important and r = 'not_subscribed'),
      'invalid', (select count(*) from a where not p_important and r = 'invalid_address'),
      'capped', (select count(*) from a where r is null and not p_important and id in (select contact_id from full_up)),
      'room', send_month_room(p_ws))
  );
end;
$$;

-- As 156, with the physical address ("" when there's none).
create or replace function public.email_sender_options(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s send_settings;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into s from send_settings where workspace_id = p_ws;
  return jsonb_build_object(
    'from_name', s.from_name, 'from_email', s.from_email, 'reply_to', s.reply_to, 'address', coalesce(btrim(s.address), ''),
    'domains', coalesce((
      select jsonb_agg(jsonb_build_object('domain', d.domain, 'since', coalesce(d.verified_at, d.created_at),
        'left_today', case when domain_warm_cap(coalesce(d.verified_at, d.created_at)) is null then null
          else greatest(domain_warm_cap(coalesce(d.verified_at, d.created_at)) - domain_sent_day(p_ws, d.domain), 0) end)
        order by d.domain)
      from sending_domains d where d.workspace_id = p_ws and d.status = 'verified'), '[]'));
end;
$$;

-- As 151, with the team's copies.
create or replace function public.email_campaign_cancel(p_ws uuid, p_email uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  e emails;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast' and status in ('scheduled', 'sending') for update;
  if e.id is null then return false; end if;
  if exists (select 1 from email_messages where email_id = e.id and status not in ('queued', 'skipped')) then raise exception 'Some of it already went; pause it instead'; end if;
  delete from email_messages where email_id = e.id;
  -- The team's copies that haven't gone (256).
  delete from email_messages where status = 'queued' and email_id in (select id from emails where copy_of = e.id);
  delete from emails c where c.copy_of = e.id and not exists (select 1 from email_messages m where m.email_id = c.id);
  update emails set status = 'draft', paused_at = null, updated_at = now() where id = e.id;
  return true;
end;
$$;

-- As 176, with the team's copies.
create or replace function public.email_campaign_pause(p_ws uuid, p_email uuid, p_pause boolean) returns int
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  n int;
  send_time timestamptz;
  total int;
  left_hours numeric;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast' and status in ('scheduled', 'sending') for update;
  if e.id is null then raise exception 'Only a scheduled or sending email can pause'; end if;
  if p_pause then
    update email_messages set send_after = 'infinity' where email_id = e.id and status = 'queued';
    get diagnostics n = row_count;
    update email_messages set send_after = 'infinity' where status = 'queued' and email_id in (select id from emails where copy_of = e.id);
    update emails set paused_at = now(), updated_at = now() where id = e.id;
  else
    send_time := greatest(now(), coalesce(e.send_at, now()));
    if e.smart_send then
      -- Each person's hour again, from now.
      with q as (select id, contact_id from email_messages where email_id = e.id and status = 'queued' and not ab_hold),
      h as (select * from audience_send_hours(p_ws, array(select contact_id from q where contact_id is not null)))
      update email_messages m set send_after = smart_time(send_time, h.hr, m.contact_id)
      from q left join h on h.contact_id = q.contact_id where m.id = q.id;
      get diagnostics n = row_count;
    elsif e.spread_hours is null then
      update email_messages set send_after = send_time where email_id = e.id and status = 'queued' and not ab_hold;
      get diagnostics n = row_count;
    else
      select count(*) into total from email_messages where email_id = e.id;
      left_hours := greatest(1, e.spread_hours * (select count(*) from email_messages where email_id = e.id and status = 'queued')::numeric / greatest(total, 1));
      with q as (
        select id, row_number() over (order by contact_id) - 1 as i, count(*) over () as c from email_messages where email_id = e.id and status = 'queued' and not ab_hold
      )
      update email_messages m set send_after = send_time + make_interval(secs => q.i * left_hours * 3600.0 / q.c) from q where m.id = q.id;
      get diagnostics n = row_count;
    end if;
    update emails set paused_at = null, updated_at = now() where id = e.id;
    update email_messages set send_after = send_time where status = 'queued' and email_id in (select id from emails where copy_of = e.id);
    if n > 0 or found then perform enqueue_job(p_ws, 'send', p_ws::text, '{}', greatest(0, extract(epoch from send_time - now())::int), 3); end if;
  end if;
  return n;
end;
$$;

-- As 176, leaving out of the wait those who will never get theirs.
create or replace function public.email_ab_pick(p_email uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  went int;
  test_n int;
  best record;
  top_n int;
  why text;
  n int;
begin
  select * into e from emails where id = p_email for update;
  if e.id is null or e.ab is null or e.status not in ('scheduled', 'sending') then return null; end if;
  if e.ab ? 'winner' then return e.ab; end if;
  -- Early (a job left from a send that was canceled and sent again): wait for this test's time.
  if now() < (e.ab->>'pick_at')::timestamptz - interval '5 seconds' then
    perform enqueue_job(e.workspace_id, 'ab_pick', e.id::text, jsonb_build_object('email', e.id), ceil(extract(epoch from (e.ab->>'pick_at')::timestamptz - now()))::int, 5);
    return jsonb_build_object('waiting', true);
  end if;
  select count(*) filter (where sent_at is not null), count(*) filter (where status not in ('skipped', 'failed')) into went, test_n from email_messages where email_id = e.id and variant is not null;
  if e.paused_at is not null or (went * 2 < test_n and now() < (e.ab->>'pick_at')::timestamptz + interval '24 hours') then
    perform enqueue_job(e.workspace_id, 'ab_pick', e.id::text, jsonb_build_object('email', e.id), 3600, 5);
    return jsonb_build_object('waiting', true, 'went', went, 'test', test_n);
  end if;
  select * into best from email_ab_rates(e.id) order by rate desc, key limit 1;
  select count(*) into top_n from email_ab_rates(e.id) where rate = best.rate;
  why := case when best.key is null or coalesce(best.hits, 0) = 0 then 'no_signal' when top_n > 1 then 'tie' else 'best_rate' end;
  update emails set ab = ab || jsonb_build_object('winner', case when why = 'no_signal' then 'A' else best.key end, 'picked_at', now(), 'reason', why,
      'late', went * 2 < test_n),
    updated_at = now()
  where id = e.id returning * into e;
  update email_messages set ab_hold = false, send_after = now() where email_id = e.id and ab_hold and status = 'queued';
  get diagnostics n = row_count;
  if n > 0 then perform enqueue_job(e.workspace_id, 'send', e.workspace_id::text, '{}', 0, 3); end if;
  return e.ab;
end;
$$;

-- As 207, with a limit and one campaign's own row. The app before this calls it with p_ws alone, which still works.
drop function if exists public.email_campaigns(uuid);
create or replace function public.email_campaigns(p_ws uuid, p_limit int default 200, p_email uuid default null) returns table (
  id uuid, name text, subject text, status text, created_at timestamptz, updated_at timestamptz, first_sent timestamptz,
  recipients int, sent int, delivered int, clicked int, unsubscribed int, bounced int, complained int, send_at timestamptz, waiting int,
  opened int, meetings int, forms int, ab jsonb
)
language sql stable set search_path = public as $$
  select e.id, e.name, e.subject,
    case
      when e.status = 'draft' then 'draft'
      when e.paused_at is not null and count(m.id) filter (where m.status in ('queued', 'sending')) > 0 then 'paused'
      when e.status in ('scheduled', 'sending') and e.ab is not null and e.ab->>'winner' is null and coalesce(e.send_at, now()) <= now() then 'testing'
      when e.status in ('scheduled', 'sending') and count(m.id) filter (where m.status in ('queued', 'sending')) = 0 then 'sent'
      when e.status in ('scheduled', 'sending') and count(m.id) filter (where m.sent_at is not null) = 0 and coalesce(e.send_at, now()) > now() then 'scheduled'
      when e.status in ('scheduled', 'sending') then 'sending'
      else e.status
    end,
    e.created_at, e.updated_at,
    min(m.sent_at),
    count(m.id)::int,
    count(m.id) filter (where m.sent_at is not null)::int,
    count(m.id) filter (where m.delivered_at is not null)::int,
    count(m.id) filter (where m.first_click_at is not null)::int,
    count(m.id) filter (where m.unsubscribed_at is not null)::int,
    count(m.id) filter (where m.bounced = 'hard' or m.status = 'bounced')::int,
    count(m.id) filter (where m.complained_at is not null)::int,
    e.send_at,
    count(m.id) filter (where m.status = 'queued')::int,
    count(m.id) filter (where m.first_open_at is not null)::int,
    coalesce(sum(l.meetings), 0)::int,
    coalesce(sum(l.forms), 0)::int,
    e.ab
  from emails e
  left join email_messages m on m.email_id = e.id
  left join lateral email_led_to(m) l on m.first_click_at is not null
  where e.workspace_id = p_ws and e.kind = 'broadcast' and e.status <> 'archived' and e.ab_of is null
    and (p_email is null or e.id = p_email)
  group by e.id
  order by coalesce(min(m.sent_at), e.send_at, e.updated_at) desc
  limit least(greatest(coalesce(p_limit, 200), 1), 5000);
$$;

-- As 176, reading the campaign's own row, so one past the newest 200 has its numbers too.
create or replace function public.email_campaign_results(p_ws uuid, p_email uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails;
  out jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast';
  if e.id is null then return null; end if;
  select jsonb_build_object(
    'counts', (select to_jsonb(c) from email_campaigns(p_ws, 1, e.id) c),
    'booked', coalesce((
      select jsonb_agg(x order by x->>'at' desc) from (
        select jsonb_build_object('contact', c.id, 'name', btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), 'email', c.email,
          'what', coalesce(t.name, 'A meeting'), 'at', x.created_at) x
        from email_messages m
        join contacts c on c.id = m.contact_id
        join meetings x on x.contact_id = m.contact_id and x.workspace_id = p_ws and x.created_at >= m.first_click_at and x.created_at < m.first_click_at + interval '7 days'
        left join meeting_types t on t.id = x.type_id
        where m.email_id = e.id and m.first_click_at is not null
        order by x.created_at desc limit 100) q), '[]'),
    'filled', coalesce((
      select jsonb_agg(x order by x->>'at' desc) from (
        select jsonb_build_object('contact', c.id, 'name', btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), 'email', c.email,
          'what', coalesce(f.name, 'A form'), 'at', s.created_at) x
        from email_messages m
        join contacts c on c.id = m.contact_id
        join submissions s on s.contact_id = m.contact_id and s.workspace_id = p_ws and not coalesce(s.spam, false) and s.created_at >= m.first_click_at and s.created_at < m.first_click_at + interval '7 days'
        left join forms f on f.id = s.form_id
        where m.email_id = e.id and m.first_click_at is not null
        order by s.created_at desc limit 100) q), '[]'),
    -- Each link once, across versions (176): a click's index is read against the links of the version it was in.
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('url', u.url, 'people', coalesce(k.people, 0), 'clicks', coalesce(k.clicks, 0)) order by u.first)
      from (
        select url, min(o) first from (
          select x.url, x.o from unnest(e.links) with ordinality x(url, o)
          union all
          select x.url, x.o + 0.5 from email_variants ev cross join lateral unnest(ev.links) with ordinality x(url, o) where ev.email_id = e.id) a
        group by url) u
      left join lateral (
        select count(distinct v.message_id) people, count(v.id) clicks
        from email_events v join email_messages m on m.id = v.message_id
        left join email_variants ev on ev.email_id = e.id and ev.key = coalesce(m.variant, e.ab->>'winner')
        where m.email_id = e.id and v.kind = 'clicked' and coalesce((v.data->>'human')::boolean, true)
          and (coalesce(ev.links, e.links))[(v.data->>'link')::int + 1] = u.url) k on true), '[]'),
    -- An A/B test: each version's people in the test, what went, opens and clicks, and the winner.
    'versions', case when e.ab is null then null else coalesce((
      select jsonb_agg(jsonb_build_object('key', k.key, 'subject', coalesce(ev.subject, e.subject), 'people', k.people, 'sent', k.sent,
        'opened', k.opened, 'clicked', k.clicked, 'winner', k.key = e.ab->>'winner') order by k.key)
      from (
        select m.variant as key, count(*)::int people, count(*) filter (where m.sent_at is not null)::int sent,
          count(*) filter (where m.first_open_at is not null)::int opened, count(*) filter (where m.first_click_at is not null)::int clicked
        from email_messages m where m.email_id = e.id and m.variant is not null group by m.variant) k
      left join email_variants ev on ev.email_id = e.id and ev.key = k.key), '[]') end)
  into out;
  return out;
end;
$$;

revoke execute on function public.campaign_rule_check(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.campaign_rule_check(uuid, jsonb) to service_role;
revoke execute on function public.email_campaign_send(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.email_campaign_send(uuid, uuid, uuid, jsonb) to service_role;
revoke execute on function public.email_setup_save(uuid, uuid, jsonb) from public, anon;
grant execute on function public.email_setup_save(uuid, uuid, jsonb) to authenticated, service_role;
revoke execute on function public.email_campaign_preview(uuid, jsonb, uuid, boolean) from public, anon;
grant execute on function public.email_campaign_preview(uuid, jsonb, uuid, boolean) to authenticated, service_role;
revoke execute on function public.email_sender_options(uuid) from public, anon;
grant execute on function public.email_sender_options(uuid) to authenticated, service_role;
revoke execute on function public.email_campaign_cancel(uuid, uuid) from public, anon;
grant execute on function public.email_campaign_cancel(uuid, uuid) to authenticated, service_role;
revoke execute on function public.email_campaign_pause(uuid, uuid, boolean) from public, anon;
grant execute on function public.email_campaign_pause(uuid, uuid, boolean) to authenticated, service_role;
revoke execute on function public.email_ab_pick(uuid) from public, anon, authenticated;
grant execute on function public.email_ab_pick(uuid) to service_role;
revoke execute on function public.email_campaigns(uuid, int, uuid) from public, anon;
grant execute on function public.email_campaigns(uuid, int, uuid) to authenticated, service_role;
revoke execute on function public.email_campaign_results(uuid, uuid) from public, anon;
grant execute on function public.email_campaign_results(uuid, uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
