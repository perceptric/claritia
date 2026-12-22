-- Transactional emails (docs/transactional-build.md, part 2). Safe to run twice. The tables and functions of 187, 199 and
-- 206 stayed when the screens went; this brings them up to date:
--   limits       tx_month_cap by today's plan names, and every plan stops at it. A new workspace also has a daily limit
--                that doubles each week (tx_day, tx_day_cap).
--   pausing      send_settings.tx_paused, apart from `paused` for campaigns and workflows. Each has its own bounce and
--                complaint count, so a bad campaign never stops a sign-in code.
--   sender       each email's own From address, on any of the workspace's domains, or the test sender, which only reaches
--                the workspace's own people (app_config test_sender; empty means off).
--   private data emails.hide_data: the values are masked once the email has gone. Every send's data goes after 30 days.
--   waiting      a message whose domain was just turned off, or whose kind of sending is paused, waits (see 231).

alter table public.send_settings add column if not exists tx_paused boolean not null default false;
alter table public.send_settings add column if not exists tx_paused_reason text check (length(tx_paused_reason) <= 300);
alter table public.send_settings add column if not exists tx_paused_at timestamptz;
alter table public.send_settings add column if not exists tx_resumed_at timestamptz;
alter table public.send_settings add column if not exists tx_started_at timestamptz;
alter table public.emails add column if not exists hide_data boolean not null default false;

create table if not exists public.tx_day (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  day date not null,
  sends int not null default 0,
  primary key (workspace_id, day)
);
alter table public.tx_day enable row level security;
revoke all on public.tx_day from anon, authenticated;
-- What transactional_daily still has to clear: few rows are ever in it past 30 days.
create index if not exists email_messages_tx_data on public.email_messages (created_at) where tx and (vars <> '{}'::jsonb or tx_extra <> '{}'::jsonb);

insert into public.app_config (key, value) values ('test_sender', '') on conflict (key) do nothing;

/* The address anyone can test from before they add a domain, or null while it's off. */
create or replace function public.test_sender() returns text
language sql stable security definer set search_path = public as $$
  select lower(nullif(btrim((select value from app_config where key = 'test_sender')), ''));
$$;

create or replace function public.is_member_address(p_ws uuid, p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members wm join auth.users u on u.id = wm.user_id where wm.workspace_id = p_ws and lower(u.email) = lower(p_email));
$$;

/* A send's data with every value hidden: {"code": "123456"} is {"code": "••••••"}. */
create or replace function public.tx_masked(p_data jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce((select jsonb_object_agg(k, '••••••') from jsonb_object_keys(case when jsonb_typeof(p_data) = 'object' then p_data else '{}' end) k), '{}');
$$;

/* Transactional emails a month by plan (src/lib/plans.ts, transactional). */
create or replace function public.tx_month_cap(p_plan text) returns int
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'growth' then 10000 when 'pro' then 50000 when 'scale' then 250000 else 100 end;
$$;

/* A new workspace's daily limit: 1,000, doubling each week, and none after six weeks. */
create or replace function public.tx_day_cap(p_started timestamptz, p_now timestamptz default now()) returns int
language sql immutable set search_path = public as $$
  select case when w >= 6 then null else (1000 * power(2, w))::int end
  from (select greatest(floor(extract(epoch from (p_now - coalesce(p_started, p_now))) / 604800), 0) w) x;
$$;

/* A final state: the counts go back for a send that never went, its files go, and hidden data is masked. */
create or replace function public.tx_message_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tx_counted and new.status in ('failed', 'rejected', 'skipped') then
    update tx_month set sends = greatest(sends - 1, 0) where workspace_id = new.workspace_id and month = date_trunc('month', new.created_at)::date;
    update tx_day set sends = greatest(sends - 1, 0) where workspace_id = new.workspace_id and day = new.created_at::date;
    new.tx_counted := false;
  end if;
  if new.tx and new.status not in ('queued', 'sending') then
    delete from tx_attachments where message_id = new.id;
    if coalesce((new.tx_extra->>'hidden')::boolean, false) then
      new.vars := tx_masked(new.vars);
      new.tx_extra := new.tx_extra - 'subject' - 'preheader';
    end if;
  end if;
  return new;
end;
$$;

/*
 * Bounces and complaints, counted apart for transactional emails (p_tx) and the rest, over 7 days and one day. Amazon
 * reviews an account at 5% bounces and 0.1% complaints, so each kind stops itself before that. A busy app sends far
 * more in a day than a campaign list, so its one-day rule needs the rate too.
 */
create or replace function public.send_health_check(p_ws uuid, p_tx boolean, p_kind text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  s send_settings;
  week timestamptz := now() - interval '7 days';
  sent int;
  bad int;
  day_sent int;
  day_bad int;
  over boolean;
  why text;
begin
  select * into s from send_settings where workspace_id = p_ws;
  if s.workspace_id is null then return false; end if;
  -- Started again by hand: only what came after counts.
  if p_tx and s.tx_resumed_at > week then week := s.tx_resumed_at; end if;
  select count(*), count(*) filter (where sent_at > now() - interval '1 day') into sent, day_sent
  from email_messages where workspace_id = p_ws and sent_at > week and tx = p_tx;
  select count(*), count(*) filter (where v.at > now() - interval '1 day') into bad, day_bad
  from email_events v join email_messages m on m.id = v.message_id
  where v.workspace_id = p_ws and v.kind = p_kind and v.at > week and m.tx = p_tx and (p_kind <> 'bounced' or v.data->>'bounce' = 'hard');
  if p_kind = 'bounced' then
    over := (sent >= 200 and bad * 100 >= sent * 4) or (day_bad >= 50 and (not p_tx or day_bad * 100 >= day_sent * 4));
    why := format('Hard bounces reached %s of %s sent in 7 days', bad, sent);
  else
    over := (sent >= 500 and bad * 1000 >= sent * 2) or (day_bad >= 10 and (not p_tx or day_bad * 1000 >= day_sent * 2));
    why := format('Spam complaints reached %s of %s sent in 7 days', bad, sent);
  end if;
  if not over then return false; end if;
  if p_tx then
    update send_settings set tx_paused = true, tx_paused_at = now(), tx_paused_reason = why where workspace_id = p_ws and not tx_paused;
    if found then perform enqueue_job(p_ws, 'sending_note', 'tx_paused', '{"about": "tx_paused"}', 0, 5); end if;
  else
    update send_settings set paused = true, paused_at = now(), paused_reason = why where workspace_id = p_ws and not paused;
  end if;
  if found then
    insert into audit_log (workspace_id, action, target, data)
    values (p_ws, case when p_tx then 'sending.tx_paused' else 'sending.paused' end, p_ws::text, jsonb_build_object(case when p_kind = 'bounced' then 'bounces' else 'complaints' end, bad, 'sent', sent));
  end if;
  return true;
end;
$$;

create or replace function public.complaints_check(p_ws uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  a boolean := send_health_check(p_ws, false, 'complained');
  b boolean := send_health_check(p_ws, true, 'complained');
begin
  return a or b;
end;
$$;

create or replace function public.bounces_check(p_ws uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  a boolean := send_health_check(p_ws, false, 'bounced');
  b boolean := send_health_check(p_ws, true, 'bounced');
begin
  return a or b;
end;
$$;

create or replace function public.transactional_resume(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can resume sending'; end if;
  update send_settings set tx_paused = false, tx_paused_reason = null, tx_paused_at = null, tx_resumed_at = now(), updated_at = now() where workspace_id = p_ws and tx_paused;
  if found then
    insert into audit_log (workspace_id, actor, action, target) values (p_ws, auth.uid(), 'sending.tx_resume', p_ws::text);
    perform enqueue_job(p_ws, 'send', p_ws::text, '{}', 0, 3);
  end if;
end;
$$;

/* What stops a message now. The changes here: pausing by kind, the test sender, and waiting for a domain. */
create or replace function public.email_guard(p_message uuid, p_now timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  addr text;
  tester text := test_sender();
begin
  select * into m from email_messages where id = p_message;
  if not found then return jsonb_build_object('reason', 'missing'); end if;
  select * into e from emails where id = m.email_id;
  select * into s from send_settings where workspace_id = m.workspace_id;
  if s.workspace_id is null then return jsonb_build_object('reason', 'no_settings'); end if;
  -- Campaigns and workflows pause apart from transactional emails (232); a paused message waits.
  if (case when m.tx then s.tx_paused else s.paused end) then return jsonb_build_object('reason', 'paused', 'retry_at', p_now + interval '10 minutes'); end if;
  tx_plain := e.kind = 'transactional' and not e.marketing;
  addr := lower(coalesce(e.from_email, s.from_email, ''));
  if m.tx and tester is not null and addr = tester then
    -- The test sender only ever reaches the workspace's own people.
    if not is_member_address(m.workspace_id, m.to_email) then return jsonb_build_object('reason', 'not_member'); end if;
  elsif (send_domain_for(m.workspace_id, addr, tx_plain)).id is null then
    if domain_waits(m.workspace_id, addr, m.tx, coalesce((m.tx_extra->>'scheduled_at')::timestamptz, m.created_at)) then
      return jsonb_build_object('reason', 'domain_wait', 'retry_at', p_now + case when m.tx then interval '10 minutes' else interval '1 hour' end);
    end if;
    return jsonb_build_object('reason', 'no_domain');
  end if;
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
$function$
;

/* A round of messages to send. The changes here: pausing by kind, each email's own domain, and waiting. */
create or replace function public.send_claim(p_ws uuid, p_limit integer DEFAULT 14)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s send_settings;
  room int;
  mroom int;
  m record;
  g jsonb;
  out jsonb := '[]';
  d sending_domains;
  tries int;
  warm jsonb := '{}';
  cap int;
  left_n int;
begin
  perform pg_advisory_xact_lock(hashtextextended('send_claim:' || p_ws::text, 0));
  update email_messages set status = 'unknown', error = 'The worker stopped mid-send; not sent again in case it went out'
  where workspace_id = p_ws and status = 'sending' and claimed_at < now() - interval '10 minutes';

  select * into s from send_settings where workspace_id = p_ws;
  if s.workspace_id is null or (s.paused and s.tx_paused) then return out; end if;
  room := s.per_day - (select count(*) from email_messages where workspace_id = p_ws and sent_at > now() - interval '1 day');
  if room <= 0 then return out; end if;
  -- The plan's emails this month: past it, marketing and workflow messages stay queued (never skipped) until the
  -- month turns or an upgrade. Transactional sends go on.
  mroom := coalesce(send_month_room(p_ws), room);

  for m in
    select x.id, x.to_email, x.contact_id, x.email_id, x.vars, x.from_name, x.reply_to, x.sender_user, x.tx, x.tx_extra, e.kind, e.marketing,
      coalesce(x.variant, e.ab->>'winner') as variant, coalesce(e.from_email, s.from_email) as from_addr
    from email_messages x join emails e on e.id = x.email_id
    where x.workspace_id = p_ws and x.status = 'queued' and x.send_after <= now() and (case when x.tx then not s.tx_paused else mroom > 0 and not s.paused end)
    order by (not x.tx), (e.kind = 'broadcast'), x.send_after, x.id
    limit least(greatest(coalesce(p_limit, 14), 1), room, 200)
    for update of x skip locked
  loop
    if not m.tx then
      if mroom <= 0 then continue; end if;
      mroom := mroom - 1;
    end if;
    select * into d from send_domain_for(p_ws, m.from_addr, m.tx and not m.marketing);
    cap := domain_warm_cap(coalesce(d.verified_at, d.created_at));
    if d.id is not null and cap is not null and not warm ? d.id::text then
      warm := warm || jsonb_build_object(d.id::text, greatest(cap - domain_sent_day(p_ws, d.domain), 0));
    end if;
    left_n := case when d.id is not null and warm ? d.id::text then (warm->>d.id::text)::int end;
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
          'subject', coalesce(m.tx_extra->>'subject', v.subject, e.subject), 'preheader', coalesce(m.tx_extra->>'preheader', v.preheader, e.preheader),
          'html', coalesce(v.html, e.html), 'text', coalesce(v.text, e.text), 'links', to_jsonb(coalesce(v.links, e.links)), 'variant', m.variant,
          'from_name', coalesce(m.from_name, e.from_name, s.from_name), 'from_email', coalesce(e.from_email, s.from_email),
          'reply_to', coalesce(m.reply_to, case when m.tx then e.reply_to end, s.reply_to), 'address', s.address, 'topic', (select name from topics where id = e.topic_id),
          'mail_from', d.mail_from, 'provider', case when d.provider = 'ses' and (d.ses_status = 'verified' or d.provider_id is null) then 'ses' else 'resend' end, 'per_second', s.per_second, 'attempts', tries, 'vars', m.vars, 'sender_user', m.sender_user,
          'cc', m.tx_extra->'cc', 'bcc', m.tx_extra->'bcc', 'headers', m.tx_extra->'headers', 'tags', m.tx_extra->'tags',
          'attachments', case when m.tx then (select jsonb_agg(jsonb_build_object('filename', a.filename, 'type', a.content_type, 'content', translate(encode(a.content, 'base64'), E'\n', '')) order by a.id)
            from tx_attachments a where a.message_id = m.id) end)
        from emails e left join email_variants v on v.email_id = e.id and v.key = m.variant where e.id = m.email_id));
    elsif g ? 'retry_at' then
      -- Quiet hours, a pause, or a domain that's off for now: it waits, never skipped.
      update email_messages set send_after = (g->>'retry_at')::timestamptz,
        error = case when g->>'reason' = 'domain_wait' then 'Waiting for the sending domain' else error end where id = m.id;
    else
      update email_messages set status = 'skipped', skip_reason = g->>'reason' where id = m.id;
    end if;
  end loop;
  return out;
end;
$function$
;

create or replace function public.sends_due()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  n int := 0;
begin
  for r in
    select distinct x.workspace_id from email_messages x
    join send_settings s on s.workspace_id = x.workspace_id and not (s.paused and s.tx_paused)
    where x.status = 'queued' and x.send_after <= now()
      and (case when x.tx then not s.tx_paused else not s.paused and coalesce(send_month_room(x.workspace_id), 1) > 0 end)
    limit 500
  loop
    perform enqueue_job(r.workspace_id, 'send', r.workspace_id::text, '{}', 0, 3);
    n := n + 1;
  end loop;
  update email_messages set status = 'unknown', error = 'The worker stopped mid-send; not sent again in case it went out'
  where status = 'sending' and claimed_at < now() - interval '10 minutes';
  return n;
end;
$function$
;

/* One transactional send. The changes here: the sender is checked first, both limits stop, and hidden data. */
create or replace function public.transactional_send_v2(p_ws uuid, p_email uuid, p_to text, p_data jsonb, p_key text, p_build jsonb, p_opts jsonb, p_files jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e emails;
  o jsonb := coalesce(p_opts, '{}');
  -- A test from the app, or any call with a test key: marked test, never counted, and it changes no one.
  is_test boolean := coalesce((o->>'test')::boolean, false) or coalesce((o->>'test_key')::boolean, false);
  sink boolean;
  dd text := 'tx:' || left(coalesce(nullif(btrim(p_key), ''), gen_random_uuid()::text), 200);
  em text := lower(btrim(coalesce(p_to, '')));
  cid uuid;
  mid uuid;
  st text;
  blocked boolean;
  extra jsonb;
  at_t timestamptz := coalesce((o->>'send_at')::timestamptz, now());
  used int;
  capn int;
  dused int;
  dcap int;
  s send_settings;
  addr text;
  warn int;
  f jsonb;
  f_bad text;
  flds jsonb;
begin
  -- A call with this key still being made elsewhere: the API fails fast (409); older callers wait for it (wait).
  if coalesce((o->>'wait')::boolean, false) then
    perform pg_advisory_xact_lock(hashtextextended(p_ws::text || dd, 0));
  elsif not pg_try_advisory_xact_lock(hashtextextended(p_ws::text || dd, 0)) then
    raise exception 'idempotency_in_progress';
  end if;
  select id, status into mid, st from email_messages where workspace_id = p_ws and dedupe = dd;
  if mid is not null then return jsonb_build_object('id', mid, 'status', st, 'repeat', true); end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'transactional' and status <> 'archived';
  if e.id is null then raise exception 'Email not found'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(em) > 254 then raise exception 'Check the to address'; end if;
  if p_data is not null and jsonb_typeof(p_data) <> 'object' then raise exception 'data must be an object'; end if;
  -- A test key's send reaches the provider only for a team member's address.
  sink := coalesce((o->>'test_key')::boolean, false) and not exists (
    select 1 from workspace_members wm join auth.users u on u.id = wm.user_id where wm.workspace_id = p_ws and lower(u.email) = em);
  -- The sender: a ready domain, or the test sender to the workspace's own people. A test key's pretend send needs none.
  if not sink then
    s := send_settings_of(p_ws);
    if s.tx_paused then raise exception 'transactional_paused'; end if;
    addr := lower(coalesce(e.from_email, s.from_email, ''));
    if addr = '' then raise exception 'no_sender'; end if;
    if addr = coalesce(test_sender(), '') then
      if not is_member_address(p_ws, em) or o ? 'cc' or o ? 'bcc' then raise exception 'test_domain_only'; end if;
    elsif (send_domain_for(p_ws, addr, not e.marketing)).id is null then
      raise exception 'domain_not_verified:%', split_part(addr, '@', 2);
    end if;
  end if;
  if at_t > now() + interval '7 days 1 minute' then raise exception 'scheduled_at can be up to 7 days ahead'; end if;
  if p_build is not null and e.built_rev is distinct from (p_build->>'rev')::int then
    update emails set html = coalesce(p_build->>'html', html), text = coalesce(p_build->>'text', text),
      links = coalesce(array(select jsonb_array_elements_text(p_build->'links')), links), preheader = coalesce(p_build->>'preheader', preheader),
      built_rev = (p_build->>'rev')::int
    where id = e.id;
  end if;

  select id into cid from contacts where workspace_id = p_ws and email_clean = em and deleted_at is null;
  -- fields go onto the person: first_name, last_name and the workspace's own contact fields; any other key is refused.
  -- add_contact makes the person first, with source api, no marketing consent and no list (so no workflow starts).
  if jsonb_typeof(o->'fields') = 'object' then
    select k into f_bad from jsonb_object_keys(o->'fields') k
    where k not in ('first_name', 'last_name') and not exists (select 1 from fields where workspace_id = p_ws and object = 'contact' and key = k)
    limit 1;
    if f_bad is not null then raise exception 'unknown_field:%', left(f_bad, 60); end if;
    flds := (o->'fields') - 'first_name' - 'last_name';
  end if;
  if not is_test then
    if cid is null and coalesce((o->>'add_contact')::boolean, false) then
      insert into contacts (workspace_id, email, email_clean, source, fields, first_name, last_name)
      values (p_ws, em, em, 'api', coalesce(flds, '{}'), left(o->'fields'->>'first_name', 100), left(o->'fields'->>'last_name', 100))
      on conflict do nothing returning id into cid;
      if cid is null then select id into cid from contacts where workspace_id = p_ws and email_clean = em and deleted_at is null; end if;
    elsif cid is not null and jsonb_typeof(o->'fields') = 'object' then
      update contacts set fields = fields || coalesce(flds, '{}'),
        first_name = coalesce(left(o->'fields'->>'first_name', 100), first_name), last_name = coalesce(left(o->'fields'->>'last_name', 100), last_name),
        updated_at = now()
      where id = cid;
    end if;
  end if;

  blocked := exists (select 1 from suppressions where workspace_id = p_ws and email_clean = em and (e.marketing or reason <> 'unsubscribed'))
          or exists (select 1 from erasures where workspace_id = p_ws and value_hash = sha256(convert_to(em, 'UTF8')));
  extra := jsonb_strip_nulls(jsonb_build_object('subject', o->'subject', 'preheader', o->'preheader', 'cc', o->'cc', 'bcc', o->'bcc',
    'headers', o->'headers', 'tags', o->'tags', 'attachments', o->'attachments_meta', 'scheduled_at', case when o ? 'send_at' then o->'send_at' end,
    -- Hide data in Logs: the values are kept only until the email has gone (tx_message_status).
    'hidden', case when e.hide_data then true end));
  if e.hide_data and (blocked or sink) then extra := extra - 'subject' - 'preheader'; end if;

  insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, vars, status, skip_reason, reply_to, send_after,
    tx, test, tx_extra, sent_at, delivered_at)
  values (p_ws, e.id, cid, em, dd,
    case when e.hide_data and (blocked or sink) then tx_masked(p_data) else coalesce(p_data, '{}') end,
    case when blocked then 'skipped' when sink then 'delivered' else 'queued' end,
    case when blocked then 'suppressed' end, nullif(o->>'reply_to', ''), at_t,
    true, is_test, nullif(extra, '{}'),
    case when sink and not blocked then now() end, case when sink and not blocked then now() + interval '2 seconds' end)
  on conflict (workspace_id, dedupe) do nothing
  returning id, status into mid, st;
  if mid is null then
    select id, status into mid, st from email_messages where workspace_id = p_ws and dedupe = dd;
    return jsonb_build_object('id', mid, 'status', st, 'repeat', true);
  end if;

  -- The month's and the day's counts, in the same statement as the send, so a refusal keeps nothing. Every plan stops at
  -- its month (232): a runaway loop in someone's app can't run up a bill or hurt their domain.
  if not blocked and not is_test then
    if not plan_open(p_ws) then raise exception 'transactional_plan_ended'; end if;
    insert into tx_month (workspace_id, month, sends) values (p_ws, date_trunc('month', now())::date, 1)
    on conflict (workspace_id, month) do update set sends = tx_month.sends + 1
    returning sends, warned into used, warn;
    capn := tx_month_cap(workspace_plan(p_ws));
    if used > capn then raise exception 'transactional_quota_exceeded'; end if;
    insert into tx_day (workspace_id, day, sends) values (p_ws, now()::date, 1)
    on conflict (workspace_id, day) do update set sends = tx_day.sends + 1
    returning sends into dused;
    if s.tx_started_at is null then update send_settings set tx_started_at = now() where workspace_id = p_ws and tx_started_at is null; end if;
    dcap := tx_day_cap(coalesce(s.tx_started_at, now()));
    if dused > dcap then raise exception 'daily_limit_exceeded:%', dcap; end if;
    update email_messages set tx_counted = true where id = mid;
    if used >= capn and warn < 100 then
      update tx_month set warned = 100 where workspace_id = p_ws and month = date_trunc('month', now())::date;
      perform enqueue_job(p_ws, 'sending_note', 'tx_limit:' || to_char(now(), 'YYYY-MM') || ':100', jsonb_build_object('about', 'tx_limit', 'share', 100), 0, 3);
    elsif used >= ceil(capn * 0.8) and warn < 80 then
      update tx_month set warned = 80 where workspace_id = p_ws and month = date_trunc('month', now())::date;
      perform enqueue_job(p_ws, 'sending_note', 'tx_limit:' || to_char(now(), 'YYYY-MM') || ':80', jsonb_build_object('about', 'tx_limit', 'share', 80), 0, 3);
    end if;
  end if;

  if not blocked and not sink and jsonb_typeof(p_files) = 'array' then
    for f in select value from jsonb_array_elements(p_files) loop
      insert into tx_attachments (message_id, filename, content_type, content)
      values (mid, left(f->>'filename', 200), left(f->>'type', 100), decode(f->>'content', 'base64'));
    end loop;
  end if;
  if not blocked and not sink then perform enqueue_job(p_ws, 'send', p_ws::text, '{}', greatest(0, ceil(extract(epoch from at_t - now())))::int, 3); end if;
  return jsonb_build_object('id', mid, 'status', st, 'repeat', false, 'test', is_test);
end;
$function$
;

-- The screens ----------------------------------------------------------------------------------------------------

/* Why an email can't go from its address: null when it can, else no_sender, test or no_domain. */
create or replace function public.tx_sender_state(p_ws uuid, p_from text, p_marketing boolean) returns text
language sql stable security definer set search_path = public as $$
  select case when coalesce(p_from, '') = '' then 'no_sender'
    when lower(p_from) = test_sender() then 'test'
    when (send_domain_for(p_ws, lower(p_from), not p_marketing)).id is null then 'no_domain' end;
$$;

create or replace function public.transactional_overview(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]')
    from (
      select e.id, e.name, e.slug, e.subject, e.created_at, e.updated_at, e.marketing, e.hide_data, e.group_id,
        e.from_name, e.from_email, e.reply_to, tx_sender_state(p_ws, coalesce(e.from_email, s.from_email), e.marketing) as sender_state,
        count(m.id) as sends,
        count(m.id) filter (where m.status in ('delivered', 'complained')) as delivered,
        count(m.id) filter (where m.first_open_at is not null and not coalesce(m.bot_open, false)) as opened,
        count(m.id) filter (where m.first_click_at is not null) as clicked,
        count(m.id) filter (where m.status in ('bounced', 'rejected', 'failed', 'skipped')) as failed
      from emails e
      left join send_settings s on s.workspace_id = e.workspace_id
      left join email_messages m on m.email_id = e.id and m.created_at > now() - interval '30 days' and not m.test
      where e.workspace_id = p_ws and e.kind = 'transactional' and e.status <> 'archived'
      group by e.id, s.from_email
    ) x
  );
end;
$$;

create or replace function public.transactional_usage(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p text;
  s send_settings;
begin
  if not (is_member(p_ws) or auth.uid() is null) then raise exception 'Workspace not found'; end if;
  p := workspace_plan(p_ws);
  select * into s from send_settings where workspace_id = p_ws;
  return jsonb_build_object('plan', p, 'open', plan_open(p_ws), 'month', date_trunc('month', now())::date,
    'sends', coalesce((select sends from tx_month where workspace_id = p_ws and month = date_trunc('month', now())::date), 0),
    'cap', tx_month_cap(p), 'per_second', (api_rate_plan(p)).per_s,
    'today', coalesce((select sends from tx_day where workspace_id = p_ws and day = now()::date), 0),
    'day_cap', tx_day_cap(s.tx_started_at), 'next_day_cap', tx_day_cap(coalesce(s.tx_started_at, now()) - interval '7 days'),
    'paused', coalesce(s.tx_paused, false), 'paused_reason', s.tx_paused_reason,
    'from_name', s.from_name, 'from_email', s.from_email, 'reply_to', s.reply_to, 'test_sender', test_sender());
end;
$$;

/*
 * One email's own settings: { from_name, from_email, reply_to, hide_data, marketing }, each only when given. An empty
 * address goes back to the workspace's. The address must be on one of its domains (ready or not) or the test sender.
 */
create or replace function public.transactional_settings(p_ws uuid, p_id uuid, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  f text := nullif(lower(btrim(coalesce(p_values->>'from_email', ''))), '');
  r text := nullif(lower(btrim(coalesce(p_values->>'reply_to', ''))), '');
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if jsonb_typeof(p_values) <> 'object' then raise exception 'Send an object'; end if;
  if f is not null and f is distinct from test_sender() then
    if f !~ '^[^@\s"<>]+@[^@\s"<>]+\.[^@\s"<>]+$' then raise exception 'Check the From address'; end if;
    if not exists (select 1 from sending_domains d where d.workspace_id = p_ws and (split_part(f, '@', 2) = d.domain or split_part(f, '@', 2) like '%.' || d.domain)) then
      raise exception 'Add % in Domains first', split_part(f, '@', 2);
    end if;
  end if;
  if r is not null and r !~ '^[^@\s"<>]+@[^@\s"<>]+\.[^@\s"<>]+$' then raise exception 'Check the reply address'; end if;
  update emails set
    from_name = case when p_values ? 'from_name' then left(nullif(btrim(regexp_replace(p_values->>'from_name', '[\r\n\t]+', ' ', 'g')), ''), 80) else from_name end,
    from_email = case when p_values ? 'from_email' then f else from_email end,
    reply_to = case when p_values ? 'reply_to' then r else reply_to end,
    hide_data = coalesce((p_values->>'hide_data')::boolean, hide_data),
    marketing = coalesce((p_values->>'marketing')::boolean, marketing),
    tx_marketing_on = case when p_values ? 'marketing' then case when (p_values->>'marketing')::boolean then coalesce(tx_marketing_on, now()) end else tx_marketing_on end,
    updated_at = now(), updated_by = auth.uid()
  where id = p_id and workspace_id = p_ws and kind = 'transactional' and status <> 'archived';
  if not found then raise exception 'Email not found'; end if;
end;
$$;

/* Emails › Domains: every sending domain with what sends from it. */
create or replace function public.sending_domains_overview(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s send_settings;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into s from send_settings where workspace_id = p_ws;
  return jsonb_build_object(
    'from_email', s.from_email, 'test_sender', test_sender(),
    'domains', coalesce((select jsonb_agg(jsonb_build_object(
      'id', d.id, 'domain', d.domain, 'status', d.status, 'tx_ready', d.tx_ready, 'records', d.records, 'error', d.error,
      'checked_at', d.checked_at, 'created_at', d.created_at, 'verified_at', d.verified_at,
      'until', d.failing_since + domain_grace(), 'lost_at', d.lost_at,
      'provider', d.provider, 'provider_id', d.provider_id, 'ses_status', d.ses_status, 'ses_records', d.ses_records, 'ses_error', d.ses_error,
      'campaigns', coalesce((select x.id from sending_domains x where x.workspace_id = p_ws and (lower(split_part(s.from_email, '@', 2)) = x.domain or lower(split_part(s.from_email, '@', 2)) like '%.' || x.domain) order by length(x.domain) desc limit 1) = d.id, false),
      'emails', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name) order by e.name) from emails e
        where e.workspace_id = p_ws and e.kind = 'transactional' and e.status <> 'archived'
          and (select x.id from sending_domains x where x.workspace_id = p_ws
                and (lower(split_part(coalesce(e.from_email, s.from_email), '@', 2)) = x.domain or lower(split_part(coalesce(e.from_email, s.from_email), '@', 2)) like '%.' || x.domain)
              order by length(x.domain) desc limit 1) = d.id), '[]')
    ) order by d.created_at) from sending_domains d where d.workspace_id = p_ws), '[]'));
end;
$$;

/* What a sending_note email says; null when it's no longer true. */
create or replace function public.sending_note_info(p_ws uuid, p_payload jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  about text := p_payload->>'about';
  d sending_domains;
  s send_settings;
  base jsonb := jsonb_build_object('workspace', (select name from workspaces where id = p_ws), 'owners', workspace_owner_emails(p_ws));
begin
  if about in ('domain_failing', 'domain_off') then
    select * into d from sending_domains where id = (p_payload->>'domain_id')::uuid and workspace_id = p_ws;
    if d.id is null or (about = 'domain_failing' and d.failing_since is null) or (about = 'domain_off' and d.lost_at is null) then return null; end if;
    return base || jsonb_build_object('domain', d.domain, 'until', d.failing_since + domain_grace(), 'records', d.records);
  elsif about = 'tx_paused' then
    select * into s from send_settings where workspace_id = p_ws;
    if not coalesce(s.tx_paused, false) then return null; end if;
    return base || jsonb_build_object('reason', s.tx_paused_reason);
  elsif about = 'tx_limit' then
    return base || jsonb_build_object('cap', tx_month_cap(workspace_plan(p_ws)),
      'sends', coalesce((select sends from tx_month where workspace_id = p_ws and month = date_trunc('month', now())::date), 0));
  end if;
  return null;
end;
$$;

/* Every day: old keys, a send's data after 30 days, files nobody took, old counts. The worker runs it too. */
create or replace function public.transactional_daily() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from api_keys where expires_at < now() - interval '30 days';
  update email_messages set vars = '{}', tx_extra = '{}'
  where id in (select id from email_messages where tx and created_at < now() - interval '30 days' and (vars <> '{}'::jsonb or tx_extra <> '{}'::jsonb) limit 50000);
  delete from tx_attachments a using email_messages m where m.id = a.message_id and a.created_at < now() - interval '8 days';
  delete from tx_month where month < (date_trunc('month', now()) - interval '13 months')::date;
  delete from tx_day where day < now()::date - 40;
  delete from api_rate where at < now() - interval '1 hour';
end;
$$;

drop function if exists public.tx_limit_note_info(uuid);

do $$
declare
  f text;
begin
  foreach f in array array['test_sender()', 'is_member_address(uuid, text)', 'tx_masked(jsonb)', 'tx_month_cap(text)', 'tx_day_cap(timestamptz, timestamptz)',
    'tx_message_status()', 'send_health_check(uuid, boolean, text)', 'complaints_check(uuid)', 'bounces_check(uuid)', 'email_guard(uuid, timestamptz)',
    'send_claim(uuid, int)', 'sends_due()', 'transactional_send_v2(uuid, uuid, text, jsonb, text, jsonb, jsonb, jsonb)', 'tx_sender_state(uuid, text, boolean)',
    'sending_note_info(uuid, jsonb)', 'transactional_daily()'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
  foreach f in array array['transactional_overview(uuid)', 'transactional_usage(uuid)', 'transactional_settings(uuid, uuid, jsonb)', 'transactional_resume(uuid)', 'sending_domains_overview(uuid)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
