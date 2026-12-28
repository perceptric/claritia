-- Transactional sending for every app (docs/transactional-build.md, "SMTP" to "Our own products").
--   from          one send's own From address, on any of the workspace's ready domains. SMTP sends keep the address the
--                 app wrote; before, only the email's or the workspace's address could be used.
--   key domain    api_keys.from_domain: a key that sends from one domain (and its subdomains) and does nothing else.
--   retry_unclear a send whose answer never came is tried again (3 tries). Off by default: the email may arrive twice.
--                 A sign-in code that never comes is worse than two of them.
--   replies       Reply-To is r-<send id>@<reply domain>, and a reply comes back as the email.replied webhook.
--   own products  send_settings.own_product: 10,000 a day from the first day (tx_day_limit; others start at 1,000).
-- Apps on the version before keep working: every function keeps its arguments and its answer, with new ones at the end.

alter table public.api_keys add column if not exists from_domain text check (length(from_domain) between 3 and 253);
grant select (from_domain) on public.api_keys to authenticated;
alter table public.send_settings add column if not exists own_product boolean not null default false;
-- The API takes a sender's name of up to 100 characters; the column stopped at 80, so a longer one failed.
alter table public.email_messages drop constraint if exists email_messages_from_name_check;
alter table public.email_messages add constraint email_messages_from_name_check check (length(from_name) <= 100) not valid;

alter table public.webhook_endpoints drop constraint if exists webhook_endpoints_events_check;
alter table public.webhook_endpoints add constraint webhook_endpoints_events_check check (
  cardinality(events) >= 1 and events <@ array[
    'meeting.booked', 'meeting.rescheduled', 'meeting.canceled', 'meeting.held', 'meeting.no_show', 'form.submitted', 'lead.routed',
    'email.sent', 'email.delivered', 'email.opened', 'email.clicked', 'email.bounced', 'email.complained', 'email.suppressed', 'email.failed', 'email.replied',
    'person.created', 'person.updated', 'person.unsubscribed',
    'newsletter.subscribed', 'newsletter.unsubscribed', 'newsletter.paid'
  ]
);

/* A workspace's daily limit (tx_day_cap in 232), at least 10,000 for our own products. */
create or replace function public.tx_day_limit(p_started timestamptz, p_own boolean) returns int
language sql stable set search_path = public as $$
  select case when p_own and tx_day_cap(p_started) < 10000 then 10000 else tx_day_cap(p_started) end;
$$;

/* A new key (199). The change here: a domain it's kept to. Such a key only sends, so nothing else can get around it. */
drop function if exists public.create_api_key_v2(uuid, text, text, text, text[], timestamptz, boolean);
CREATE OR REPLACE FUNCTION public.create_api_key_v2(p_workspace uuid, p_name text, p_prefix text, p_hash text, p_scopes text[], p_expires timestamp with time zone, p_test boolean, p_domain text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  kid uuid;
  dom text := lower(nullif(btrim(p_domain), ''));
  sc text[] := case when p_scopes is null or cardinality(p_scopes) = 0 then null else array(select distinct unnest(p_scopes) order by 1) end;
begin
  if not is_member(p_workspace) then raise exception 'Workspace not found'; end if;
  if coalesce(btrim(p_name), '') = '' or length(btrim(p_name)) > 60 then raise exception 'Name the key (up to 60 characters)'; end if;
  if sc is not null and not sc <@ api_scopes() then raise exception 'Unknown scope'; end if;
  if dom is not null then
    if sc is distinct from array['emails:send'] then raise exception 'A key for one domain can only have the emails:send scope'; end if;
    if not exists (select 1 from sending_domains where workspace_id = p_workspace and (dom = domain or dom like '%.' || domain)) then raise exception 'Domain not found'; end if;
  end if;
  if p_expires is not null and p_expires <= now() then raise exception 'Pick an expiry date in the future'; end if;
  if (select count(*) from api_keys where workspace_id = p_workspace and revoked_at is null) >= 20 then
    raise exception 'A workspace can have 20 keys. Revoke one first.';
  end if;
  insert into api_keys (workspace_id, name, prefix, key_hash, scopes, expires_at, test, from_domain)
  values (p_workspace, btrim(p_name), p_prefix, p_hash, sc, p_expires, coalesce(p_test, false), dom)
  returning id into kid;
  return kid;
end;
$function$
;
revoke execute on function public.create_api_key_v2(uuid, text, text, text, text[], timestamptz, boolean, text) from public, anon;
grant execute on function public.create_api_key_v2(uuid, text, text, text, text[], timestamptz, boolean, text) to authenticated, service_role;

/* The key behind a request (199). The change here: its domain. */
drop function if exists public.api_key_check(text);

CREATE OR REPLACE FUNCTION public.api_key_check(p_hash text)
 RETURNS TABLE(key_id uuid, workspace_id uuid, created_by uuid, name text, prefix text, scopes text[], expires_at timestamp with time zone, expired boolean, test boolean, legacy_422 boolean, plan text, from_domain text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k api_keys;
begin
  select * into k from api_keys where key_hash = p_hash and revoked_at is null;
  if k.id is null then return; end if;
  if (k.expires_at is null or k.expires_at > now()) and (k.last_used_at is null or k.last_used_at < now() - interval '1 minute') then
    update api_keys set last_used_at = now() where id = k.id;
  end if;
  return query select k.id, k.workspace_id, k.created_by, k.name, k.prefix, k.scopes, k.expires_at,
    coalesce(k.expires_at <= now(), false), k.test, k.legacy_422, workspace_plan(k.workspace_id), k.from_domain;
end;
$function$
;
revoke execute on function public.api_key_check(text) from public, anon, authenticated;
grant execute on function public.api_key_check(text) to service_role;

/* Whether a message may go (232). The change here: a send's own From address. */
CREATE OR REPLACE FUNCTION public.email_guard(p_message uuid, p_now timestamp with time zone DEFAULT now())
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
  addr := lower(coalesce(case when m.tx then m.tx_extra->>'from' end, e.from_email, s.from_email, ''));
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

/* A round of messages to send (244). The changes here: a send's own From address, and retry_unclear. */
CREATE OR REPLACE FUNCTION public.send_claim(p_ws uuid, p_limit integer DEFAULT 14)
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
  -- One that asked for it goes back in line instead (retry_unclear), up to its three tries.
  update email_messages set status = 'queued', claimed_at = null, send_after = now()
  where workspace_id = p_ws and status = 'sending' and claimed_at < now() - interval '10 minutes' and tx and attempts < 3 and tx_extra @> '{"retry_unclear": true}';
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
      coalesce(x.variant, e.ab->>'winner') as variant, coalesce(case when x.tx then x.tx_extra->>'from' end, e.from_email, s.from_email) as from_addr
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
          'subject', coalesce(m.tx_extra->>'subject', v.subject, e.subject), 'preheader', case when b.message_id is null then coalesce(m.tx_extra->>'preheader', v.preheader, e.preheader) else m.tx_extra->>'preheader' end,
          'html', coalesce(b.html, v.html, e.html), 'text', coalesce(b.text, v.text, e.text), 'finished', b.message_id is not null,
          'links', case when b.message_id is null then to_jsonb(coalesce(v.links, e.links)) else '[]'::jsonb end, 'variant', m.variant,
          'from_name', coalesce(m.from_name, e.from_name, s.from_name), 'from_email', m.from_addr, 'retry_unclear', coalesce((m.tx_extra->>'retry_unclear')::boolean, false),
          'reply_to', coalesce(m.reply_to, case when m.tx then e.reply_to end, s.reply_to), 'address', s.address, 'topic', (select name from topics where id = e.topic_id),
          'mail_from', d.mail_from, 'provider', case when d.provider = 'ses' and (d.ses_status = 'verified' or d.provider_id is null) then 'ses' else 'resend' end, 'per_second', s.per_second, 'attempts', tries, 'vars', m.vars, 'sender_user', m.sender_user,
          'cc', m.tx_extra->'cc', 'bcc', m.tx_extra->'bcc', 'headers', m.tx_extra->'headers', 'tags', m.tx_extra->'tags',
          'attachments', case when m.tx then (select jsonb_agg(jsonb_build_object('filename', a.filename, 'type', a.content_type, 'content', translate(encode(a.content, 'base64'), E'\n', '')) order by a.id)
            from tx_attachments a where a.message_id = m.id) end)
        from emails e left join email_variants v on v.email_id = e.id and v.key = m.variant left join tx_bodies b on m.tx and b.message_id = m.id where e.id = m.email_id));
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

/* One transactional send (244). The changes here: from, the key's domain, retry_unclear, replies and our own products' daily limit. */
CREATE OR REPLACE FUNCTION public.transactional_send_v2(p_ws uuid, p_email uuid, p_to text, p_data jsonb, p_key text, p_build jsonb, p_opts jsonb, p_files jsonb)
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
  new_id uuid := gen_random_uuid();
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
    addr := lower(coalesce(nullif(o->>'from', ''), e.from_email, s.from_email, ''));
    if addr = '' then raise exception 'no_sender'; end if;
    if o->>'key_domain' is not null and split_part(addr, '@', 2) <> (o->>'key_domain') and split_part(addr, '@', 2) not like '%.' || (o->>'key_domain') then
      raise exception 'key_domain:%', o->>'key_domain';
    end if;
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
    'headers', o->'headers', 'tags', o->'tags', 'attachments', o->'attachments_meta', 'finished', case when o ? 'body' then true end, 'scheduled_at', case when o ? 'send_at' then o->'send_at' end,
    'from', lower(nullif(o->>'from', '')), 'retry_unclear', case when (o->>'retry_unclear')::boolean then true end,
    -- Hide data in Logs: the values are kept only until the email has gone (tx_message_status).
    'hidden', case when e.hide_data then true end));
  if e.hide_data and (blocked or sink) then extra := extra - 'subject' - 'preheader'; end if;

  insert into email_messages (id, workspace_id, email_id, contact_id, to_email, dedupe, vars, status, skip_reason, reply_to, from_name, send_after,
    tx, test, tx_extra, sent_at, delivered_at)
  values (new_id, p_ws, e.id, cid, em, dd,
    case when e.hide_data and (blocked or sink) then tx_masked(p_data) else coalesce(p_data, '{}') end,
    case when blocked then 'skipped' when sink then 'delivered' else 'queued' end,
    case when blocked then 'suppressed' end, coalesce('r-' || new_id || '@' || nullif(o->>'reply_domain', ''), nullif(o->>'reply_to', '')), nullif(left(o->>'from_name', 100), ''), at_t,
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
    dcap := tx_day_limit(coalesce(s.tx_started_at, now()), s.own_product);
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

  if not blocked and not sink and jsonb_typeof(o->'body') = 'object' then
    insert into tx_bodies (message_id, html, text) values (mid, o->'body'->>'html', o->'body'->>'text');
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

/* Sending limits (232). The change here: our own products' daily limit. */
CREATE OR REPLACE FUNCTION public.transactional_usage(p_ws uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    'day_cap', tx_day_limit(s.tx_started_at, s.own_product), 'next_day_cap', tx_day_limit(coalesce(s.tx_started_at, now()) - interval '7 days', s.own_product),
    'paused', coalesce(s.tx_paused, false), 'paused_reason', s.tx_paused_reason,
    'from_name', s.from_name, 'from_email', s.from_email, 'reply_to', s.reply_to, 'test_sender', test_sender());
end;
$function$
;

/* A reply to a send: told to the workspace's webhooks, once each (p_ref), up to 50 a send. Answers how many it told. */
create or replace function public.tx_reply(p_message uuid, p_ref text, p_reply jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  m email_messages;
  e emails;
  pre text := 're:' || p_message || ':';
begin
  select * into m from email_messages where id = p_message and tx;
  if m.id is null then return 0; end if;
  if (select count(distinct d.ref) from webhook_endpoints x join webhook_deliveries d on d.endpoint_id = x.id
      where x.workspace_id = m.workspace_id and starts_with(d.ref, pre)) >= 50 then return 0; end if;
  select * into e from emails where id = m.email_id;
  return webhook_emit(m.workspace_id, 'email.replied', pre || p_ref, webhook_message_data(m, e) || jsonb_build_object('reply', p_reply), true);
end;
$$;
revoke execute on function public.tx_reply(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.tx_reply(uuid, text, jsonb) to service_role;
