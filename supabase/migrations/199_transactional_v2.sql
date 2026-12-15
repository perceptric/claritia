-- Transactional v2, the send call (docs/transactional-newsletter-v4-plan.md T1, T2, T3, T6, T8, T9, T13).
--   api_keys        name, scopes (null = full access), expiry, test keys, and keys made before this ship keep
--                   answering 422 for a blocked address (legacy_422). api_key_check reads it all in one go.
--   api_rate        the rate count, in Postgres so every web server shares it: a workspace bucket (the plan's sends a
--                   second, 60 seconds deep) and a burst bucket for each key. api_rate_take takes from both at once.
--   tx_month        transactional sends this month, apart from the plan's marketing sends: counted in the same
--                   statement that queues the send; tests, suppressed, failed and canceled sends don't count. Free stops
--                   at 100 (transactional_quota_exceeded); paid plans send on and the owners get an email at 80% and 100%.
--   email_messages  tx (a transactional send), test (a test send or a test key's), tx_counted, tx_extra (subject and
--                   preview text for this send, cc, bcc, headers, tags). Attachments wait in tx_attachments and are
--                   deleted once the message has an answer.
--   transactional_send  one send per idempotency key, as 187, with the new fields; a second call with the same key
--                   while the first is still being made fails fast (idempotency_in_progress).
--   send_claim      transactional sends go past the plan's monthly marketing room (they have their own count), first.
--   email_guard     a transactional email with Marketing on follows marketing rules (unsubscribes, consent, footer).
--   soft bounces    three in a row to one address within 7 days count as a hard bounce: the address is blocked.
--   block list      suppressions_add / suppressions_remove for Audiences › Blocked and /api/v1/suppressions.
--   transactional_daily  keys 30 days past expiry deleted, data of sends older than 90 days cleared, counters trimmed.

-- API keys ---------------------------------------------------------------------------------------------------------

create or replace function public.api_scopes() returns text[]
language sql immutable set search_path = public as $$
  select array['emails:send', 'emails:read', 'people:read', 'people:write', 'lists:read', 'lists:write', 'fields:read',
    'fields:write', 'events:write', 'newsletters:read', 'newsletters:write', 'reports:read', 'webhooks:read', 'webhooks:write'];
$$;

alter table public.api_keys add column if not exists scopes text[];
alter table public.api_keys add column if not exists expires_at timestamptz;
alter table public.api_keys add column if not exists test boolean not null default false;
alter table public.api_keys add column if not exists legacy_422 boolean not null default false;
do $$
begin
  -- Keys made before this migration keep today's 422 for a blocked address, so no working integration breaks.
  if not exists (select 1 from pg_constraint where conname = 'api_keys_scopes_check') then
    update public.api_keys set legacy_422 = true;
    alter table public.api_keys add constraint api_keys_scopes_check check (scopes is null or (cardinality(scopes) between 1 and 14 and scopes <@ public.api_scopes()));
  end if;
end $$;
grant select (scopes, expires_at, test) on public.api_keys to authenticated;

-- A new key with a name, scopes (null = full access), an expiry and the Test switch. The server made the key.
create or replace function public.create_api_key_v2(p_workspace uuid, p_name text, p_prefix text, p_hash text, p_scopes text[], p_expires timestamptz, p_test boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  kid uuid;
  sc text[] := case when p_scopes is null or cardinality(p_scopes) = 0 then null else array(select distinct unnest(p_scopes) order by 1) end;
begin
  if not is_member(p_workspace) then raise exception 'Workspace not found'; end if;
  if coalesce(btrim(p_name), '') = '' or length(btrim(p_name)) > 60 then raise exception 'Name the key (up to 60 characters)'; end if;
  if sc is not null and not sc <@ api_scopes() then raise exception 'Unknown scope'; end if;
  if p_expires is not null and p_expires <= now() then raise exception 'Pick an expiry date in the future'; end if;
  if (select count(*) from api_keys where workspace_id = p_workspace and revoked_at is null) >= 20 then
    raise exception 'A workspace can have 20 keys. Revoke one first.';
  end if;
  insert into api_keys (workspace_id, name, prefix, key_hash, scopes, expires_at, test)
  values (p_workspace, btrim(p_name), p_prefix, p_hash, sc, p_expires, coalesce(p_test, false))
  returning id into kid;
  return kid;
end;
$$;
revoke execute on function public.create_api_key_v2(uuid, text, text, text, text[], timestamptz, boolean) from public, anon;
grant execute on function public.create_api_key_v2(uuid, text, text, text, text[], timestamptz, boolean) to authenticated, service_role;

-- The key behind a request, with everything a route checks: an expired key still answers (expired = true) so the
-- route can say so; a revoked one doesn't. Notes when it was last used, at most once a minute.
create or replace function public.api_key_check(p_hash text)
returns table (key_id uuid, workspace_id uuid, created_by uuid, name text, prefix text, scopes text[], expires_at timestamptz, expired boolean, test boolean, legacy_422 boolean, plan text)
language plpgsql security definer set search_path = public as $$
declare
  k api_keys;
begin
  select * into k from api_keys where key_hash = p_hash and revoked_at is null;
  if k.id is null then return; end if;
  if (k.expires_at is null or k.expires_at > now()) and (k.last_used_at is null or k.last_used_at < now() - interval '1 minute') then
    update api_keys set last_used_at = now() where id = k.id;
  end if;
  return query select k.id, k.workspace_id, k.created_by, k.name, k.prefix, k.scopes, k.expires_at,
    coalesce(k.expires_at <= now(), false), k.test, k.legacy_422, workspace_plan(k.workspace_id);
end;
$$;
revoke execute on function public.api_key_check(text) from public, anon, authenticated;
grant execute on function public.api_key_check(text) to service_role;

-- An expired key stops working everywhere, the older routes included.
create or replace function public.api_key_auth(p_hash text) returns table (key_id uuid, workspace_id uuid, created_by uuid)
language plpgsql security definer set search_path = public as $$
declare
  k api_keys;
begin
  select * into k from api_keys where key_hash = p_hash and revoked_at is null and (expires_at is null or expires_at > now());
  if k.id is null then return; end if;
  if k.last_used_at is null or k.last_used_at < now() - interval '1 minute' then
    update api_keys set last_used_at = now() where id = k.id;
  end if;
  return query select k.id, k.workspace_id, k.created_by;
end;
$$;

-- Rate limits --------------------------------------------------------------------------------------------------------

-- Each row is a bucket: 'ws:<workspace>' or 'key:<key>'. Unlogged: a restart refills every bucket, which is harmless.
create unlogged table if not exists public.api_rate (
  k text primary key,
  tokens double precision not null,
  at timestamptz not null
);
alter table public.api_rate enable row level security;
revoke all on public.api_rate from anon, authenticated;

-- Sends a second by plan, and the burst one key may take at once (Audienceful's numbers, plan T1).
create or replace function public.api_rate_plan(p_plan text, out per_s int, out burst int)
language sql immutable set search_path = public as $$
  select case p_plan when 'starter' then 2 when 'pro' then 10 when 'business' then 30 else 1 end,
         case p_plan when 'pro' then 5 when 'business' then 10 else 3 end;
$$;

-- Take p_n sends from the workspace's bucket (refilled at per_s a second, up to a minute's worth) and one call from
-- the key's (refilled at burst a second, up to burst). Both or neither: a call that doesn't fit takes nothing.
-- Answers { ok, limit, remaining, reset, retry_after } for the X-RateLimit-* and Retry-After headers.
create or replace function public.api_rate_take(p_ws uuid, p_key uuid, p_n int default 1) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record := api_rate_plan(workspace_plan(p_ws));
  cap double precision := r.per_s * 60;
  t timestamptz := clock_timestamp();
  wk text := 'ws:' || p_ws::text;
  kk text := 'key:' || coalesce(p_key::text, '');
  w double precision;
  kt double precision;
  n int := greatest(coalesce(p_n, 1), 1);
  wait double precision := 0;
begin
  insert into api_rate (k, tokens, at) values (wk, cap, t) on conflict (k) do nothing;
  select least(cap, tokens + greatest(extract(epoch from t - at), 0) * r.per_s) into w from api_rate where k = wk for update;
  if p_key is not null then
    insert into api_rate (k, tokens, at) values (kk, r.burst, t) on conflict (k) do nothing;
    select least(r.burst, tokens + greatest(extract(epoch from t - at), 0) * r.burst) into kt from api_rate where k = kk for update;
  end if;
  if w < n then wait := (n - w) / r.per_s; end if;
  if kt is not null and kt < 1 then wait := greatest(wait, (1 - kt) / r.burst); end if;
  if wait > 0 then
    return jsonb_build_object('ok', false, 'limit', cap::int, 'remaining', floor(w)::int, 'reset', ceil((cap - w) / r.per_s)::int,
      'retry_after', greatest(1, ceil(wait))::int, 'too_big', n > cap);
  end if;
  update api_rate set tokens = w - n, at = t where k = wk;
  if p_key is not null then update api_rate set tokens = kt - 1, at = t where k = kk; end if;
  return jsonb_build_object('ok', true, 'limit', cap::int, 'remaining', floor(w - n)::int, 'reset', ceil((cap - (w - n)) / r.per_s)::int, 'retry_after', 0);
end;
$$;
revoke execute on function public.api_rate_take(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.api_rate_take(uuid, uuid, int) to service_role;

-- The monthly count --------------------------------------------------------------------------------------------------

create table if not exists public.tx_month (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  month date not null,
  sends int not null default 0 check (sends >= 0),
  -- The last share the owners were told about: 0, 80 or 100.
  warned int not null default 0,
  primary key (workspace_id, month)
);
alter table public.tx_month enable row level security;
drop policy if exists "members read" on public.tx_month;
create policy "members read" on public.tx_month for select using (is_member(workspace_id));
revoke all on public.tx_month from anon;
revoke insert, update, delete on public.tx_month from authenticated;

-- Transactional sends a month by plan. Free stops at its limit; paid plans send on (plan T9).
create or replace function public.tx_month_cap(p_plan text) returns int
language sql immutable set search_path = public as $$
  select case p_plan when 'starter' then 10000 when 'pro' then 50000 when 'business' then 250000 else 100 end;
$$;

-- Messages -----------------------------------------------------------------------------------------------------------

alter table public.email_messages add column if not exists tx boolean not null default false;
alter table public.email_messages add column if not exists test boolean not null default false;
alter table public.email_messages add column if not exists tx_counted boolean not null default false;
alter table public.email_messages add column if not exists tx_extra jsonb check (tx_extra is null or jsonb_typeof(tx_extra) = 'object');
update public.email_messages x set tx = true from public.emails e where e.id = x.email_id and e.kind = 'transactional' and not x.tx;
create index if not exists email_messages_tx on public.email_messages (workspace_id, created_at desc, id desc) where tx;

create table if not exists public.tx_attachments (
  id bigint generated always as identity primary key,
  message_id uuid not null references public.email_messages (id) on delete cascade,
  filename text not null check (length(filename) between 1 and 200),
  content_type text check (length(content_type) <= 100),
  content bytea not null,
  created_at timestamptz not null default now()
);
create index if not exists tx_attachments_message on public.tx_attachments (message_id);
alter table public.tx_attachments enable row level security;
revoke all on public.tx_attachments from anon, authenticated;

-- A counted send that fails, is refused or canceled gives its place back. Once a message has its answer, its
-- attachments go (only their names and sizes stay, in tx_extra).
create or replace function public.tx_message_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tx_counted and new.status in ('failed', 'rejected', 'skipped') then
    update tx_month set sends = greatest(sends - 1, 0)
    where workspace_id = new.workspace_id and month = date_trunc('month', new.created_at)::date;
    new.tx_counted := false;
  end if;
  if new.tx and new.status not in ('queued', 'sending') then
    delete from tx_attachments where message_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists email_messages_tx_status on public.email_messages;
create trigger email_messages_tx_status before update of status on public.email_messages
  for each row when (new.tx and new.status is distinct from old.status)
  execute function public.tx_message_status();

-- Transactional sends have their own count (T9), so they no longer use the plan's marketing sends.
drop trigger if exists email_messages_counted on public.email_messages;
create trigger email_messages_counted after update of status on public.email_messages
  for each row when (new.status = 'sent' and old.status is distinct from 'sent' and not new.tx)
  execute function public.email_message_counted();

-- Three soft bounces in a row to one address within 7 days count as a hard bounce: it's blocked like one (T8).
create or replace function public.email_soft_bounces() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  last3 text[];
begin
  select array_agg(b) into last3 from (
    select coalesce(x.bounced, '') as b from email_messages x
    where x.workspace_id = new.workspace_id and lower(x.to_email) = lower(new.to_email)
      and x.sent_at is not null and x.created_at > now() - interval '7 days'
    order by x.created_at desc limit 3
  ) z;
  if cardinality(last3) = 3 and last3 = array['soft', 'soft', 'soft'] then
    insert into suppressions (workspace_id, email_clean, reason, source)
    values (new.workspace_id, lower(new.to_email), 'bounced', 'soft_bounces')
    on conflict (workspace_id, email_clean) do nothing;
  end if;
  return null;
end;
$$;
drop trigger if exists email_messages_soft_bounces on public.email_messages;
create trigger email_messages_soft_bounces after update of bounced on public.email_messages
  for each row when (new.bounced = 'soft' and old.bounced is distinct from 'soft')
  execute function public.email_soft_bounces();

-- The guard: a transactional email with Marketing on (T8) follows the marketing rules.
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

-- The claim: as 176, plus each send's own subject, preview text, cc, bcc, headers, tags and attachments; transactional
-- sends first and past the plan's monthly marketing room (T9 gives them their own count).
create or replace function public.send_claim(p_ws uuid, p_limit int default 14) returns jsonb
language plpgsql security definer set search_path = public as $$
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
  if s.workspace_id is null or s.paused then return out; end if;
  room := s.per_day - (select count(*) from email_messages where workspace_id = p_ws and sent_at > now() - interval '1 day');
  if room <= 0 then return out; end if;
  -- The plan's emails this month: past it, marketing and workflow messages stay queued (never skipped) until the
  -- month turns or an upgrade. Transactional sends go on.
  mroom := coalesce(send_month_room(p_ws), room);

  for m in
    select x.id, x.to_email, x.contact_id, x.email_id, x.vars, x.from_name, x.reply_to, x.sender_user, x.tx, x.tx_extra, e.kind,
      coalesce(x.variant, e.ab->>'winner') as variant, coalesce(e.from_email, s.from_email) as from_addr
    from email_messages x join emails e on e.id = x.email_id
    where x.workspace_id = p_ws and x.status = 'queued' and x.send_after <= now() and (x.tx or mroom > 0)
    order by (not x.tx), (e.kind = 'broadcast'), x.send_after, x.id
    limit least(greatest(coalesce(p_limit, 14), 1), room, 200)
    for update of x skip locked
  loop
    if not m.tx then
      if mroom <= 0 then continue; end if;
      mroom := mroom - 1;
    end if;
    select * into d from verified_domain_for(p_ws, m.from_addr);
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
          'reply_to', coalesce(m.reply_to, s.reply_to), 'address', s.address, 'topic', (select name from topics where id = e.topic_id),
          'mail_from', d.mail_from, 'provider', case when d.provider = 'ses' and d.ses_status = 'verified' then 'ses' else 'resend' end, 'per_second', s.per_second, 'attempts', tries, 'vars', m.vars, 'sender_user', m.sender_user,
          'cc', m.tx_extra->'cc', 'bcc', m.tx_extra->'bcc', 'headers', m.tx_extra->'headers', 'tags', m.tx_extra->'tags',
          'attachments', case when m.tx then (select jsonb_agg(jsonb_build_object('filename', a.filename, 'type', a.content_type, 'content', translate(encode(a.content, 'base64'), E'\n', '')) order by a.id)
            from tx_attachments a where a.message_id = m.id) end)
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
revoke execute on function public.send_claim(uuid, int) from public, anon, authenticated;
grant execute on function public.send_claim(uuid, int) to service_role;

-- A workspace past its marketing room still wakes when a transactional send waits.
create or replace function public.sends_due() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select distinct x.workspace_id from email_messages x
    join send_settings s on s.workspace_id = x.workspace_id and not s.paused
    where x.status = 'queued' and x.send_after <= now() and (x.tx or coalesce(send_month_room(x.workspace_id), 1) > 0)
    limit 500
  loop
    perform enqueue_job(r.workspace_id, 'send', r.workspace_id::text, '{}', 0, 3);
    n := n + 1;
  end loop;
  update email_messages set status = 'unknown', error = 'The worker stopped mid-send; not sent again in case it went out'
  where status = 'sending' and claimed_at < now() - interval '10 minutes';
  return n;
end;
$$;

-- The send ----------------------------------------------------------------------------------------------------------

alter table public.emails add column if not exists tx_marketing_on timestamptz;

-- One send (T1, T6, T13). p_opts: { subject, preheader, reply_to, cc, bcc, headers, tags, send_at, fields,
-- add_contact, test, test_key, wait, attachments_meta } as the route checked them; p_files: [{ filename, type, content
-- (base64) }]. test: a test send from the app (not counted). test_key: a test key's send; to someone outside the team
-- nothing goes to the provider and it reads delivered 2 seconds later. Answers { id, status, repeat, test }.
create or replace function public.transactional_send_v2(p_ws uuid, p_email uuid, p_to text, p_data jsonb, p_key text, p_build jsonb, p_opts jsonb, p_files jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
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
  plan text := workspace_plan(p_ws);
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
    'headers', o->'headers', 'tags', o->'tags', 'attachments', o->'attachments_meta', 'scheduled_at', case when o ? 'send_at' then o->'send_at' end));

  insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, vars, status, skip_reason, reply_to, send_after,
    tx, test, tx_extra, sent_at, delivered_at)
  values (p_ws, e.id, cid, em, dd, coalesce(p_data, '{}'),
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

  -- This month's count, in the same statement as the send; Free stops at its limit.
  if not blocked and not is_test then
    insert into tx_month (workspace_id, month, sends) values (p_ws, date_trunc('month', now())::date, 1)
    on conflict (workspace_id, month) do update set sends = tx_month.sends + 1
    returning sends into used;
    capn := tx_month_cap(plan);
    if plan = 'free' and used > capn then raise exception 'transactional_quota_exceeded'; end if;
    update email_messages set tx_counted = true where id = mid;
    if plan <> 'free' then
      if used >= capn and (select warned from tx_month where workspace_id = p_ws and month = date_trunc('month', now())::date) < 100 then
        update tx_month set warned = 100 where workspace_id = p_ws and month = date_trunc('month', now())::date;
        perform enqueue_job(p_ws, 'tx_limit_note', 'tx_limit:' || to_char(now(), 'YYYY-MM') || ':100', jsonb_build_object('share', 100), 0, 3);
      elsif used >= ceil(capn * 0.8) and (select warned from tx_month where workspace_id = p_ws and month = date_trunc('month', now())::date) < 80 then
        update tx_month set warned = 80 where workspace_id = p_ws and month = date_trunc('month', now())::date;
        perform enqueue_job(p_ws, 'tx_limit_note', 'tx_limit:' || to_char(now(), 'YYYY-MM') || ':80', jsonb_build_object('share', 80), 0, 3);
      end if;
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
$$;
revoke execute on function public.transactional_send_v2(uuid, uuid, text, jsonb, text, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.transactional_send_v2(uuid, uuid, text, jsonb, text, jsonb, jsonb, jsonb) to service_role;

-- 187's call keeps working (and waits on a send with the same key being made), now through v2.
create or replace function public.transactional_send(p_ws uuid, p_email uuid, p_to text, p_data jsonb, p_key text, p_build jsonb) returns jsonb
language sql security definer set search_path = public as $$
  select transactional_send_v2(p_ws, p_email, p_to, p_data, p_key, p_build, '{"wait": true}', null) - 'test';
$$;

-- Cancel a scheduled send that hasn't gone yet (T13). Answers true when it was canceled.
create or replace function public.transactional_cancel(p_ws uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update email_messages set status = 'skipped', skip_reason = 'canceled'
  where id = p_id and workspace_id = p_ws and tx and status = 'queued';
  return found;
end;
$$;
revoke execute on function public.transactional_cancel(uuid, uuid) from public, anon, authenticated;
grant execute on function public.transactional_cancel(uuid, uuid) to service_role;

-- This month's transactional sends against the plan, for Email › Transactional and Settings › Billing.
create or replace function public.transactional_usage(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p text;
begin
  if not (is_member(p_ws) or auth.uid() is null) then raise exception 'Workspace not found'; end if;
  p := workspace_plan(p_ws);
  return jsonb_build_object('plan', p, 'month', date_trunc('month', now())::date,
    'sends', coalesce((select sends from tx_month where workspace_id = p_ws and month = date_trunc('month', now())::date), 0),
    'cap', tx_month_cap(p), 'stops', p = 'free', 'per_second', (api_rate_plan(p)).per_s);
end;
$$;
revoke execute on function public.transactional_usage(uuid) from public, anon;
grant execute on function public.transactional_usage(uuid) to authenticated, service_role;

-- Who to tell when a paid workspace reaches 80% or 100% of its transactional sends.
create or replace function public.tx_limit_note_info(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'workspace', (select name from workspaces where id = p_ws),
    'plan', workspace_plan(p_ws),
    'sends', coalesce((select sends from tx_month where workspace_id = p_ws and month = date_trunc('month', now())::date), 0),
    'cap', tx_month_cap(workspace_plan(p_ws)),
    'owners', coalesce((select jsonb_agg(u.email order by u.email) from workspace_members wm join auth.users u on u.id = wm.user_id
      where wm.workspace_id = p_ws and wm.role = 'owner' and u.email is not null), '[]'));
$$;
revoke execute on function public.tx_limit_note_info(uuid) from public, anon, authenticated;
grant execute on function public.tx_limit_note_info(uuid) to service_role;

-- The Marketing switch on one transactional email (T8): on, it follows marketing rules.
create or replace function public.transactional_marketing(p_ws uuid, p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  update emails set marketing = coalesce(p_on, false), tx_marketing_on = case when p_on then now() end, updated_at = now(), updated_by = auth.uid()
  where id = p_id and workspace_id = p_ws and kind = 'transactional';
  if not found then raise exception 'Email not found'; end if;
end;
$$;
revoke execute on function public.transactional_marketing(uuid, uuid, boolean) from public, anon;
grant execute on function public.transactional_marketing(uuid, uuid, boolean) to authenticated, service_role;

-- Email › Transactional's list: as 187, with Marketing, and without test sends.
create or replace function public.transactional_overview(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]')
    from (
      select e.id, e.name, e.slug, e.subject, e.created_at, e.updated_at, e.marketing,
        count(m.id) as sends,
        count(m.id) filter (where m.first_open_at is not null and not coalesce(m.bot_open, false)) as opened,
        count(m.id) filter (where m.first_click_at is not null) as clicked,
        count(m.id) filter (where m.status in ('bounced', 'complained', 'rejected', 'failed', 'skipped')) as failed
      from emails e
      left join email_messages m on m.email_id = e.id and m.created_at > now() - interval '7 days' and not m.test
      where e.workspace_id = p_ws and e.kind = 'transactional' and e.status <> 'archived'
      group by e.id
    ) x
  );
end;
$$;

-- Block list (T8) ---------------------------------------------------------------------------------------------------

-- Block addresses by hand (one or a pasted list). Answers how many were added. A member, or the server for an API key
-- (no signed-in person; anon can't call it).
create or replace function public.suppressions_add(p_ws uuid, p_emails text[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if not (is_member(p_ws) or auth.uid() is null) then raise exception 'Workspace not found'; end if;
  if cardinality(p_emails) > 5000 then raise exception 'Add up to 5,000 addresses at a time'; end if;
  insert into suppressions (workspace_id, email_clean, reason, source)
  select p_ws, x, 'manual', 'block_list' from (select distinct lower(btrim(v)) as x from unnest(p_emails) v) z
  where x ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(x) <= 254
  on conflict (workspace_id, email_clean) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.suppressions_add(uuid, text[]) from public, anon;
grant execute on function public.suppressions_add(uuid, text[]) to authenticated, service_role;

-- Unblock one address. An unsubscribe isn't a block and stays (it's the person's own choice).
create or replace function public.suppressions_remove(p_ws uuid, p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not (is_member(p_ws) or auth.uid() is null) then raise exception 'Workspace not found'; end if;
  delete from suppressions where workspace_id = p_ws and email_clean = lower(btrim(coalesce(p_email, ''))) and reason <> 'unsubscribed';
  return found;
end;
$$;
revoke execute on function public.suppressions_remove(uuid, text) from public, anon;
grant execute on function public.suppressions_remove(uuid, text) to authenticated, service_role;

-- Daily upkeep ------------------------------------------------------------------------------------------------------

create or replace function public.transactional_daily() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from api_keys where expires_at < now() - interval '30 days';
  update email_messages set vars = '{}' where tx and created_at < now() - interval '90 days' and vars <> '{}';
  delete from tx_attachments where created_at < now() - interval '7 days';
  delete from tx_month where month < (date_trunc('month', now()) - interval '13 months')::date;
  delete from api_rate where at < now() - interval '1 hour';
end;
$$;
revoke execute on function public.transactional_daily() from public, anon, authenticated;
grant execute on function public.transactional_daily() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('claritia-transactional', '17 4 * * *', 'select public.transactional_daily()');
  end if;
end $$;

notify pgrst, 'reload schema';
