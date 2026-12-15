-- Newsletters v4, stage K-C (docs/transactional-newsletter-v4-plan.md K4 to K6, docs/v4-kc.md): A/B tests on posts,
-- the resend to people who didn't open, and sending in each reader's time zone.
--   post_send        the publish step's send. It calls email_campaign_send (176) as it is, then, in the same
--                    transaction (so the worker can't take a message early), splits the messages for a test or
--                    holds them for their time zone.
--   A/B test (K4)    subject (2 to 5 titles) or content (A and B). 15% of readers get each version with 2 versions,
--                    10% each with 3 to 5; the rest wait (ab_hold, send_after infinity). The wait is 30 minutes to
--                    4 hours in 30-minute steps. The winner is picked by ab_pick (email_ab_pick, 176) by opens for a
--                    subject test and by clicks for a content test; email_ab_rates now leaves out machine opens
--                    (bot_open, 183), for campaigns too. Unsubscribe links aren't tracked links, so they never count as
--                    clicks. post_ab_stop picks the leading version now and sends it to the rest, once.
--                    Version B of a content test is a copy of the post (emails.ab_of) edited in the writer; it stays
--                    off the posts list, the archive and Email › Campaigns.
--   Resend (K5)      post_resend_schedule makes the resend ("Resending: <title>" unless changed) for now or up to 14
--                    days ahead, once per post, never for a web-only post. The job post_resend counts the people who
--                    didn't open at send time (post_resend_go). post_report_extras gives the report both sends added up.
--   Time zones (K6)  contacts.timezone (033) is the reader's zone: set from their newest booking (meetings.guest_tz),
--                    their newest form fill (the browser's zone, hidden.tz) and, when it's empty, their country when the
--                    country has one zone. A send at the same wall time everywhere is at least 30 hours ahead in the
--                    newsletter's zone (ws_tz), Starter and up, and never with a test. Each reader's zone is read once,
--                    when the send is made: the message gets its slot's time and utc_offset_min, and waits (ab_hold) for
--                    its slot. One email_send_slots row and one send_slot job per UTC offset; post_slot_go lets the
--                    slot's readers go, once, and a retry of it does nothing more. The send sweeper (sends_due) still
--                    sends a message whose slot time came if its job never ran.
-- Safe to run twice.

-- Version E, for 5-version subject tests.
do $$
declare
  r record;
begin
  for r in
    select c.conname, c.conrelid::regclass::text as t
    from pg_constraint c
    where c.contype = 'c' and c.conrelid in ('public.email_variants'::regclass, 'public.email_messages'::regclass)
      and pg_get_constraintdef(c.oid) ~ '(key|variant)' and pg_get_constraintdef(c.oid) ~ '''D'''
  loop
    execute format('alter table %s drop constraint %I', r.t, r.conname);
  end loop;
end;
$$;
alter table public.email_variants add constraint email_variants_key_check check (key in ('B', 'C', 'D', 'E'));
alter table public.email_messages add constraint email_messages_variant_check check (variant in ('A', 'B', 'C', 'D', 'E'));

alter table public.emails
  add column if not exists ab_of uuid references public.emails (id) on delete cascade,
  add column if not exists local_time timestamp;
create unique index if not exists emails_ab_of on public.emails (ab_of) where ab_of is not null;
alter table public.email_messages add column if not exists utc_offset_min int check (utc_offset_min between -720 and 840);

create table if not exists public.email_send_slots (
  email_id uuid not null references public.emails (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  utc_offset_min int not null check (utc_offset_min between -720 and 840),
  at timestamptz not null,
  people int not null default 0,
  status text not null default 'waiting' check (status in ('waiting', 'sent', 'canceled')),
  sent_at timestamptz,
  primary key (email_id, utc_offset_min)
);
create index if not exists email_send_slots_ws on public.email_send_slots (workspace_id);
alter table public.email_send_slots enable row level security;
drop policy if exists "members read" on public.email_send_slots;
create policy "members read" on public.email_send_slots for select using (is_member(workspace_id));
revoke all on public.email_send_slots from anon;
revoke insert, update, delete on public.email_send_slots from authenticated;

-- Zones ----------------------------------------------------------------------------------------------------------------

-- A zone name Postgres knows, or null.
create or replace function public.zone_known(p text) returns text
language sql stable set search_path = public as $$
  select name from pg_timezone_names where name = nullif(btrim(p), '') and length(p) <= 60 limit 1;
$$;

-- The zone of a country with only one (ISO code), or null.
create or replace function public.country_one_zone(p_code text) returns text
language sql immutable set search_path = public as $$
  select case upper(coalesce(p_code, ''))
    when 'GB' then 'Europe/London' when 'IE' then 'Europe/Dublin' when 'FR' then 'Europe/Paris' when 'DE' then 'Europe/Berlin'
    when 'IT' then 'Europe/Rome' when 'NL' then 'Europe/Amsterdam' when 'BE' then 'Europe/Brussels' when 'LU' then 'Europe/Luxembourg'
    when 'CH' then 'Europe/Zurich' when 'AT' then 'Europe/Vienna' when 'SE' then 'Europe/Stockholm' when 'NO' then 'Europe/Oslo'
    when 'DK' then 'Europe/Copenhagen' when 'FI' then 'Europe/Helsinki' when 'PL' then 'Europe/Warsaw' when 'CZ' then 'Europe/Prague'
    when 'SK' then 'Europe/Bratislava' when 'HU' then 'Europe/Budapest' when 'RO' then 'Europe/Bucharest' when 'BG' then 'Europe/Sofia'
    when 'GR' then 'Europe/Athens' when 'HR' then 'Europe/Zagreb' when 'SI' then 'Europe/Ljubljana' when 'RS' then 'Europe/Belgrade'
    when 'IS' then 'Atlantic/Reykjavik' when 'TR' then 'Europe/Istanbul' when 'IL' then 'Asia/Jerusalem' when 'AE' then 'Asia/Dubai'
    when 'SA' then 'Asia/Riyadh' when 'QA' then 'Asia/Qatar' when 'IN' then 'Asia/Kolkata' when 'PK' then 'Asia/Karachi'
    when 'BD' then 'Asia/Dhaka' when 'LK' then 'Asia/Colombo' when 'NP' then 'Asia/Kathmandu' when 'CN' then 'Asia/Shanghai'
    when 'HK' then 'Asia/Hong_Kong' when 'TW' then 'Asia/Taipei' when 'JP' then 'Asia/Tokyo' when 'KR' then 'Asia/Seoul'
    when 'SG' then 'Asia/Singapore' when 'MY' then 'Asia/Kuala_Lumpur' when 'PH' then 'Asia/Manila' when 'TH' then 'Asia/Bangkok'
    when 'VN' then 'Asia/Ho_Chi_Minh' when 'EG' then 'Africa/Cairo' when 'ZA' then 'Africa/Johannesburg' when 'NG' then 'Africa/Lagos'
    when 'KE' then 'Africa/Nairobi' when 'GH' then 'Africa/Accra' when 'MA' then 'Africa/Casablanca' when 'AR' then 'America/Argentina/Buenos_Aires'
    when 'CO' then 'America/Bogota' when 'PE' then 'America/Lima' when 'VE' then 'America/Caracas' when 'UY' then 'America/Montevideo'
    when 'CR' then 'America/Costa_Rica' when 'GT' then 'America/Guatemala' when 'PA' then 'America/Panama' when 'DO' then 'America/Santo_Domingo'
    when 'JM' then 'America/Jamaica' when 'PR' then 'America/Puerto_Rico'
  end;
$$;

-- A reader's zone from a booking or a form fill: the newest one wins. An unknown name changes nothing.
create or replace function public.contact_zone_set(p_contact uuid, p_zone text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  z text := zone_known(p_zone);
begin
  if p_contact is null or z is null then return false; end if;
  update contacts set timezone = z where id = p_contact and timezone is distinct from z;
  return found;
end;
$$;

create or replace function public.meetings_zone_to_contact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.contact_id is not null and new.guest_tz is not null then perform contact_zone_set(new.contact_id, new.guest_tz); end if;
  return new;
end;
$$;
drop trigger if exists meetings_zone_to_contact on public.meetings;
create trigger meetings_zone_to_contact after insert or update of contact_id on public.meetings
  for each row execute function public.meetings_zone_to_contact();

create or replace function public.submissions_zone_to_contact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.contact_id is not null and new.hidden ? 'tz' then perform contact_zone_set(new.contact_id, new.hidden->>'tz'); end if;
  return new;
end;
$$;
drop trigger if exists submissions_zone_to_contact on public.submissions;
create trigger submissions_zone_to_contact after insert or update of contact_id on public.submissions
  for each row execute function public.submissions_zone_to_contact();

-- Readers with no zone yet take their newest booking's.
update contacts c set timezone = x.tz
from (
  select distinct on (m.contact_id) m.contact_id, z.name as tz
  from meetings m join pg_timezone_names z on z.name = m.guest_tz
  where m.contact_id is not null
  order by m.contact_id, m.created_at desc
) x
where c.id = x.contact_id and c.timezone is null;

-- A/B ------------------------------------------------------------------------------------------------------------------

-- Each version's rate in the test (176), counting only people: an open by Apple Mail privacy or a scanner (bot_open)
-- isn't an open here.
create or replace function public.email_ab_rates(p_email uuid) returns table (key text, sent int, hits int, rate numeric)
language sql stable security definer set search_path = public as $$
  select m.variant, count(*) filter (where m.sent_at is not null)::int,
    count(*) filter (where m.sent_at is not null and case when e.ab->>'by' = 'opens' then m.first_open_at is not null and not m.bot_open else m.first_click_at is not null end)::int,
    coalesce(count(*) filter (where m.sent_at is not null and case when e.ab->>'by' = 'opens' then m.first_open_at is not null and not m.bot_open else m.first_click_at is not null end)::numeric
      / nullif(count(*) filter (where m.sent_at is not null), 0), 0)
  from email_messages m join emails e on e.id = m.email_id
  where m.email_id = p_email and m.variant is not null
  group by m.variant, e.ab;
$$;

-- The highest number of versions a plan can test by subject (Free 2, Starter 4, Pro and up 5).
create or replace function public.post_test_max(p_plan text) returns int
language sql immutable set search_path = public as $$
  select case plan_rank(p_plan) when 0 then 2 when 1 then 4 else 5 end;
$$;

-- Version B of a content test: a copy of the post, made once, opened in the writer. Off every list (ab_of).
create or replace function public.post_ab_copy(p_email uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  cid uuid;
begin
  select * into e from emails where id = p_email and kind = 'broadcast' for update;
  if e.id is null or not is_member(e.workspace_id) or e.topic_id is null then raise exception 'Post not found'; end if;
  if e.ab_of is not null then return e.id; end if;
  if e.status <> 'draft' then raise exception 'This post is already out'; end if;
  if plan_rank(workspace_plan(e.workspace_id)) < 2 then raise exception 'Content tests are on Pro and up'; end if;
  select id into cid from emails where ab_of = e.id;
  if cid is not null then
    update emails set status = 'draft' where id = cid and status <> 'draft';
    return cid;
  end if;
  insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, created_by, updated_by, archive_hidden, ab_of)
  values (e.workspace_id, left(coalesce(nullif(e.name, ''), 'Post') || ' (B)', 200), 'broadcast', e.subject, coalesce(e.preheader, ''), '', '',
          e.doc, 'draft', auth.uid(), auth.uid(), true, e.id)
  returning id into cid;
  return cid;
end;
$$;

-- The publish step's send (K4, K6). p_values is email_campaign_send's, plus:
--   test        { kind: subject | content, minutes: 30..240, versions: [{ subject, preheader, html, text, links, source_email }] }
--               (versions are B to E; A is the post)
--   local_time  the wall time ('2026-12-20T09:00') to send at in each reader's zone
-- Answers email_campaign_send's answer, plus send_at (the first time anything goes), and test or slots.
create or replace function public.post_send(p_ws uuid, p_user uuid, p_email uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  t jsonb := nullif(p_values->'test', 'null');
  lt timestamp := nullif(p_values->>'local_time', '')::timestamp;
  plan_n int := plan_rank(workspace_plan(p_ws));
  t_kind text;
  versions jsonb;
  n_versions int;
  minutes int;
  share int;
  aud_n int;
  per_version int;
  nz text;
  first_at timestamptz;
  res jsonb;
  v jsonb;
  s record;
  slots int := 0;
begin
  if not exists (select 1 from workspace_members where workspace_id = p_ws and user_id = p_user) then raise exception 'Workspace not found'; end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast' for update;
  if e.id is null then raise exception 'Email not found'; end if;
  if e.ab_of is not null then raise exception 'This is version B of a test'; end if;
  if e.status <> 'draft' then
    return jsonb_build_object('queued', (select count(*) from email_messages where email_id = e.id), 'status', e.status, 'already', true);
  end if;

  if t is not null then
    t_kind := coalesce(t->>'kind', '');
    versions := coalesce(t->'versions', '[]');
    if t_kind not in ('subject', 'content') then raise exception 'Test the subject or the content'; end if;
    if jsonb_typeof(versions) <> 'array' or jsonb_array_length(versions) < 1 then raise exception 'Add a second version'; end if;
    n_versions := jsonb_array_length(versions) + 1;
    if lt is not null then raise exception 'A test can''t send in each reader''s time zone'; end if;
    if t_kind = 'subject' and n_versions > 5 then raise exception 'Test up to 5 titles'; end if;
    if t_kind = 'subject' and n_versions > post_test_max(workspace_plan(p_ws)) then
      raise exception 'Your plan tests up to % titles', post_test_max(workspace_plan(p_ws));
    end if;
    if t_kind = 'content' and n_versions <> 2 then raise exception 'A content test has versions A and B'; end if;
    if t_kind = 'content' and plan_n < 2 then raise exception 'Content tests are on Pro and up'; end if;
    minutes := coalesce(nullif(t->>'minutes', '')::int, 240);
    if minutes < 30 or minutes > 240 or minutes % 30 <> 0 then raise exception 'Pick a test time of 30 minutes to 4 hours'; end if;
    for v in select value from jsonb_array_elements(versions) loop
      if coalesce(btrim(v->>'subject'), '') = '' then raise exception 'Add a title to each version'; end if;
      if coalesce(v->>'html', '') = '' then raise exception 'The email is empty'; end if;
    end loop;
    if t_kind = 'subject' and (select count(distinct lower(btrim(x))) from (
          select p_values->>'subject' as x union all select value->>'subject' from jsonb_array_elements(versions)) q) < n_versions then
      raise exception 'Give each version its own title';
    end if;
  end if;

  if lt is not null then
    if plan_n < 1 then raise exception 'Each reader''s time zone is on Starter and up'; end if;
    nz := coalesce(zone_known(ws_tz(p_ws)), 'UTC');
    if (lt at time zone nz) < now() + interval '30 hours' then raise exception 'Pick a time at least 30 hours ahead'; end if;
    if (lt at time zone nz) > now() + interval '1 year' then raise exception 'Pick a time within a year'; end if;
    -- The earliest it can be anywhere (UTC+14); moved to the first real slot below.
    p_values := p_values || jsonb_build_object('send_at', lt at time zone 'Etc/GMT-14');
  end if;

  res := email_campaign_send(p_ws, p_user, p_email, (p_values - 'test' - 'local_time') || '{"ab": null}'::jsonb);
  if coalesce((res->>'already')::boolean, false) then return res; end if;
  select * into e from emails where id = p_email;

  if t is not null then
    select count(*) into aud_n from email_messages where email_id = e.id;
    share := case when n_versions = 2 then 15 else 10 end;
    per_version := floor(aud_n * share / 100.0);
    if per_version < 1 then raise exception 'Too few readers for a test'; end if;
    delete from email_variants where email_id = e.id;
    insert into email_variants (email_id, workspace_id, key, subject, preheader, html, text, links, source_email)
    select e.id, p_ws, chr(66 + (o - 1)::int), left(btrim(x->>'subject'), 300), left(coalesce(x->>'preheader', e.preheader, ''), 300), x->>'html',
      coalesce(x->>'text', ''), coalesce(array(select jsonb_array_elements_text(coalesce(x->'links', '[]'))), '{}'), nullif(x->>'source_email', '')::uuid
    from jsonb_array_elements(versions) with ordinality as q(x, o);
    update emails set ab = jsonb_build_object('post', true, 'kind', t_kind, 'share', share, 'wait_minutes', minutes,
      'by', case when t_kind = 'subject' then 'opens' else 'clicks' end, 'versions', n_versions, 'per_version', per_version,
      'pick_at', e.send_at + make_interval(mins => minutes))
    where id = e.id returning * into e;
    -- Split by a hash of the post and the reader: even, and the same on a repeat. Everyone else waits for the winner.
    with r as (
      select id, row_number() over (order by md5(e.id::text || coalesce(contact_id::text, to_email)), id) - 1 as i
      from email_messages where email_id = e.id
    )
    update email_messages m set
      variant = case when r.i < per_version * n_versions then chr(65 + (r.i % n_versions)::int) end,
      ab_hold = r.i >= per_version * n_versions,
      send_after = case when r.i < per_version * n_versions then m.send_after else 'infinity'::timestamptz end
    from r where m.id = r.id;
    perform enqueue_job(p_ws, 'ab_pick', e.id::text, jsonb_build_object('email', e.id),
      greatest(0, ceil(extract(epoch from (e.ab->>'pick_at')::timestamptz - now()))::int), 5);
    return res || jsonb_build_object('send_at', e.send_at, 'test', per_version * n_versions);
  end if;
  update emails set ab = null where id = e.id and ab is not null;

  if lt is not null then
    -- Each reader's zone, read once now: theirs, their country's, or the newsletter's.
    with z as (
      select m.id, coalesce(z1.name, z2.name, nz) as tz
      from email_messages m
      left join contacts c on c.id = m.contact_id
      left join pg_timezone_names z1 on z1.name = c.timezone
      left join pg_timezone_names z2 on z2.name = country_one_zone(c.country)
      where m.email_id = e.id
    )
    update email_messages m set
      utc_offset_min = round(extract(epoch from (lt - ((lt at time zone z.tz) at time zone 'UTC'))) / 60)::int,
      send_after = lt at time zone z.tz,
      ab_hold = true
    from z where m.id = z.id;
    delete from email_send_slots where email_id = e.id;
    insert into email_send_slots (email_id, workspace_id, utc_offset_min, at, people)
    select e.id, p_ws, utc_offset_min, min(send_after), count(*) from email_messages where email_id = e.id group by utc_offset_min;
    select min(at) into first_at from email_send_slots where email_id = e.id;
    update emails set local_time = lt, send_at = first_at,
      status = case when first_at > now() + interval '1 minute' then 'scheduled' else status end
    where id = e.id;
    for s in select * from email_send_slots where email_id = e.id loop
      perform enqueue_job(p_ws, 'send_slot', e.id::text || ':' || s.utc_offset_min, jsonb_build_object('email', e.id, 'offset', s.utc_offset_min),
        greatest(0, ceil(extract(epoch from s.at - now()))::int), 5);
      slots := slots + 1;
    end loop;
    return res || jsonb_build_object('send_at', first_at, 'slots', slots);
  end if;
  update emails set local_time = null where id = e.id and local_time is not null;
  delete from email_send_slots where email_id = e.id;
  return res || jsonb_build_object('send_at', e.send_at);
end;
$$;

-- Stop test (K4): the leading version goes to everyone still waiting, now. Picks once: a winner already picked is
-- answered as it is, so a second Stop or the ab_pick job after it sends nothing more.
create or replace function public.post_ab_stop(p_email uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  best record;
  top_n int;
  why text;
  n int;
begin
  select * into e from emails where id = p_email and kind = 'broadcast' for update;
  if e.id is null or not is_member(e.workspace_id) then raise exception 'Post not found'; end if;
  if e.ab is null then raise exception 'This post has no test'; end if;
  if e.ab ? 'winner' then return e.ab; end if;
  if e.status not in ('scheduled', 'sending') then raise exception 'This post isn''t sending'; end if;
  if coalesce(e.send_at, now()) > now() then raise exception 'The test hasn''t started'; end if;
  select * into best from email_ab_rates(e.id) order by rate desc, key limit 1;
  select count(*) into top_n from email_ab_rates(e.id) where rate = best.rate;
  why := case when best.key is null or coalesce(best.hits, 0) = 0 then 'no_signal' when top_n > 1 then 'tie' else 'best_rate' end;
  update emails set ab = ab || jsonb_build_object('winner', case when why = 'no_signal' then 'A' else best.key end, 'picked_at', now(),
      'reason', why, 'stopped', true),
    updated_at = now()
  where id = e.id returning * into e;
  update email_messages set ab_hold = false, send_after = case when e.paused_at is null then now() else 'infinity'::timestamptz end
  where email_id = e.id and ab_hold and status = 'queued';
  get diagnostics n = row_count;
  if n > 0 then perform enqueue_job(e.workspace_id, 'send', e.workspace_id::text, '{}', 0, 3); end if;
  return e.ab;
end;
$$;

-- Time zone slots (K6) -------------------------------------------------------------------------------------------------

-- Job send_slot: one UTC offset's readers go. Locks the slot, so two runs at once send once; a slot already sent, or a
-- post sent back to draft, does nothing. Early (a job left from a schedule that changed): waits for its time.
create or replace function public.post_slot_go(p_email uuid, p_offset int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  s email_send_slots;
  n int;
begin
  select * into e from emails where id = p_email for update;
  select * into s from email_send_slots where email_id = p_email and utc_offset_min = p_offset for update;
  if e.id is null or s.email_id is null then return jsonb_build_object('gone', true); end if;
  if s.status <> 'waiting' then return jsonb_build_object('done', true, 'status', s.status); end if;
  if e.status not in ('scheduled', 'sending') then
    update email_send_slots set status = 'canceled' where email_id = s.email_id and utc_offset_min = s.utc_offset_min;
    return jsonb_build_object('canceled', true);
  end if;
  if now() < s.at - interval '5 seconds' then
    perform enqueue_job(e.workspace_id, 'send_slot', e.id::text || ':' || s.utc_offset_min, jsonb_build_object('email', e.id, 'offset', s.utc_offset_min),
      ceil(extract(epoch from s.at - now()))::int, 5);
    return jsonb_build_object('waiting', true);
  end if;
  update email_messages set ab_hold = false, send_after = case when e.paused_at is null then least(send_after, now()) else 'infinity'::timestamptz end
  where email_id = e.id and utc_offset_min = s.utc_offset_min and ab_hold and status = 'queued';
  get diagnostics n = row_count;
  update email_send_slots set status = 'sent', sent_at = now() where email_id = s.email_id and utc_offset_min = s.utc_offset_min;
  update emails set status = 'sending', updated_at = now() where id = e.id and status = 'scheduled';
  perform enqueue_job(e.workspace_id, 'send', e.workspace_id::text, '{}', 0, 3);
  return jsonb_build_object('released', n);
end;
$$;

-- Resend (K5) ----------------------------------------------------------------------------------------------------------

-- Schedule the resend to people who didn't open: now (p_at null) or up to 14 days ahead. Once per post: a resend that
-- went (or is going) can't be made again; a draft from the older Resend button (183) is reused.
create or replace function public.post_resend_schedule(p_email uuid, p_subject text, p_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
  at timestamptz := greatest(coalesce(p_at, now()), now());
  subj text := left(btrim(coalesce(nullif(btrim(p_subject), ''), 'Resending: ' || coalesce(nullif(e.subject, ''), e.name))), 300);
  r emails;
  v email_variants;
  rid uuid;
  who int;
begin
  if e.resend_of is not null then raise exception 'This is already a resend'; end if;
  if e.ab_of is not null then raise exception 'Post not found'; end if;
  if exists (select 1 from posts where email_id = e.id and audience = 'web') then raise exception 'A web-only post has no email to resend'; end if;
  if issue_sent_at(e.id) is null then raise exception 'This post hasn''t gone out yet'; end if;
  if exists (select 1 from email_messages where email_id = e.id and status in ('queued', 'sending')) then
    raise exception 'Wait until the post has gone to everyone';
  end if;
  if p_at is not null and p_at < now() - interval '1 minute' then raise exception 'Pick a time in the future'; end if;
  if at > now() + interval '14 days' then raise exception 'Pick a time within 14 days'; end if;
  perform pg_advisory_xact_lock(hashtextextended('newsletter-resend-issue:' || e.id::text, 0));
  select * into r from emails where resend_of = e.id for update;
  if r.id is not null and r.status <> 'draft' then raise exception 'This post was already resent'; end if;
  select count(*) into who from newsletter_nonopeners(e.id);
  if who = 0 then raise exception 'Everyone who can get it opened it'; end if;
  -- What the readers got: the winner of a test, or the post.
  select * into v from email_variants where email_id = e.id and key = e.ab->>'winner';
  if r.id is null then
    insert into emails (workspace_id, name, kind, subject, preheader, html, text, links, doc, status, created_by, group_id, topic_id,
                        archive_hidden, resend_of, marketing, from_name, from_email, reply_to, send_at)
    values (e.workspace_id, left(coalesce(nullif(e.name, ''), 'Post') || ' (resend)', 200), 'broadcast', subj,
            coalesce(v.preheader, e.preheader, ''), coalesce(v.html, e.html), coalesce(v.text, e.text, ''), coalesce(v.links, e.links), e.doc,
            'scheduled', auth.uid(), e.group_id, e.topic_id, true, e.id, true, e.from_name, e.from_email, e.reply_to, at)
    returning id into rid;
  else
    update emails set subject = subj, preheader = coalesce(v.preheader, e.preheader, ''), html = coalesce(v.html, e.html),
      text = coalesce(v.text, e.text, ''), links = coalesce(v.links, e.links), topic_id = e.topic_id, archive_hidden = true, marketing = true,
      from_name = e.from_name, from_email = e.from_email, reply_to = e.reply_to, send_at = at, status = 'scheduled', updated_at = now()
    where id = r.id returning id into rid;
  end if;
  perform enqueue_job(e.workspace_id, 'post_resend', rid::text, jsonb_build_object('email', rid), greatest(0, ceil(extract(epoch from at - now()))::int), 5);
  return jsonb_build_object('id', rid, 'at', at, 'people', who, 'subject', subj);
end;
$$;

-- Take back a resend that hasn't gone yet.
create or replace function public.post_resend_cancel(p_email uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
  r emails;
begin
  perform pg_advisory_xact_lock(hashtextextended('newsletter-resend-issue:' || e.id::text, 0));
  select * into r from emails where resend_of = e.id for update;
  if r.id is null or r.status <> 'scheduled' then return false; end if;
  if exists (select 1 from email_messages where email_id = r.id) then raise exception 'The resend already started'; end if;
  delete from emails where id = r.id;
  return true;
end;
$$;

-- Job post_resend: the people who didn't open, counted now, get the resend. Runs once: a resend that isn't scheduled
-- anymore does nothing, and each person has one message (dedupe).
create or replace function public.post_resend_go(p_resend uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r emails;
  n int;
begin
  select * into r from emails where id = p_resend for update;
  if r.id is null or r.resend_of is null or r.status <> 'scheduled' then return jsonb_build_object('done', true); end if;
  if now() < r.send_at - interval '5 seconds' then
    perform enqueue_job(r.workspace_id, 'post_resend', r.id::text, jsonb_build_object('email', r.id), ceil(extract(epoch from r.send_at - now()))::int, 5);
    return jsonb_build_object('waiting', true);
  end if;
  insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, send_after, vars, reply_to)
  select r.workspace_id, r.id, c.id, c.email_clean, r.id::text || ':' || c.id::text, now(),
    jsonb_build_object('first_name', c.first_name, 'last_name', c.last_name, 'title', c.title,
      'company', (select k.name from companies k where k.id = c.company_id)),
    r.reply_to
  from (select distinct x from newsletter_nonopeners(r.resend_of) x) q
  join contacts c on c.id = q.x and c.email_clean is not null
  on conflict (workspace_id, dedupe) do nothing;
  get diagnostics n = row_count;
  update emails set status = case when n > 0 then 'sending' else 'sent' end, updated_at = now() where id = r.id;
  if n > 0 then perform enqueue_job(r.workspace_id, 'send', r.workspace_id::text, '{}', 0, 3); end if;
  return jsonb_build_object('queued', n);
end;
$$;

-- The report's K4 to K6 parts: the test's versions with the winner, the time zone slots, and the resend with both sends
-- added up (people, so a reader who opened both counts once).
create or replace function public.post_report_extras(p_email uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
  r emails;
  one jsonb;
begin
  select * into r from emails where resend_of = e.id;
  one := jsonb_build_object('sent', 0, 'opened', 0, 'clicked', 0);
  return jsonb_build_object(
    'web_only', exists (select 1 from posts where email_id = e.id and audience = 'web'),
    'test', case when e.ab is null then null else e.ab || jsonb_build_object('versions_list', coalesce((
      select jsonb_agg(jsonb_build_object('key', x.k, 'subject', coalesce(v.subject, e.subject), 'sent', coalesce(q.sent, 0),
        'opened', coalesce(q.opened, 0), 'clicked', coalesce(q.clicked, 0)) order by x.k)
      from (select chr(64 + g) as k from generate_series(1, coalesce((e.ab->>'versions')::int, 2)) g) x
      left join email_variants v on v.email_id = e.id and v.key = x.k
      left join lateral (
        select count(*) filter (where m.sent_at is not null)::int as sent,
          count(*) filter (where m.first_open_at is not null and not m.bot_open)::int as opened,
          count(*) filter (where m.first_click_at is not null)::int as clicked
        from email_messages m where m.email_id = e.id and m.variant = x.k) q on true), '[]'),
      'waiting', (select count(*) from email_messages where email_id = e.id and ab_hold and status = 'queued')) end,
    'local_time', e.local_time,
    'slots', coalesce((select jsonb_agg(jsonb_build_object('offset', s.utc_offset_min, 'at', s.at, 'people', s.people, 'status', s.status) order by s.at)
      from email_send_slots s where s.email_id = e.id), '[]'),
    'resend', case when r.id is null then null else jsonb_build_object('id', r.id, 'status', r.status, 'subject', r.subject, 'at', r.send_at) end,
    'nonopeners', case when e.resend_of is null and r.id is null then (select count(*) from newsletter_nonopeners(e.id)) end,
    'sends', jsonb_build_object(
      'post', coalesce((select jsonb_build_object('sent', count(*) filter (where sent_at is not null),
        'opened', count(*) filter (where first_open_at is not null and not bot_open), 'clicked', count(*) filter (where first_click_at is not null))
        from email_messages where email_id = e.id), one),
      'resend', case when r.id is null then null else coalesce((select jsonb_build_object('sent', count(*) filter (where sent_at is not null),
        'opened', count(*) filter (where first_open_at is not null and not bot_open), 'clicked', count(*) filter (where first_click_at is not null))
        from email_messages where email_id = r.id), one) end,
      'total', (select jsonb_build_object('sent', count(distinct contact_id) filter (where sent_at is not null),
        'opened', count(distinct contact_id) filter (where first_open_at is not null and not bot_open),
        'clicked', count(distinct contact_id) filter (where first_click_at is not null))
        from email_messages where email_id in (e.id, r.id)))
  );
end;
$$;

-- Lists that leave out version B copies -----------------------------------------------------------------------------

-- Email › Campaigns (176) as it was, without version B copies (ab_of).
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
  where e.workspace_id = p_ws and e.kind = 'broadcast' and e.status <> 'archived' and e.ab_of is null
  group by e.id
  order by coalesce(min(m.sent_at), e.send_at, e.updated_at) desc
  limit 200;
$$;

revoke execute on function public.zone_known(text) from public, anon, authenticated;
revoke execute on function public.contact_zone_set(uuid, text) from public, anon, authenticated;
revoke execute on function public.meetings_zone_to_contact() from public, anon, authenticated;
revoke execute on function public.submissions_zone_to_contact() from public, anon, authenticated;
revoke execute on function public.email_ab_rates(uuid) from public, anon, authenticated;
revoke execute on function public.post_send(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.post_slot_go(uuid, int) from public, anon, authenticated;
revoke execute on function public.post_resend_go(uuid) from public, anon, authenticated;
revoke execute on function public.post_ab_copy(uuid) from public, anon;
revoke execute on function public.post_ab_stop(uuid) from public, anon;
revoke execute on function public.post_resend_schedule(uuid, text, timestamptz) from public, anon;
revoke execute on function public.post_resend_cancel(uuid) from public, anon;
revoke execute on function public.post_report_extras(uuid) from public, anon;
revoke execute on function public.email_campaigns(uuid) from public, anon;
grant execute on function public.zone_known(text) to service_role;
grant execute on function public.contact_zone_set(uuid, text) to service_role;
grant execute on function public.post_send(uuid, uuid, uuid, jsonb) to service_role;
grant execute on function public.post_slot_go(uuid, int) to service_role;
grant execute on function public.post_resend_go(uuid) to service_role;
grant execute on function public.post_ab_copy(uuid) to authenticated, service_role;
grant execute on function public.post_ab_stop(uuid) to authenticated, service_role;
grant execute on function public.post_resend_schedule(uuid, text, timestamptz) to authenticated, service_role;
grant execute on function public.post_resend_cancel(uuid) to authenticated, service_role;
grant execute on function public.post_report_extras(uuid) to authenticated, service_role;
grant execute on function public.email_campaigns(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
