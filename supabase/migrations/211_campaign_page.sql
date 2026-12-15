-- 211: A campaign's own page (docs/campaign-page-plan.md), laid out like Conversion's: Overview, Design, Performance and
-- Recipients.
--   Overview: every setting of a draft is saved on the draft as it's made (emails.setup, email_setup_save): when it
--     goes, who gets it (a rule of conditions, or everyone), the topic, the sender and reply-to, Important email, Skip
--     sending limits, the link tags and who on the team gets a copy. The subject and preview text stay where they were
--     (email_draft_save). Nothing in setup changes once the email leaves the drafts.
--   Who gets it: the segment rules of 202 with more conditions (in a segment, filled a form, booked a meeting, in a
--     workflow, did an API event, added before or after a day), and "Any campaign" now counts every campaign, not only
--     newsletter posts. A segment's own rule can't name another segment, so rules never loop.
--   Sending: email_campaign_send takes the rule, Important email (not marketing: no topic, consent or limits, and still
--     never to an unsubscribed, bounced or blocked address) and the copies for the team (test emails to members, at
--     the send time). email_guard skips the frequency cap and quiet hours for an email marked Skip sending limits.
--     email_link_tags takes the email's own tags over the workspace's.
--   Performance and Recipients: email_campaign_timeline (opens and clicks by the hour over the first 48 hours) and
--     email_campaign_people (each person, their status, when they opened and clicked, by status and search).

alter table public.emails add column if not exists setup jsonb
  check (setup is null or (jsonb_typeof(setup) = 'object' and length(setup::text) <= 40000));

-- Conditions ---------------------------------------------------------------------------------------------------------

-- As 202, with segment, form, meeting, workflow, event and added, and "recent" over every campaign when no newsletter
-- is named.
create or replace function public.audience_rule_cond(p_c jsonb, p_ref text) returns text
language plpgsql immutable set search_path = public as $$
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
    sub := format('c.id in (select f.contact_id from form_submissions f where f.contact_id is not null %s %s)',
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
$$;

-- A segment's own rule can't name a segment (so rules never loop); a campaign's can.
create or replace function public.audience_segment_save(p_ws uuid, p_id uuid, p_name text, p_rule jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nm text := btrim(coalesce(p_name, ''));
  sid uuid;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if length(nm) not between 1 and 120 then raise exception 'Give the segment a name'; end if;
  perform audience_rule_where(p_rule);
  if jsonb_path_exists(p_rule, '$.groups[*].conds[*] ? (@.kind == "segment")') then raise exception 'A segment can''t use another segment'; end if;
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

-- Who gets a campaign ------------------------------------------------------------------------------------------------

-- Everyone with an address (p_rule null), or the people the rule matches.
create or replace function public.campaign_audience_rule(p_ws uuid, p_rule jsonb) returns setof contacts
language plpgsql stable security definer set search_path = public as $$
begin
  if p_rule is null or p_rule = 'null'::jsonb then
    return query select * from campaign_audience(p_ws, '{}', true);
  else
    return query select a.* from campaign_audience(p_ws, '{}', true) a where a.id in (select x from audience_rule_ids(p_ws, p_rule) x);
  end if;
end;
$$;

-- The counts the Overview shows as the rule is built: how many match, how many get it, and why the rest don't. An
-- Important email only leaves out unsubscribed, bounced and blocked addresses (the guard's rule for it).
create or replace function public.email_campaign_preview(p_ws uuid, p_rule jsonb, p_topic uuid, p_important boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return (
    with a as (select x.id, campaign_block_reason(x, case when p_important then null else p_topic end) r from campaign_audience_rule(p_ws, p_rule) x)
    select jsonb_build_object(
      'total', (select count(*) from a),
      'ready', (select count(*) from a where r is null or (p_important and r <> 'suppressed')),
      'suppressed', (select count(*) from a where r = 'suppressed'),
      'no_consent', (select count(*) from a where not p_important and r in ('withdrawn', 'no_basis')),
      'not_subscribed', (select count(*) from a where not p_important and r = 'not_subscribed'),
      'invalid', (select count(*) from a where not p_important and r = 'invalid_address'),
      'room', send_month_room(p_ws))
  );
end;
$$;

-- The draft's settings ------------------------------------------------------------------------------------------------

-- Saves some of a draft's settings (the keys given replace theirs) and answers all of them. Members, drafts only.
create or replace function public.email_setup_save(p_ws uuid, p_email uuid, p_setup jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  s jsonb;
  k text;
  utm jsonb := p_setup->'utm';
  allowed text[] := array['when', 'day', 'time', 'hours', 'rule', 'topic_id', 'from_name', 'from_local', 'from_domain', 'reply_to', 'important', 'skip_limits', 'utm', 'cc'];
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

-- Sending ------------------------------------------------------------------------------------------------------------

-- As 176, plus: p_values.rule (when the key is there: the rule, or null for everyone, in place of lists), important
-- (not marketing) and cc (member ids: each gets a copy at the send time, as a test email).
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
  if by_rule and rule is not null then perform audience_rule_where(rule); end if;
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

-- As 199, but an email marked Skip sending limits (emails.setup.skip_limits) skips the frequency cap and quiet hours.
create or replace function public.email_guard(p_message uuid, p_now timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m email_messages;
  e emails;
  s send_settings;
  c contacts;
  basis_row consents;
  sub_status text;
  topic_on boolean;
  tz text;
  h int;
  sent_recent int;
  tx_plain boolean;
  no_limits boolean;
begin
  select * into m from email_messages where id = p_message;
  if not found then return jsonb_build_object('reason', 'missing'); end if;
  select * into e from emails where id = m.email_id;
  select * into s from send_settings where workspace_id = m.workspace_id;
  if s.workspace_id is null then return jsonb_build_object('reason', 'no_settings'); end if;
  if s.paused then return jsonb_build_object('reason', 'paused'); end if;
  if verified_domain_for(m.workspace_id, coalesce(e.from_email, s.from_email, '')) is null then
    return jsonb_build_object('reason', 'no_domain');
  end if;
  tx_plain := e.kind = 'transactional' and not e.marketing;
  no_limits := e.kind = 'broadcast' and coalesce((e.setup->>'skip_limits')::boolean, false);

  -- Every kind, tests included: suppressions and erasures. A plain transactional email (187) skips a marketing
  -- unsubscribe, but never a bounce, a complaint or a block.
  if exists (select 1 from suppressions where workspace_id = m.workspace_id and email_clean = lower(m.to_email)
             and (not tx_plain or reason <> 'unsubscribed')) then
    return jsonb_build_object('reason', 'suppressed');
  end if;
  if exists (select 1 from erasures where workspace_id = m.workspace_id and value_hash = sha256(convert_to(lower(m.to_email), 'UTF8'))) then
    return jsonb_build_object('reason', 'erased');
  end if;

  -- A transactional email goes to the address the API named, with or without a contact.
  if tx_plain then return null; end if;

  -- A test goes only to a member of the workspace, at their sign-in address.
  if e.kind = 'test' then
    if not exists (select 1 from workspace_members wm join auth.users u on u.id = wm.user_id
                   where wm.workspace_id = m.workspace_id and lower(u.email) = lower(m.to_email)) then
      return jsonb_build_object('reason', 'not_member');
    end if;
    return null;
  end if;

  if m.contact_id is null then return jsonb_build_object('reason', 'no_contact'); end if;
  select * into c from contacts where id = m.contact_id;
  if c.id is null or c.deleted_at is not null then return jsonb_build_object('reason', 'no_contact'); end if;
  if c.email_clean is distinct from lower(m.to_email) then return jsonb_build_object('reason', 'email_changed'); end if;

  if not e.marketing then return null; end if;
  if c.email_check = 'invalid' then return jsonb_build_object('reason', 'invalid_address'); end if;
  if coalesce(trim(s.address), '') = '' then return jsonb_build_object('reason', 'no_address'); end if;

  select * into basis_row from consents where contact_id = c.id and channel = 'email' order by at desc, id desc limit 1;
  if basis_row.id is not null and basis_row.status = 'withdrawn' then return jsonb_build_object('reason', 'withdrawn'); end if;
  if basis_row.id is not null and basis_row.basis = 'none' then return jsonb_build_object('reason', 'no_basis'); end if;
  if (basis_row.id is null or basis_row.basis = 'legitimate_interest') and coalesce(c.country, '') <> 'US' then
    return jsonb_build_object('reason', 'no_basis');
  end if;

  if e.topic_id is not null then
    select status into sub_status from subscriptions where contact_id = c.id and topic_id = e.topic_id;
    select default_on into topic_on from topics where id = e.topic_id;
    if sub_status = 'unsubscribed' or (sub_status is null and not coalesce(topic_on, false)) then
      return jsonb_build_object('reason', 'not_subscribed');
    end if;
  end if;

  if no_limits then return null; end if;

  select count(*) into sent_recent from email_messages x join emails xe on xe.id = x.email_id
  where x.contact_id = c.id and xe.marketing and xe.kind <> 'test' and x.id <> m.id
    and x.sent_at > p_now - make_interval(days => s.cap_days);
  if sent_recent >= s.cap_count then return jsonb_build_object('reason', 'cap'); end if;

  if s.quiet_start <> s.quiet_end then
    tz := coalesce(nullif(c.timezone, ''), s.timezone);
    if local_hour(p_now, tz) is null then tz := s.timezone; end if;
    if local_hour(p_now, tz) is null then tz := 'UTC'; end if;
    h := local_hour(p_now, tz);
    if (s.quiet_start < s.quiet_end and h >= s.quiet_start and h < s.quiet_end)
       or (s.quiet_start > s.quiet_end and (h >= s.quiet_start or h < s.quiet_end)) then
      return jsonb_build_object('reason', 'quiet', 'retry_at', next_local_hour(p_now, tz, s.quiet_end));
    end if;
  end if;
  return null;
end;
$$;

-- As 174, but an email's own tags (emails.setup.utm) come before the workspace's: off turns them off for it, and each
-- of source, medium and campaign it names replaces the workspace's.
create or replace function public.email_link_tags(p_message uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when coalesce((e.setup->'utm'->>'on')::boolean, s.utm_on, true) then jsonb_build_object(
    'source', coalesce(nullif(btrim(e.setup->'utm'->>'source'), ''), s.utm_source, 'claritia'),
    'medium', coalesce(nullif(btrim(e.setup->'utm'->>'medium'), ''), s.utm_medium, 'email'),
    'campaign', coalesce(nullif(btrim(e.setup->'utm'->>'campaign'), ''), case
      when e.kind = 'journey' and w.name is not null then w.name
      else coalesce(nullif(e.name, ''), e.subject, 'email') end),
    'scope', coalesce(s.utm_scope, 'all'),
    'own', to_jsonb(array(
      select d from (
        select lower(domain) d from sending_domains where workspace_id = m.workspace_id
        union select lower(hostname) from link_domains where workspace_id = m.workspace_id and status = 'active') x
      where d is not null and d <> ''))) end
  from email_messages m
  join emails e on e.id = m.email_id
  left join send_settings s on s.workspace_id = m.workspace_id
  left join lateral (
    select x.name from workflows x
    where x.id = e.workflow_id or x.id = (select we.workflow_id from workflow_emails we where we.email_id = e.id limit 1)
    limit 1) w on true
  where m.id = p_message;
$$;

-- Performance and Recipients -------------------------------------------------------------------------------------------

-- How many had opened and clicked by each hour over the first 48 hours after the send time. Members.
create or replace function public.email_campaign_timeline(p_ws uuid, p_email uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  start timestamptz;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select coalesce(e.send_at, e.created_at) into start from emails e where e.id = p_email and e.workspace_id = p_ws and e.kind = 'broadcast';
  if start is null then raise exception 'Email not found'; end if;
  return jsonb_build_object('start', start, 'hours', (
    select coalesce(jsonb_agg(jsonb_build_object('h', h,
      'opened', (select count(*) from email_messages m where m.email_id = p_email and not coalesce(m.bot_open, false) and m.first_open_at < start + make_interval(hours => h)),
      'clicked', (select count(*) from email_messages m where m.email_id = p_email and m.first_click_at < start + make_interval(hours => h))) order by h), '[]')
    from generate_series(0, 48) h));
end;
$$;

-- Each person a campaign went to: their status, when they first opened and clicked, and how many clicks, newest first;
-- with the count for each status. p_status: all, opened, clicked, bounced, unsubscribed or waiting. Members.
create or replace function public.email_campaign_people(p_ws uuid, p_email uuid, p_status text default 'all', p_q text default null, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  q text := nullif(lower(btrim(coalesce(p_q, ''))), '');
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if not exists (select 1 from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast') then raise exception 'Email not found'; end if;
  if coalesce(p_status, 'all') not in ('all', 'opened', 'clicked', 'bounced', 'unsubscribed', 'waiting') then raise exception 'Pick a status'; end if;
  return (
    with r as (
      select m.id, m.contact_id, m.to_email, m.sent_at, m.first_click_at,
        case when not coalesce(m.bot_open, false) then m.first_open_at end as opened_at,
        case
          when m.unsubscribed_at is not null then 'unsubscribed'
          when m.status = 'complained' then 'complained'
          when m.status in ('bounced', 'rejected') then 'bounced'
          when m.first_click_at is not null then 'clicked'
          when m.first_open_at is not null and not coalesce(m.bot_open, false) then 'opened'
          when m.status = 'delivered' then 'delivered'
          when m.status = 'sent' then 'sent'
          when m.status = 'skipped' then 'skipped'
          when m.status in ('failed', 'unknown') then 'failed'
          else 'waiting' end as state
      from email_messages m where m.email_id = p_email
    ),
    picked as (
      select r.*, c.first_name, c.last_name from r left join contacts c on c.id = r.contact_id
      where (coalesce(p_status, 'all') = 'all'
          or (p_status = 'opened' and r.opened_at is not null)
          or (p_status = 'clicked' and r.first_click_at is not null)
          or (p_status = 'bounced' and r.state in ('bounced', 'complained'))
          or (p_status = 'unsubscribed' and r.state = 'unsubscribed')
          or (p_status = 'waiting' and r.state = 'waiting'))
        and (q is null or strpos(lower(r.to_email), q) > 0 or strpos(lower(concat_ws(' ', c.first_name, c.last_name)), q) > 0)
    )
    select jsonb_build_object(
      'counts', (select jsonb_build_object(
        'all', count(*),
        'opened', count(*) filter (where opened_at is not null),
        'clicked', count(*) filter (where first_click_at is not null),
        'bounced', count(*) filter (where state in ('bounced', 'complained')),
        'unsubscribed', count(*) filter (where state = 'unsubscribed'),
        'waiting', count(*) filter (where state = 'waiting')) from r),
      'total', (select count(*) from picked),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'contact', p.contact_id, 'email', p.to_email,
          'name', nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), 'status', p.state, 'sent_at', p.sent_at,
          'opened_at', p.opened_at, 'clicked_at', p.first_click_at,
          'clicks', (select count(*) from email_events ev where ev.message_id = p.id and ev.kind = 'clicked'))
          order by coalesce(p.first_click_at, p.opened_at, p.sent_at) desc nulls last, p.to_email)
        from (select * from picked order by coalesce(first_click_at, opened_at, sent_at) desc nulls last, to_email
              limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) p
      ), '[]'::jsonb))
  );
end;
$$;

revoke execute on function public.campaign_audience_rule(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.campaign_audience_rule(uuid, jsonb) to service_role;
revoke execute on function public.audience_rule_cond(jsonb, text) from public, anon, authenticated;
grant execute on function public.audience_rule_cond(jsonb, text) to service_role;
revoke execute on function public.email_campaign_send(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.email_campaign_send(uuid, uuid, uuid, jsonb) to service_role;
revoke execute on function public.email_guard(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.email_guard(uuid, timestamptz) to service_role;
revoke execute on function public.email_link_tags(uuid) from public, anon, authenticated;
grant execute on function public.email_link_tags(uuid) to service_role;
revoke execute on function public.email_campaign_preview(uuid, jsonb, uuid, boolean) from public, anon;
grant execute on function public.email_campaign_preview(uuid, jsonb, uuid, boolean) to authenticated, service_role;
revoke execute on function public.email_setup_save(uuid, uuid, jsonb) from public, anon;
grant execute on function public.email_setup_save(uuid, uuid, jsonb) to authenticated, service_role;
revoke execute on function public.email_campaign_timeline(uuid, uuid) from public, anon;
grant execute on function public.email_campaign_timeline(uuid, uuid) to authenticated, service_role;
revoke execute on function public.email_campaign_people(uuid, uuid, text, text, int, int) from public, anon;
grant execute on function public.email_campaign_people(uuid, uuid, text, text, int, int) to authenticated, service_role;
revoke execute on function public.audience_segment_save(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.audience_segment_save(uuid, uuid, text, jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';
