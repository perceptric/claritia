-- Fixes to what happens after a transactional email goes (docs/transactional-build.md).
--   links     a tracked link's token says its place in the email. A sent email kept the design's current list, so an edit
--             sent old buttons to new addresses. Each send now keeps the list it went out with. Emails sent before this
--             open what they did.
--   events    SES can answer before the worker has noted its message id. The answer was dropped, so a bounce blocked no one.
--             It's now matched by our own id, which every email carries as a tag.
--   copies    a cc or bcc that bounced or complained blocked the person the email was sent to. It now blocks the copy.
-- Every function keeps its arguments and its answer, so the app and the worker from before keep working.

/* The links an email went out with, once for each different list. A send names its own (email_messages.link_set). */
create table if not exists public.email_link_sets (
  email_id uuid not null references public.emails (id) on delete cascade,
  id uuid not null,
  links text[] not null,
  primary key (email_id, id)
);
alter table public.email_link_sets enable row level security;
revoke all on public.email_link_sets from anon, authenticated;
alter table public.email_messages add column if not exists link_set uuid;

/* A round of messages to send (255). The change here: a transactional send keeps its links. */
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
    select x.id, x.to_email, x.contact_id, x.email_id, x.vars, x.from_name, x.reply_to, x.sender_user, x.tx, x.tx_extra, x.attempts, e.kind, e.marketing,
      coalesce(x.variant, e.ab->>'winner') as variant, coalesce(case when x.tx then x.tx_extra->>'from' end, e.from_email, s.from_email) as from_addr
    from email_messages x join emails e on e.id = x.email_id
    where x.workspace_id = p_ws and x.status = 'queued' and x.send_after <= now() and (case when x.tx and not tx_optional(x.tx_extra) then not s.tx_paused when x.tx then not s.paused else mroom > 0 and not s.paused end)
    order by (not x.tx), tx_optional(x.tx_extra), (e.kind = 'broadcast'), x.send_after, x.id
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
  return out;
end;
$function$
;

/* A click (176). The change here: the send's own links. */
create or replace function public.email_click(p_message uuid, p_link int, p_human boolean, p_data jsonb default '{}') returns text
language plpgsql security definer set search_path = public as $$
declare
  m email_messages;
  url text;
  human boolean := p_human;
begin
  select * into m from email_messages where id = p_message;
  if m.id is null then return null; end if;
  -- The links this message went out with (258), else those of the version it got (176), so a click index matches the
  -- HTML that was sent.
  select (coalesce((select s.links from email_link_sets s where s.email_id = m.email_id and s.id = m.link_set), v.links, e.links))[p_link + 1] into url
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

/* What became of an email (255). The changes here: events that come early, and copies. */
create or replace function public.email_event_apply(p_event jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  m email_messages;
  k text := p_event->>'kind';
  at_ timestamptz := coalesce((p_event->>'at')::timestamptz, now());
  soft int;
  hit text[] := array(select lower(x) from jsonb_array_elements_text(case when jsonb_typeof(p_event->'recipients') = 'array' then p_event->'recipients' else '[]' end) x);
  copies text[];
  -- Only cc or bcc addresses are meant: the person it was sent to is fine.
  copy_only boolean;
begin
  if k not in ('delivered', 'bounced', 'complained', 'rejected', 'delayed') then return 'ignored'; end if;
  if coalesce(p_event->>'provider_id', '') = '' then return 'unknown_message'; end if;
  select * into m from email_messages where provider_id = p_event->>'provider_id' for update;
  if m.id is null and coalesce(p_event->>'message_id', '') ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    -- The answer beat the worker's own note of the send (send_done): the message's id, on the email as a tag, finds it.
    -- An event is proof that it went, so it's recorded as sent first.
    select * into m from email_messages where id = (p_event->>'message_id')::uuid for update;
    if m.status = 'sending' then
      perform send_done(m.id, 'ok', p_event->>'provider_id');
      select * into m from email_messages where id = m.id;
    end if;
    if m.provider_id is distinct from p_event->>'provider_id' then return 'unknown_message'; end if;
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
    update email_messages set status = case when status = 'complained' then status else 'bounced' end, bounced = coalesce(p_event->>'bounce', 'hard') where id = m.id;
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
$$;
