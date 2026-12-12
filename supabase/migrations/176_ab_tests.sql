-- A/B tests (docs/optimize-plan.md O3): a campaign can test up to four versions (A is the email as it is; B to D each
-- have their own subject and preview text, and their own content when they use another email from the group). A share
-- of the audience gets the test, split evenly; the rest wait (ab_hold, send_after infinity) until ab_pick picks the
-- version with the best rate after the wait and sends it to them. A tie or no signal sends A.

alter table public.emails add column if not exists ab jsonb;

create table if not exists public.email_variants (
  email_id uuid not null references public.emails (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  key text not null check (key in ('B', 'C', 'D')),
  subject text not null check (length(subject) between 1 and 300),
  preheader text not null default '' check (length(preheader) <= 300),
  html text not null check (length(html) <= 500000),
  text text not null default '',
  links text[] not null default '{}' check (cardinality(links) <= 500),
  source_email uuid references public.emails (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (email_id, key)
);
alter table public.email_variants enable row level security;
drop policy if exists "members read" on public.email_variants;
create policy "members read" on public.email_variants for select using (is_member(workspace_id));
revoke all on public.email_variants from anon;
revoke insert, update, delete on public.email_variants from authenticated;

-- Which version a message is in (null outside a test, and for the rest, who get the winner); the rest wait in ab_hold.
alter table public.email_messages
  add column if not exists variant text check (variant in ('A', 'B', 'C', 'D')),
  add column if not exists ab_hold boolean not null default false;
create index if not exists email_messages_variant on public.email_messages (email_id, variant) where variant is not null;

create or replace function public.email_campaign_send(p_ws uuid, p_user uuid, p_email uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  send_time timestamptz := coalesce(nullif(p_values->>'send_at', '')::timestamptz, now());
  want uuid[] := coalesce(array(select jsonb_array_elements_text(coalesce(p_values->'lists', '[]'))::uuid), '{}');
  everyone boolean := coalesce((p_values->>'everyone')::boolean, false);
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
begin
  if not exists (select 1 from workspace_members where workspace_id = p_ws and user_id = p_user) then raise exception 'Workspace not found'; end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast' for update;
  if e.id is null then raise exception 'Email not found'; end if;
  if e.status <> 'draft' then
    return jsonb_build_object('queued', (select count(*) from email_messages where email_id = e.id), 'status', e.status, 'already', true);
  end if;
  if coalesce(btrim(p_values->>'subject'), '') = '' then raise exception 'Add a subject'; end if;
  if coalesce(p_values->>'html', '') = '' then raise exception 'The email is empty'; end if;
  if not everyone and cardinality(want) = 0 then raise exception 'Pick who gets it'; end if;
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
  -- An A/B test (176): versions B to D beside A, a share of the audience split evenly, the winner after the wait.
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
    marketing = true,
    send_at = send_time,
    from_name = coalesce(sender_name, emails.from_name),
    from_email = coalesce(from_addr, emails.from_email),
    reply_to = coalesce(reply, emails.reply_to),
    spread_hours = spread,
    smart_send = smart,
    audience = jsonb_build_object('lists', to_jsonb(want), 'everyone', everyone),
    status = case when send_time > now() + interval '1 minute' then 'scheduled' else 'sending' end,
    updated_at = now()
  where id = e.id
  returning * into e;

  -- The test: each version gets per_version people, picked by a hash of the email and the person, so the split is even
  -- and the same on a repeat. Everyone else waits (ab_hold) with send_after infinity until the winner is picked.
  if ab_in is not null then
    select count(*) into aud_n from campaign_audience(p_ws, want, everyone);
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

    with aud as (select a.*, row_number() over (order by md5(e.id::text || a.id::text), a.id) - 1 as r from campaign_audience(p_ws, want, everyone) a)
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

  with aud as (select * from campaign_audience(p_ws, want, everyone)),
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
    if n > 0 then perform enqueue_job(p_ws, 'send', p_ws::text, '{}', greatest(0, extract(epoch from send_time - now())::int), 3); end if;
  end if;
  return n;
end;
$$;

create or replace function public.send_claim(p_ws uuid, p_limit int default 14) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s send_settings;
  room int;
  m record;
  g jsonb;
  out jsonb := '[]';
  d sending_domains;
  tries int;
  warm jsonb := '{}';
  cap int;
  left_n int;
begin
  -- One claim at a time per workspace: the warm-up and daily counts read what the last claim took.
  perform pg_advisory_xact_lock(hashtextextended('send_claim:' || p_ws::text, 0));
  update email_messages set status = 'unknown', error = 'The worker stopped mid-send; not sent again in case it went out'
  where workspace_id = p_ws and status = 'sending' and claimed_at < now() - interval '10 minutes';

  select * into s from send_settings where workspace_id = p_ws;
  if s.workspace_id is null or s.paused then return out; end if;
  room := s.per_day - (select count(*) from email_messages where workspace_id = p_ws and sent_at > now() - interval '1 day');
  -- The plan's emails this month: past it, messages stay queued (never skipped) until the month turns or an upgrade.
  room := least(room, coalesce(send_month_room(p_ws), room));
  if room <= 0 then return out; end if;

  for m in
    select x.id, x.to_email, x.contact_id, x.email_id, x.vars, x.from_name, x.reply_to, x.sender_user, e.kind, coalesce(x.variant, e.ab->>'winner') as variant, coalesce(e.from_email, s.from_email) as from_addr
    from email_messages x join emails e on e.id = x.email_id
    where x.workspace_id = p_ws and x.status = 'queued' and x.send_after <= now()
    -- Meeting, workflow and other emails first, so they never wait behind a big campaign.
    order by (e.kind = 'broadcast'), x.send_after, x.id
    limit least(greatest(coalesce(p_limit, 14), 1), room, 200)
    for update of x skip locked
  loop
    select * into d from verified_domain_for(p_ws, m.from_addr);
    cap := domain_warm_cap(coalesce(d.verified_at, d.created_at));
    if d.id is not null and cap is not null and not warm ? d.id::text then
      warm := warm || jsonb_build_object(d.id::text, greatest(cap - domain_sent_day(p_ws, d.domain), 0));
    end if;
    left_n := case when d.id is not null and warm ? d.id::text then (warm->>d.id::text)::int end;
    -- Warm-up: a campaign waits for the domain's room; everything else goes.
    if m.kind = 'broadcast' and left_n is not null and left_n <= 0 then
      update email_messages set send_after = now() + interval '1 hour' where id = m.id;
      continue;
    end if;
    g := email_guard(m.id);
    if g is null then
      update email_messages set status = 'sending', claimed_at = now(), attempts = attempts + 1 where id = m.id returning attempts into tries;
      if left_n is not null then warm := warm || jsonb_build_object(d.id::text, left_n - 1); end if;
      out := out || jsonb_build_array((
        select jsonb_build_object(
          'id', m.id, 'to', m.to_email, 'contact_id', m.contact_id, 'email_id', e.id, 'kind', e.kind, 'marketing', e.marketing,
          'subject', coalesce(v.subject, e.subject), 'preheader', coalesce(v.preheader, e.preheader), 'html', coalesce(v.html, e.html),
          'text', coalesce(v.text, e.text), 'links', to_jsonb(coalesce(v.links, e.links)), 'variant', m.variant,
          'from_name', coalesce(m.from_name, e.from_name, s.from_name), 'from_email', coalesce(e.from_email, s.from_email),
          'reply_to', coalesce(m.reply_to, s.reply_to), 'address', s.address, 'topic', (select name from topics where id = e.topic_id),
          'mail_from', d.mail_from, 'provider', case when d.provider = 'ses' and d.ses_status = 'verified' then 'ses' else 'resend' end, 'per_second', s.per_second, 'attempts', tries, 'vars', m.vars, 'sender_user', m.sender_user)
        from emails e left join email_variants v on v.email_id = e.id and v.key = m.variant where e.id = m.email_id));
    elsif g->>'reason' = 'quiet' then
      update email_messages set send_after = (g->>'retry_at')::timestamptz where id = m.id;
    else
      update email_messages set status = 'skipped', skip_reason = g->>'reason' where id = m.id;
    end if;
  end loop;
  return out;
end;
$$;

create or replace function public.email_click(p_message uuid, p_link int, p_human boolean, p_data jsonb default '{}') returns text
language plpgsql security definer set search_path = public as $$
declare
  m email_messages;
  url text;
  human boolean := p_human;
begin
  select * into m from email_messages where id = p_message;
  if m.id is null then return null; end if;
  -- The links of the version this message got (176), so a click index matches the HTML that was sent.
  select (coalesce(v.links, e.links))[p_link + 1] into url
  from emails e left join email_variants v on v.email_id = e.id and v.key = coalesce(m.variant, e.ab->>'winner')
  where e.id = m.email_id;
  if url is null then return null; end if;
  if m.sent_at is null or m.sent_at > now() - interval '10 seconds'
     or (select count(*) from email_events where message_id = m.id and kind = 'clicked' and at > now() - interval '5 seconds') >= 2 then
    human := false;
  end if;
  insert into email_events (workspace_id, message_id, kind, data)
  values (m.workspace_id, m.id, 'clicked', coalesce(p_data, '{}') || jsonb_build_object('link', p_link, 'human', human));
  if human and m.first_click_at is null then
    update email_messages set first_click_at = now() where id = m.id;
    if m.contact_id is not null then
      insert into contact_events (workspace_id, contact_id, kind, data, source)
      values (m.workspace_id, m.contact_id, 'email.clicked', jsonb_build_object('email_id', m.email_id, 'message_id', m.id, 'url', url), 'email');
    end if;
  end if;
  return url;
end;
$$;

-- Each version's rate in the test: of the messages that went out, the share opened or clicked (the test's pick).
create or replace function public.email_ab_rates(p_email uuid) returns table (key text, sent int, hits int, rate numeric)
language sql stable security definer set search_path = public as $$
  select m.variant, count(*) filter (where m.sent_at is not null)::int,
    count(*) filter (where m.sent_at is not null and case when e.ab->>'by' = 'opens' then m.first_open_at is not null else m.first_click_at is not null end)::int,
    coalesce(count(*) filter (where m.sent_at is not null and case when e.ab->>'by' = 'opens' then m.first_open_at is not null else m.first_click_at is not null end)::numeric
      / nullif(count(*) filter (where m.sent_at is not null), 0), 0)
  from email_messages m join emails e on e.id = m.email_id
  where m.email_id = p_email and m.variant is not null
  group by m.variant, e.ab;
$$;

-- Pick the winner (job ab_pick, at the end of the wait). Locks the email, so two jobs at once pick once; a winner
-- already picked is returned as it is. While the campaign is paused, or when fewer than half the test went out
-- (warm-up held them), it waits an hour (up to 24 hours past the pick time while not paused). Rates count messages
-- that went out. The best rate wins; a tie goes to the earlier version, and no opens or clicks at all to A.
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
  select count(*) filter (where sent_at is not null), count(*) into went, test_n from email_messages where email_id = e.id and variant is not null;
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

-- Campaigns (152) with the Testing state and the test.
drop function if exists public.email_campaigns(uuid);
create or replace function public.email_campaigns(p_ws uuid) returns table (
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
  where e.workspace_id = p_ws and e.kind = 'broadcast' and e.status <> 'archived'
  group by e.id
  order by coalesce(min(m.sent_at), e.send_at, e.updated_at) desc
  limit 200;
$$;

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
    'counts', (select to_jsonb(c) from email_campaigns(p_ws) c where c.id = e.id),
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

revoke execute on function public.email_campaign_send(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.email_campaign_send(uuid, uuid, uuid, jsonb) to service_role;
revoke execute on function public.email_campaign_pause(uuid, uuid, boolean) from public, anon;
grant execute on function public.email_campaign_pause(uuid, uuid, boolean) to authenticated, service_role;
revoke execute on function public.send_claim(uuid, int) from public, anon, authenticated;
grant execute on function public.send_claim(uuid, int) to service_role;
revoke execute on function public.email_click(uuid, int, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.email_click(uuid, int, boolean, jsonb) to service_role;
revoke execute on function public.email_ab_rates(uuid) from public, anon, authenticated;
revoke execute on function public.email_ab_pick(uuid) from public, anon, authenticated;
grant execute on function public.email_ab_pick(uuid) to service_role;
revoke execute on function public.email_campaigns(uuid) from public, anon;
grant execute on function public.email_campaigns(uuid) to authenticated, service_role;
revoke execute on function public.email_campaign_results(uuid, uuid) from public, anon;
grant execute on function public.email_campaign_results(uuid, uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
