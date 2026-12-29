-- Fixes to sending from the December 2026 audit.
--   blocks     a complaint or a hard bounce always blocks the person, also when the send had no clear answer, waits for
--              another try, or went twice.
--   order      transactional emails wait in the urgent lane, and a new domain's daily limit no longer holds up the rest.
--   retries    an email that asked for another try (retry_unclear) gets it after a worker stops.
--   content    an email that hasn't gone keeps its body, files and values; one that has lost them isn't sent blank.
--   the rest   Cancel can't take away emails on their way, Resume counts from then, the limit per person sees emails
--              being sent, a text is never sent twice, a submission let out of Spam reaches webhooks, and a mailbox just
--              connected again isn't marked broken by the sign-in before.
-- Safe to run twice. Old arguments still work, so the app and the worker from before keep working.

/* Only bounces and complaints after Resume count (send_health_check), as tx_resumed_at does for transactional. */
alter table public.send_settings add column if not exists resumed_at timestamptz;

/* A round of messages to send (258). The changes: it looks past emails that are put off or skipped, a campaign over its domain's daily limit waits whole, and an email with nothing left in it isn't sent. */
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
  mail jsonb;
  lset uuid;
  want int;
  seen int;
  capped uuid[] := '{}';
  began timestamptz := clock_timestamp();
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

  want := least(greatest(coalesce(p_limit, 14), 1), room, 200);
  -- Emails put off or skipped make room for the next ones, for up to two seconds.
  loop
    seen := 0;
    for m in
      select x.id, x.to_email, x.contact_id, x.email_id, x.vars, x.from_name, x.reply_to, x.sender_user, x.tx, x.tx_extra, x.attempts, e.kind, e.marketing,
        coalesce(x.variant, e.ab->>'winner') as variant, coalesce(case when x.tx then x.tx_extra->>'from' end, e.from_email, s.from_email) as from_addr
      from email_messages x join emails e on e.id = x.email_id
      where x.workspace_id = p_ws and x.status = 'queued' and x.send_after <= now() and (case when x.tx and not tx_optional(x.tx_extra) then not s.tx_paused when x.tx then not s.paused else mroom > 0 and not s.paused end)
      order by (not x.tx), tx_optional(x.tx_extra), (e.kind = 'broadcast'), x.send_after, x.id
      limit want - jsonb_array_length(out)
      for update of x skip locked
    loop
      seen := seen + 1;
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
        -- The whole campaign waits at once, so it isn't gone through a few at a time ahead of other domains.
        if m.email_id <> all(capped) then
          update email_messages set send_after = now() + interval '1 hour' where email_id = m.email_id and status = 'queued' and send_after <= now();
          capped := capped || m.email_id;
        end if;
        continue;
      end if;
      g := email_guard(m.id);
      if g is null then
        tries := m.attempts + 1;
        if left_n is not null then warm := warm || jsonb_build_object(d.id::text, left_n - 1); end if;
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
        into mail
        from emails e left join email_variants v on v.email_id = e.id and v.key = m.variant left join tx_bodies b on m.tx and b.message_id = m.id where e.id = m.email_id;
        -- What it says was deleted while it waited (before 261): never sent blank.
        if m.tx and coalesce(mail->>'html', '') = '' and coalesce(mail->>'text', '') = '' then
          update email_messages set status = 'failed', error = 'The content of this email is no longer kept' where id = m.id;
          continue;
        end if;
        -- The addresses its links went out with, read with the html itself: an edit a moment later can't come between.
        lset := null;
        if m.tx and coalesce(mail->'links', 'null') not in ('null', '[]') then
          lset := md5(mail->>'links')::uuid;
          insert into email_link_sets (email_id, id, links) values (m.email_id, lset, array(select jsonb_array_elements_text(mail->'links')))
          on conflict do nothing;
        end if;
        update email_messages set status = 'sending', claimed_at = now(), attempts = tries, link_set = lset where id = m.id;
        out := out || jsonb_build_array(mail);
      elsif g ? 'retry_at' then
        -- Quiet hours, a pause, or a domain that's off for now: it waits, never skipped.
        update email_messages set send_after = (g->>'retry_at')::timestamptz,
          error = case when g->>'reason' = 'domain_wait' then 'Waiting for the sending domain' else error end where id = m.id;
      else
        update email_messages set status = 'skipped', skip_reason = g->>'reason' where id = m.id;
      end if;
    end loop;
    exit when seen = 0 or jsonb_array_length(out) >= want;
    if clock_timestamp() > began + interval '2 seconds' then
      -- The worker stops at an empty round: come back for the rest.
      if out = '[]' then perform enqueue_job(p_ws, 'send', p_ws::text, '{"lane": "bulk"}', 1, 3); end if;
      exit;
    end if;
  end loop;
  return out;
end;
$function$;

/* Workspaces with emails due (232). The changes: retry_unclear is kept, and transactional emails take the urgent lane. */
CREATE OR REPLACE FUNCTION public.sends_due()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  n int := 0;
begin
  -- Mid-send when a worker stopped: back in line when the app asked for another try (as send_claim does), else unclear.
  update email_messages set status = 'queued', claimed_at = null, send_after = now()
  where status = 'sending' and claimed_at < now() - interval '10 minutes' and tx and attempts < 3 and tx_extra @> '{"retry_unclear": true}';
  update email_messages set status = 'unknown', error = 'The worker stopped mid-send; not sent again in case it went out'
  where status = 'sending' and claimed_at < now() - interval '10 minutes';
  for r in
    select x.workspace_id, bool_or(x.tx and not tx_optional(x.tx_extra)) as urgent from email_messages x
    join send_settings s on s.workspace_id = x.workspace_id and not (s.paused and s.tx_paused)
    where x.status = 'queued' and x.send_after <= now()
      and (case when x.tx then not s.tx_paused else not s.paused and coalesce(send_month_room(x.workspace_id), 1) > 0 end)
    group by x.workspace_id
    limit 500
  loop
    perform enqueue_job(r.workspace_id, 'send', r.workspace_id::text, case when r.urgent then '{"lane": "urgent"}' else '{}' end::jsonb, 0, 3);
    n := n + 1;
  end loop;
  return n;
end;
$function$;

/* As before; a transactional email waits in the urgent lane, so campaigns never hold up a sign-in code. */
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
  opt boolean := tx_optional(o);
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
    if (case when opt then s.paused else s.tx_paused end) then raise exception 'transactional_paused'; end if;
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

  blocked := exists (select 1 from suppressions where workspace_id = p_ws and email_clean = em and (e.marketing or opt or reason <> 'unsubscribed'))
          or exists (select 1 from erasures where workspace_id = p_ws and value_hash = sha256(convert_to(em, 'UTF8')));
  extra := jsonb_strip_nulls(jsonb_build_object('subject', o->'subject', 'preheader', o->'preheader', 'cc', o->'cc', 'bcc', o->'bcc',
    'headers', o->'headers', 'tags', o->'tags', 'attachments', o->'attachments_meta', 'finished', case when o ? 'body' then true end, 'scheduled_at', case when o ? 'send_at' then o->'send_at' end,
    'from', lower(nullif(o->>'from', '')), 'retry_unclear', case when (o->>'retry_unclear')::boolean then true end, 'optional', case when opt then true end,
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
  if not blocked and not sink then perform enqueue_job(p_ws, 'send', p_ws::text, case when opt then '{}' else '{"lane": "urgent"}' end::jsonb, greatest(0, ceil(extract(epoch from at_t - now())))::int, 3); end if;
  return jsonb_build_object('id', mid, 'status', st, 'repeat', false, 'test', is_test);
end;
$function$;

/* How a send ended. The change: a late yes counts for one that was marked unclear, put back in line or failed. */
CREATE OR REPLACE FUNCTION public.send_done(p_id uuid, p_outcome text, p_provider_id text DEFAULT NULL::text, p_error text DEFAULT NULL::text, p_delay_s integer DEFAULT 60)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m email_messages;
  delay int := least(greatest(coalesce(p_delay_s, 60), 1), 3600);
begin
  select * into m from email_messages where id = p_id for update;
  -- An answer that comes late still says it went.
  if m.id is null then return; end if;
  if m.status <> 'sending' and not (p_outcome = 'ok' and m.provider_id is null and m.status in ('unknown', 'queued', 'failed')) then return; end if;
  if p_outcome = 'ok' then
    update email_messages set status = 'sent', sent_at = now(), provider_id = nullif(p_provider_id, ''), error = null where id = p_id;
    if m.contact_id is not null then
      insert into contact_events (workspace_id, contact_id, kind, data, source)
      values (m.workspace_id, m.contact_id, 'email.sent', jsonb_build_object('email_id', m.email_id, 'message_id', m.id), 'email');
    end if;
  elsif p_outcome = 'later' then
    update email_messages set status = 'queued', claimed_at = null, attempts = greatest(attempts - 1, 0), error = left(p_error, 500), send_after = now() + make_interval(secs => delay) where id = p_id;
  elsif p_outcome = 'wait' then
    update email_messages set status = 'queued', claimed_at = null, attempts = greatest(attempts - 1, 0), error = left(p_error, 500),
      send_after = now() + make_interval(secs => least(greatest(coalesce(p_delay_s, 3600), 60), 86400)) where id = p_id;
  elsif p_outcome = 'retry' and m.attempts < 3 then
    update email_messages set status = 'queued', claimed_at = null, error = left(p_error, 500), send_after = now() + make_interval(secs => greatest(60 * m.attempts, delay)) where id = p_id;
  elsif p_outcome = 'unknown' then
    update email_messages set status = 'unknown', error = left(coalesce(p_error, 'No clear answer from Resend'), 500) where id = p_id;
  else
    update email_messages set status = 'failed', error = left(coalesce(p_error, 'Failed'), 500) where id = p_id;
  end if;
end;
$function$;

/* What a provider says about an email (258). The change: a bounce or a complaint counts for every email of ours, whatever the send's answer was. */
CREATE OR REPLACE FUNCTION public.email_event_apply(p_event jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m email_messages;
  k text := p_event->>'kind';
  at_ timestamptz := coalesce((p_event->>'at')::timestamptz, now());
  soft int;
  hit text[] := array(select lower(x) from jsonb_array_elements_text(case when jsonb_typeof(p_event->'recipients') = 'array' then p_event->'recipients' else '[]' end) x);
  copies text[];
  -- Only cc or bcc addresses are meant: the person it was sent to is fine.
  copy_only boolean;
  -- The email went twice, and this is about the other one.
  other boolean := false;
begin
  if k not in ('delivered', 'bounced', 'complained', 'rejected', 'delayed') then return 'ignored'; end if;
  if coalesce(p_event->>'provider_id', '') = '' then return 'unknown_message'; end if;
  select * into m from email_messages where provider_id = p_event->>'provider_id' for update;
  if m.id is null and coalesce(p_event->>'message_id', '') ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    -- The answer beat the worker's own note of the send (send_done), or the worker never had a clear one: the message's id,
    -- on the email as a tag, finds it. An event is proof that it went, so it's recorded as sent first.
    select * into m from email_messages where id = (p_event->>'message_id')::uuid for update;
    if m.provider_id is null and m.status in ('sending', 'unknown', 'queued', 'failed') then
      perform send_done(m.id, 'ok', p_event->>'provider_id');
      select * into m from email_messages where id = m.id;
    end if;
    other := m.provider_id is distinct from p_event->>'provider_id';
    -- Someone who complained, or an address that's gone, is blocked whichever one it was.
    if other and k not in ('bounced', 'complained') then return 'unknown_message'; end if;
  end if;
  if m.id is null then return 'unknown_message'; end if;
  copies := array(select lower(x) from jsonb_array_elements_text(coalesce(m.tx_extra->'cc', '[]') || coalesce(m.tx_extra->'bcc', '[]')) x
                  where lower(x) = any(hit) and lower(x) <> lower(m.to_email));
  copy_only := cardinality(hit) > 0 and hit <@ copies;
  begin
    insert into email_events (workspace_id, message_id, kind, data, event_id, at)
    values (m.workspace_id, m.id, k, coalesce(p_event->'detail', '{}') || jsonb_strip_nulls(jsonb_build_object('bounce', p_event->>'bounce', 'copy', case when copy_only then true end)), p_event->>'event_id', at_);
  exception when unique_violation then
    return 'duplicate';
  end;

  -- A copy that hard bounced is blocked by its own address, never the person's the email was sent to. When several people
  -- share a mail host SES can't say which one complained, so a copy is blocked for that only when no one else is named.
  if cardinality(copies) > 0 and ((k = 'bounced' and coalesce(p_event->>'bounce', 'hard') = 'hard') or (k = 'complained' and copy_only)) then
    perform suppress(m.workspace_id, 'email', (select jsonb_agg(jsonb_build_object('email_clean', x, 'reason',
      case when k = 'bounced' then 'bounced' when m.tx and tx_optional(m.tx_extra) then 'unsubscribed' else 'complained' end)) from unnest(copies) x));
  end if;
  if copy_only then
    if k = 'complained' then perform complaints_check(m.workspace_id); end if;
    return 'ok';
  end if;

  if k = 'delivered' then
    -- A late "delivered" never undoes a bounce or a complaint.
    update email_messages set status = case when status = 'sent' then 'delivered' else status end, delivered_at = coalesce(delivered_at, at_) where id = m.id;
  elsif k = 'rejected' then
    update email_messages set status = case when status in ('sent', 'delivered') then 'rejected' else status end where id = m.id;
  elsif k = 'bounced' then
    update email_messages set status = case when status = 'complained' then status else 'bounced' end, bounced = coalesce(p_event->>'bounce', 'hard') where id = m.id and not other;
    if coalesce(p_event->>'bounce', 'hard') = 'hard' then
      perform suppress(m.workspace_id, 'email', jsonb_build_array(jsonb_build_object('email_clean', lower(m.to_email), 'reason', 'bounced')));
    else
      select count(*) into soft from email_events v join email_messages vm on vm.id = v.message_id
      where v.workspace_id = m.workspace_id and v.kind = 'bounced' and v.data->>'bounce' = 'soft' and not v.data ? 'copy'
        and lower(vm.to_email) = lower(m.to_email) and v.at > now() - interval '30 days';
      if soft >= 3 then
        perform suppress(m.workspace_id, 'email', jsonb_build_array(jsonb_build_object('email_clean', lower(m.to_email), 'reason', 'bounced')));
      end if;
    end if;
  elsif k = 'complained' then
    update email_messages set status = 'complained', complained_at = coalesce(complained_at, at_) where id = m.id;
    perform suppress(m.workspace_id, 'email', jsonb_build_array(jsonb_build_object('email_clean', lower(m.to_email), 'reason', case when m.tx and tx_optional(m.tx_extra) then 'unsubscribed' else 'complained' end)));
    if m.contact_id is not null then
      insert into consents (workspace_id, contact_id, channel, basis, status, source)
      select m.workspace_id, m.contact_id, 'email', coalesce(c.basis, 'opt_in'), 'withdrawn', 'complaint'
      from (select (select basis from consents where contact_id = m.contact_id and channel = 'email' and basis <> 'none' order by at desc limit 1) as basis) c;
    end if;
    perform complaints_check(m.workspace_id);
  end if;

  if m.contact_id is not null and k in ('delivered', 'bounced', 'complained') then
    insert into contact_events (workspace_id, contact_id, kind, data, source, at)
    values (m.workspace_id, m.contact_id, 'email.' || k, jsonb_build_object('email_id', m.email_id, 'message_id', m.id), 'email', at_);
  end if;
  return 'ok';
end;
$function$;

/* Cancel a campaign (256). The change: it waits for a round being claimed. */
CREATE OR REPLACE FUNCTION public.email_campaign_cancel(p_ws uuid, p_email uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  e emails;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  -- One at a time with send_claim, so the check below sees the emails it just took.
  perform pg_advisory_xact_lock(hashtextextended('send_claim:' || p_ws::text, 0));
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
$function$;

/* Whether bounces or complaints pause sending (255). The change: campaigns count from Resume too. */
CREATE OR REPLACE FUNCTION public.send_health_check(p_ws uuid, p_tx boolean, p_kind text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  week := greatest(week, case when p_tx then s.tx_resumed_at else s.resumed_at end);
  select count(*), count(*) filter (where sent_at > now() - interval '1 day') into sent, day_sent
  from email_messages where workspace_id = p_ws and sent_at > week and (tx and not tx_optional(tx_extra)) = p_tx;
  select count(*), count(*) filter (where v.at > now() - interval '1 day') into bad, day_bad
  from email_events v join email_messages m on m.id = v.message_id
  where v.workspace_id = p_ws and v.kind = p_kind and v.at > week and (m.tx and not tx_optional(m.tx_extra)) = p_tx and (p_kind <> 'bounced' or v.data->>'bounce' = 'hard');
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
$function$;

/* Resume campaigns, and remember when. */
CREATE OR REPLACE FUNCTION public.send_resume(p_ws uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can resume sending'; end if;
  update send_settings set paused = false, paused_reason = null, paused_at = null, resumed_at = now(), updated_at = now() where workspace_id = p_ws and paused;
  if found then
    insert into audit_log (workspace_id, actor, action, target) values (p_ws, auth.uid(), 'sending.resume', p_ws::text);
    perform enqueue_job(p_ws, 'send', p_ws::text, '{}', 0, 3);
  end if;
end;
$function$;

/* Daily cleaning (244). The change: an email that hasn't gone keeps its values, body and files. */
CREATE OR REPLACE FUNCTION public.transactional_daily()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from api_keys where expires_at < now() - interval '30 days';
  update email_messages set vars = '{}', tx_extra = '{}'
  where id in (select id from email_messages where tx and status not in ('queued', 'sending') and created_at < now() - interval '30 days' and (vars <> '{}'::jsonb or tx_extra <> '{}'::jsonb) limit 50000);
  delete from tx_attachments a using email_messages m where m.id = a.message_id and m.status not in ('queued', 'sending') and a.created_at < now() - interval '8 days';
  delete from tx_bodies b using email_messages m where m.id = b.message_id and m.status not in ('queued', 'sending') and b.created_at < now() - interval '8 days';
  delete from tx_month where month < (date_trunc('month', now()) - interval '13 months')::date;
  delete from tx_day where day < now()::date - 40;
  delete from api_rate where at < now() - interval '1 hour';
  -- Transactional workflows (233): what a failed run was sent goes after a day, and the run itself after 30.
  delete from workflow_run_data d using workflow_runs r where r.id = d.run_id and r.ended_at < now() - interval '1 day';
  delete from workflow_runs where id in (select id from workflow_runs where tx and ended_at < now() - interval '30 days' limit 200000);
  -- A form's own workflow has a run for every answer (234): kept 90 days.
  delete from workflow_runs where id in (select id from workflow_runs where submission_id is not null and ended_at < now() - interval '90 days' limit 200000);
end;
$function$;

/* Whether an email may go (255). The change: the limit per person counts the ones being sent now. */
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
  sending_now int;
  tx_plain boolean;
  no_limits boolean;
  addr text;
  tester text := test_sender();
  opt boolean;
begin
  select * into m from email_messages where id = p_message;
  if not found then return jsonb_build_object('reason', 'missing'); end if;
  opt := m.tx and tx_optional(m.tx_extra);
  select * into e from emails where id = m.email_id;
  select * into s from send_settings where workspace_id = m.workspace_id;
  if s.workspace_id is null then return jsonb_build_object('reason', 'no_settings'); end if;
  -- Campaigns and workflows pause apart from transactional emails (232); a paused message waits.
  if (case when m.tx and not opt then s.tx_paused else s.paused end) then return jsonb_build_object('reason', 'paused', 'retry_at', p_now + interval '10 minutes'); end if;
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
             and (not tx_plain or opt or reason <> 'unsubscribed')) then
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

  select count(*) filter (where x.sent_at is not null), count(*) into sent_recent, sending_now from email_messages x join emails xe on xe.id = x.email_id
  where x.contact_id = c.id and xe.marketing and xe.kind <> 'test' and x.id <> m.id
    and (x.sent_at > p_now - make_interval(days => s.cap_days) or x.status = 'sending');
  if sent_recent >= s.cap_count then return jsonb_build_object('reason', 'cap'); end if;
  -- Full only with the ones being sent now: decided once they've gone.
  if sending_now >= s.cap_count then return jsonb_build_object('reason', 'cap', 'retry_at', p_now + interval '10 minutes'); end if;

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
$function$;

/* Take a text to send. The change: one whose first try was never noted is unclear, and never sent again. */
CREATE OR REPLACE FUNCTION public.text_take(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m text_messages%rowtype;
begin
  select * into m from text_messages where id = p_id for update;
  if m.id is null or m.status not in ('queued', 'sending') then return null; end if;
  -- Taken before and never finished: it may have gone, and Twilio can't tell a repeat.
  if m.status = 'sending' then
    update text_messages set status = 'unknown', error = 'The worker stopped mid-send; not sent again in case it went out', updated_at = now() where id = p_id;
    return null;
  end if;
  update text_messages set attempts = attempts + 1, status = 'sending', updated_at = now() where id = p_id;
  return to_jsonb(m) || jsonb_build_object(
    'attempts', m.attempts + 1,
    'stopped', coalesce((select jsonb_agg(o.sender) from text_optouts o where o.phone = m.to_phone), '[]'),
    'consent', (select status from consents where contact_id = m.contact_id and channel = 'sms' order by at desc, id limit 1),
    'meeting', (select jsonb_build_object('status', x.status, 'start_at', x.start_at) from meetings x where x.id = m.meeting_id),
    'twilio_source', (select s.id from sources s where s.workspace_id = m.workspace_id and s.kind = 'twilio' and s.status <> 'disconnected' order by s.created_at limit 1),
    'email', (select c.email_clean from contacts c where c.id = m.contact_id and c.deleted_at is null
              and not exists (select 1 from suppressions s where s.workspace_id = c.workspace_id and s.email_clean = c.email_clean)),
    'sending', (select jsonb_build_object('from_name', coalesce(ss.from_name, w.name), 'from_email', ss.from_email, 'reply_to', ss.reply_to)
                from workspaces w left join send_settings ss on ss.workspace_id = w.id where w.id = m.workspace_id)
  );
end;
$function$;

/* A submission held as spam when it came in, and let out: its webhooks go then. One marked by hand had its own already. */
drop trigger if exists submissions_webhooks_release on public.submissions;
create trigger submissions_webhooks_release after update of spam on public.submissions for each row
  when (old.spam and not new.spam and new.contact_id is null) execute function public.submissions_webhooks();

/* p_was: the sign-in the send used. One connected since is left alone. */
drop function if exists public.mailbox_token_save(uuid, text);
drop function if exists public.mailbox_broken(uuid, text);
CREATE OR REPLACE FUNCTION public.mailbox_token_save(p_id uuid, p_sealed text, p_was text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update mailboxes set sealed = p_sealed, updated_at = now() where id = p_id and (p_was is null or sealed = p_was);
$function$;

CREATE OR REPLACE FUNCTION public.mailbox_broken(p_id uuid, p_error text, p_was text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  b mailboxes%rowtype;
  tell boolean;
begin
  select * into b from mailboxes where id = p_id for update;
  if b.id is null or b.sealed <> p_was then return null; end if;
  if b.status = 'ok' then
    update mailboxes set status = 'reconnect', error = left(p_error, 500), broken_at = now(), updated_at = now() where id = p_id returning * into b;
  end if;
  tell := b.told_at is null or b.told_at < b.broken_at;
  if tell then update mailboxes set told_at = now() where id = p_id; end if;
  return jsonb_build_object('tell', tell, 'email', (select lower(u.email) from auth.users u where u.id = b.user_id), 'mailbox', b.email, 'provider', b.provider, 'broken_at', b.broken_at);
end;
$function$;

revoke execute on function public.mailbox_token_save(uuid, text, text), public.mailbox_broken(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mailbox_token_save(uuid, text, text), public.mailbox_broken(uuid, text, text) to service_role;

notify pgrst, 'reload schema';
