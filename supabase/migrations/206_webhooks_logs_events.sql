-- Transactional v2, stage T-B (docs/transactional-newsletter-v4-plan.md T4, T5, T7, T10, T12).
--   Webhooks for every send: the endpoints of 081 and 127 take email, person and newsletter events too. Each event
--   writes one delivery per endpoint that wants it (webhook_emit) and queues a webhook_deliver job in the bulk lane.
--   A try that fails waits 30 s, then 1, 2, 4, 8, 16, 32 and 64 minutes (the worker picks the wait). A 410 Gone, or
--   20 failed deliveries in a row, turns the endpoint off and emails the team. Each delivery keeps the first 2 KB of
--   the answer.
--   The request log: every /api/v1 call, written after the answer, kept 30 days in monthly parts.
--   Events from the API (POST /api/v1/events) land on the person's activity as 'api.event' and start each live
--   workflow whose trigger is { kind: "event", name, where } at once, keyed by the event so it starts once.
--   A sample event on each transactional email, and the 15-minute approvals the MCP tools ask for before sending.

-- Endpoints and deliveries ----------------------------------------------------------------------------------------

alter table public.webhook_endpoints drop constraint if exists webhook_endpoints_events_check;
alter table public.webhook_endpoints add constraint webhook_endpoints_events_check check (
  cardinality(events) >= 1 and events <@ array[
    'meeting.booked', 'meeting.rescheduled', 'meeting.canceled', 'meeting.held', 'meeting.no_show', 'form.submitted', 'lead.routed',
    'email.sent', 'email.delivered', 'email.opened', 'email.clicked', 'email.bounced', 'email.complained', 'email.suppressed', 'email.failed',
    'person.created', 'person.updated', 'person.unsubscribed',
    'newsletter.subscribed', 'newsletter.unsubscribed', 'newsletter.paid'
  ]
);
-- Email events only for transactional emails, unless switched off.
alter table public.webhook_endpoints add column if not exists tx_only boolean not null default true;
-- Deliveries that ended failed since the last one that worked. At 20 the endpoint turns off.
alter table public.webhook_endpoints add column if not exists failures_in_row int not null default 0;
-- Why the endpoint was turned off for the team ('gone': it answered 410; 'failing': 20 failures in a row).
alter table public.webhook_endpoints add column if not exists off_reason text check (off_reason in ('gone', 'failing'));
alter table public.webhook_endpoints add column if not exists off_at timestamptz;

alter table public.webhook_deliveries add column if not exists answer_head text check (length(answer_head) <= 2048);
alter table public.webhook_deliveries add column if not exists next_at timestamptz;
create index if not exists webhook_deliveries_ws on public.webhook_deliveries (workspace_id, created_at desc);

-- Turning an endpoint back on starts its count again.
create or replace function public.webhook_endpoints_on() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.active and not old.active then
    new.failures_in_row := 0;
    new.off_reason := null;
    new.off_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists webhook_endpoints_on on public.webhook_endpoints;
create trigger webhook_endpoints_on before update of active on public.webhook_endpoints for each row execute function public.webhook_endpoints_on();

/*
 * One event to every endpoint that wants it. p_ref names what it came from, so each is sent once per endpoint.
 * p_tx: the event is about a transactional email (endpoints with tx_only skip other email events).
 * The body is { id, type, event, created_at, workspace_id, test, data }; event repeats type for older receivers.
 */
create or replace function public.webhook_emit(p_ws uuid, p_event text, p_ref text, p_data jsonb, p_tx boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare
  ep record;
  did uuid;
  n int := 0;
  body jsonb;
begin
  for ep in
    select e.id from webhook_endpoints e
    where e.workspace_id = p_ws and e.active and p_event = any(e.events)
      and (p_event not like 'email.%' or not e.tx_only or p_tx)
    order by e.created_at
  loop
    if body is null then
      body := jsonb_build_object('id', 'evt_' || replace(gen_random_uuid()::text, '-', ''), 'type', p_event, 'event', p_event,
                                 'created_at', now(), 'workspace_id', p_ws, 'test', false, 'data', coalesce(p_data, '{}'::jsonb));
    end if;
    did := null;
    insert into webhook_deliveries (workspace_id, endpoint_id, event, ref, body, frozen)
    values (p_ws, ep.id, p_event, left(p_ref, 80), body, true)
    on conflict (endpoint_id, ref) where ref is not null do nothing
    returning id into did;
    if did is not null then
      perform enqueue_job(p_ws, 'webhook_deliver', did::text, jsonb_build_object('delivery_id', did, 'lane', 'bulk'), 0, 9);
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

-- Is any endpoint of the workspace on for this event? The triggers ask first, so a workspace with none pays one read.
create or replace function public.webhook_wanted(p_ws uuid, p_event text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from webhook_endpoints e where e.workspace_id = p_ws and e.active and p_event = any(e.events));
$$;

-- A send as the API shows it (T3): its email, address, status and times.
create or replace function public.webhook_message_data(m email_messages, e emails) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', m.id, 'email', e.slug, 'email_id', m.email_id, 'email_name', e.name, 'transactional', e.kind = 'transactional',
    'to', m.to_email, 'contact_id', m.contact_id, 'status', m.status, 'skip_reason', m.skip_reason, 'error', m.error,
    'provider_message_id', m.provider_id, 'bounce', m.bounced, 'created_at', m.created_at, 'sent_at', m.sent_at,
    'delivered_at', m.delivered_at, 'opened_at', m.first_open_at, 'clicked_at', m.first_click_at, 'complained_at', m.complained_at
  );
$$;

-- Email events, from the send's own row: one per change, so a later change never repeats an earlier one.
create or replace function public.email_messages_webhooks() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  evs text[] := '{}';
  ev text;
  e emails%rowtype;
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    ev := case new.status
      when 'sent' then 'email.sent'
      when 'delivered' then 'email.delivered'
      when 'bounced' then 'email.bounced'
      when 'complained' then 'email.complained'
      when 'failed' then 'email.failed'
      when 'rejected' then 'email.failed'
      when 'suppressed' then 'email.suppressed'
      when 'skipped' then case when new.skip_reason in ('suppressed', 'bounced', 'complained', 'blocked') then 'email.suppressed' end
    end;
    if ev is not null then evs := evs || ev; end if;
  end if;
  if tg_op = 'UPDATE' then
    if new.first_open_at is not null and old.first_open_at is null and not new.bot_open then evs := evs || 'email.opened'::text; end if;
    if new.first_click_at is not null and old.first_click_at is null then evs := evs || 'email.clicked'::text; end if;
  end if;
  if cardinality(evs) = 0 then return null; end if;
  if not exists (select 1 from webhook_endpoints x where x.workspace_id = new.workspace_id and x.active and x.events && evs) then return null; end if;
  select * into e from emails where id = new.email_id;
  foreach ev in array evs loop
    perform webhook_emit(new.workspace_id, ev, 'em:' || new.id || ':' || ev, webhook_message_data(new, e), e.kind = 'transactional');
  end loop;
  return null;
end;
$$;
drop trigger if exists email_messages_webhooks_new on public.email_messages;
create trigger email_messages_webhooks_new after insert on public.email_messages
  for each row when (new.status in ('skipped', 'suppressed', 'failed', 'rejected')) execute function public.email_messages_webhooks();
drop trigger if exists email_messages_webhooks on public.email_messages;
create trigger email_messages_webhooks after update of status, first_open_at, first_click_at on public.email_messages
  for each row execute function public.email_messages_webhooks();

-- A person as the API shows them.
create or replace function public.webhook_person_data(c contacts) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'email', c.email, 'first_name', c.first_name, 'last_name', c.last_name, 'title', c.title,
                            'phone', c.phone, 'country', c.country, 'timezone', c.timezone, 'source', c.source,
                            'fields', coalesce(c.fields, '{}'::jsonb), 'created_at', c.created_at, 'updated_at', c.updated_at);
$$;

create or replace function public.contacts_webhooks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deleted_at is not null or new.email is null then return null; end if;
  if tg_op = 'INSERT' then
    if webhook_wanted(new.workspace_id, 'person.created') then
      perform webhook_emit(new.workspace_id, 'person.created', 'pc:' || new.id, webhook_person_data(new), false);
    end if;
  elsif (new.email, new.first_name, new.last_name, new.title, new.phone, new.country, new.timezone, new.fields)
        is distinct from (old.email, old.first_name, old.last_name, old.title, old.phone, old.country, old.timezone, old.fields) then
    if webhook_wanted(new.workspace_id, 'person.updated') then
      -- One a second at most per person: a burst of edits is one event.
      perform webhook_emit(new.workspace_id, 'person.updated', 'pu:' || new.id || ':' || floor(extract(epoch from clock_timestamp()))::bigint,
                           webhook_person_data(new), false);
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists contacts_webhooks_new on public.contacts;
create trigger contacts_webhooks_new after insert on public.contacts for each row execute function public.contacts_webhooks();
drop trigger if exists contacts_webhooks on public.contacts;
create trigger contacts_webhooks after update of email, first_name, last_name, title, phone, country, timezone, fields on public.contacts
  for each row execute function public.contacts_webhooks();

-- An unsubscribe from marketing (the suppression list's 'unsubscribed').
create or replace function public.suppressions_webhooks() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c contacts%rowtype;
begin
  if new.reason <> 'unsubscribed' or not webhook_wanted(new.workspace_id, 'person.unsubscribed') then return null; end if;
  select * into c from contacts where workspace_id = new.workspace_id and email_clean = new.email_clean and deleted_at is null;
  perform webhook_emit(new.workspace_id, 'person.unsubscribed', 'pun:' || md5(new.email_clean) || ':' || floor(extract(epoch from new.at))::bigint,
    case when c.id is null then jsonb_build_object('email', new.email_clean) else webhook_person_data(c) end
      || jsonb_build_object('unsubscribed_at', new.at, 'source', new.source), false);
  return null;
end;
$$;
drop trigger if exists suppressions_webhooks on public.suppressions;
create trigger suppressions_webhooks after insert on public.suppressions for each row execute function public.suppressions_webhooks();

-- Joining or leaving a newsletter.
create or replace function public.subscriptions_webhooks() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  ev text := case new.status when 'subscribed' then 'newsletter.subscribed' else 'newsletter.unsubscribed' end;
  c contacts%rowtype;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return null; end if;
  if not webhook_wanted(new.workspace_id, ev) then return null; end if;
  select * into c from contacts where id = new.contact_id;
  perform webhook_emit(new.workspace_id, ev, 'ns:' || new.topic_id || ':' || new.contact_id || ':' || new.status || ':' || floor(extract(epoch from new.at))::bigint,
    jsonb_build_object('newsletter', (select jsonb_build_object('id', t.id, 'name', t.name) from topics t where t.id = new.topic_id),
                       'person', webhook_person_data(c), 'status', new.status, 'at', new.at), false);
  return null;
end;
$$;
drop trigger if exists subscriptions_webhooks on public.subscriptions;
create trigger subscriptions_webhooks after insert or update of status on public.subscriptions for each row execute function public.subscriptions_webhooks();

-- A paid plan that starts (or starts again after it ended).
create or replace function public.paid_subscriptions_webhooks() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c contacts%rowtype;
begin
  if new.status not in ('active', 'trialing') then return null; end if;
  if tg_op = 'UPDATE' and old.status in ('active', 'trialing') then return null; end if;
  if not webhook_wanted(new.workspace_id, 'newsletter.paid') then return null; end if;
  select * into c from contacts where id = new.contact_id;
  perform webhook_emit(new.workspace_id, 'newsletter.paid', 'np:' || new.topic_id || ':' || new.contact_id || ':' || floor(extract(epoch from now()))::bigint,
    jsonb_build_object('newsletter', (select jsonb_build_object('id', t.id, 'name', t.name) from topics t where t.id = new.topic_id),
                       'person', webhook_person_data(c), 'plan', new.plan, 'status', new.status, 'amount_cents', new.amount_cents,
                       'current_period_end', new.current_period_end), false);
  return null;
end;
$$;
drop trigger if exists paid_subscriptions_webhooks on public.paid_subscriptions;
create trigger paid_subscriptions_webhooks after insert or update of status on public.paid_subscriptions for each row execute function public.paid_subscriptions_webhooks();

/*
 * How a try ended, with the first 2 KB of the answer and, for a retry, when the next try goes. A delivery that ends
 * failed counts toward the endpoint's 20 in a row; one that works clears it. A 410 Gone turns the endpoint off at
 * once. Turning off queues the team's email. Answers whether this try turned the endpoint off.
 */
create or replace function public.webhook_done(p_id uuid, p_status text, p_code int, p_error text, p_head text, p_next_s int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  d webhook_deliveries%rowtype;
  e webhook_endpoints%rowtype;
  off text;
begin
  update webhook_deliveries set status = p_status, code = p_code, error = left(p_error, 500), sent_at = now(),
    answer_head = left(p_head, 2048),
    next_at = case when p_status = 'retrying' and p_next_s is not null then now() + make_interval(secs => p_next_s) end
  where id = p_id returning * into d;
  if d.id is null then return false; end if;
  select * into e from webhook_endpoints where id = d.endpoint_id for update;
  if e.id is null then return false; end if;
  if p_status = 'done' then
    update webhook_endpoints set last_ok_at = now(), failing_since = null, failures_in_row = 0 where id = e.id;
    return false;
  end if;
  if d.test then
    update webhook_endpoints set last_fail_at = now(), last_error = left(p_error, 500) where id = e.id;
    return false;
  end if;
  if p_code = 410 and e.via = 'app' and e.active then off := 'gone';
  elsif p_status = 'failed' and e.via = 'app' and e.active and e.failures_in_row + 1 >= 20 then off := 'failing';
  end if;
  update webhook_endpoints set
    last_fail_at = now(),
    failing_since = coalesce(failing_since, now()),
    failures_in_row = failures_in_row + case when p_status = 'failed' then 1 else 0 end,
    active = case when off is not null then false
                  when via <> 'app' and failing_since < now() - interval '3 days' then false
                  else active end,
    off_reason = coalesce(off, off_reason),
    off_at = case when off is not null then now() else off_at end,
    last_error = left(case when via <> 'app' and active and failing_since < now() - interval '3 days' then 'Paused after 3 days of failed sends. ' || coalesce(p_error, '') else p_error end, 500)
  where id = e.id;
  if off is not null then
    perform enqueue_job(e.workspace_id, 'webhook_off_email', e.id::text || ':' || floor(extract(epoch from now()))::bigint,
                        jsonb_build_object('endpoint_id', e.id, 'reason', off), 0, 5);
    return true;
  end if;
  return false;
end;
$$;

-- The old four-value form stays for callers that don't know the answer's head.
create or replace function public.webhook_done(p_id uuid, p_status text, p_code int, p_error text) returns void
language sql security definer set search_path = public as $$
  select public.webhook_done(p_id, p_status, p_code, p_error, null, null);
$$;

-- What the off email says: the endpoint, why, and who to send it to (the workspace's owners).
create or replace function public.webhook_off_info(p_endpoint uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', e.id, 'workspace_id', e.workspace_id, 'host', e.host, 'description', e.description, 'active', e.active,
    'off_reason', e.off_reason, 'last_error', e.last_error, 'workspace', w.name,
    'to', coalesce((select jsonb_agg(u.email) from workspace_members m join auth.users u on u.id = m.user_id
                    where m.workspace_id = e.workspace_id and m.role = 'owner' and u.email is not null), '[]'::jsonb))
  from webhook_endpoints e join workspaces w on w.id = e.workspace_id where e.id = p_endpoint;
$$;

-- Send again: a new try with the same body, joining its job when one is waiting.
create or replace function public.webhook_resend(p_ws uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ev text;
begin
  update webhook_deliveries set status = 'pending', error = null, next_at = null where id = p_id and workspace_id = p_ws returning event into ev;
  if not found then raise exception 'not_found'; end if;
  if ev like 'meeting.%' or ev in ('form.submitted', 'lead.routed') then
    perform enqueue_job(p_ws, 'meeting_webhook', p_id::text, jsonb_build_object('delivery_id', p_id), 0, 8);
  else
    perform enqueue_job(p_ws, 'webhook_deliver', p_id::text, jsonb_build_object('delivery_id', p_id, 'lane', 'bulk'), 0, 9);
  end if;
end;
$$;

-- The Webhooks page: the endpoints people made, with the new switches and why one turned off.
create or replace function public.webhooks_list(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'host', e.host, 'secret_hint', e.secret_hint, 'events', e.events, 'description', e.description, 'active', e.active,
    'last_ok_at', e.last_ok_at, 'last_fail_at', e.last_fail_at, 'last_error', e.last_error, 'created_at', e.created_at,
    'tx_only', e.tx_only, 'failures_in_row', e.failures_in_row, 'off_reason', e.off_reason, 'off_at', e.off_at,
    'sent', (select count(*) from webhook_deliveries d where d.endpoint_id = e.id and d.status = 'done' and d.created_at > now() - interval '30 days'),
    'failed', (select count(*) from webhook_deliveries d where d.endpoint_id = e.id and d.status = 'failed' and d.created_at > now() - interval '30 days')
  ) order by e.created_at), '[]')
  from webhook_endpoints e where e.workspace_id = p_ws and e.via = 'app';
$$;

-- One endpoint's last sends, newest first, with the answer's head and the next try's time.
create or replace function public.webhook_deliveries_list(p_ws uuid, p_endpoint uuid, p_limit int default 50) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
    select d.id, d.event, d.meeting_id, d.status, d.attempts, d.code, d.error, d.test, d.created_at, d.sent_at, d.body, d.answer_head, d.next_at
    from webhook_deliveries d
    where d.endpoint_id = p_endpoint and d.workspace_id = p_ws
    order by d.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) x;
$$;

-- GET /api/v1/webhook-events: every endpoint's sends, newest first, a page at a time (p_before: the last page's oldest).
create or replace function public.webhook_events_page(p_ws uuid, p_endpoint uuid, p_status text, p_before timestamptz, p_limit int) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
    select d.id, d.endpoint_id, d.event as type, d.status, d.attempts, d.code as answer_code, d.answer_head, d.error, d.test,
           d.created_at, d.sent_at, d.next_at, d.body->>'id' as event_id
    from webhook_deliveries d join webhook_endpoints e on e.id = d.endpoint_id and e.via = 'app'
    where d.workspace_id = p_ws
      and (p_endpoint is null or d.endpoint_id = p_endpoint)
      and (p_status is null or d.status = p_status)
      and (p_before is null or d.created_at < p_before)
    order by d.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  ) x;
$$;

-- The Transactional only switch.
create or replace function public.webhook_tx_only(p_ws uuid, p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update webhook_endpoints set tx_only = coalesce(p_on, true), updated_at = now() where id = p_id and workspace_id = p_ws and via = 'app';
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- Sends are kept 30 days (redefined from 086 to keep its batches).
create or replace function public.webhook_prune() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform prune_batch('public.webhook_deliveries', format('created_at < %L', now() - interval '30 days'));
end;
$$;

-- The request log -------------------------------------------------------------------------------------------------

create table if not exists public.api_requests (
  id bigint generated always as identity,
  workspace_id uuid not null,
  key_id uuid,
  method text not null check (length(method) <= 10),
  route text not null check (length(route) <= 200),
  status smallint not null,
  ms int not null default 0,
  request_id text check (length(request_id) <= 100),
  error_code text check (length(error_code) <= 60),
  error_message text check (length(error_message) <= 300),
  created_at timestamptz not null default now(),
  primary key (id, created_at)
) partition by range (created_at);
create index if not exists api_requests_ws on public.api_requests (workspace_id, created_at desc);
alter table public.api_requests enable row level security;
drop policy if exists "members read" on public.api_requests;
create policy "members read" on public.api_requests for select using (is_member(workspace_id));
revoke all on public.api_requests from anon;
revoke insert, update, delete on public.api_requests from authenticated;

-- This month's part and the next two; parts older than two months go (the daily prune keeps 30 days).
create or replace function public.api_requests_roll() returns void
language plpgsql security definer set search_path = public as $$
declare
  m date;
  name text;
  r record;
begin
  for i in 0..2 loop
    m := (date_trunc('month', now()) + make_interval(months => i))::date;
    name := 'api_requests_' || to_char(m, 'YYYY_MM');
    if to_regclass('partitions.' || name) is null then
      execute format('create table partitions.%I partition of public.api_requests for values from (%L) to (%L)', name, m, (m + interval '1 month')::date);
      execute format('alter table partitions.%I enable row level security', name);
      execute format('revoke all on partitions.%I from public, anon, authenticated', name);
    end if;
  end loop;
  for r in
    select c.relname from pg_inherits i join pg_class c on c.oid = i.inhrelid join pg_namespace n on n.oid = c.relnamespace
    where i.inhparent = 'public.api_requests'::regclass and n.nspname = 'partitions' and c.relname ~ '^api_requests_[0-9]{4}_[0-9]{2}$'
  loop
    if to_date(right(r.relname, 7), 'YYYY_MM') < (date_trunc('month', now()) - interval '2 months')::date then
      execute format('drop table partitions.%I', r.relname);
    end if;
  end loop;
end;
$$;
select public.api_requests_roll();

/*
 * One call, logged after its answer went: by the key's hash, so a route needs nothing but the request. A call with no
 * working key has no workspace and isn't logged. The key's last use moves at most once a minute.
 */
create or replace function public.api_request_log(p_hash text, p_method text, p_route text, p_status int, p_ms int, p_request_id text, p_code text, p_message text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  k api_keys%rowtype;
begin
  select * into k from api_keys where key_hash = p_hash;
  if k.id is null then return false; end if;
  if to_regclass('partitions.api_requests_' || to_char(now(), 'YYYY_MM')) is null then perform api_requests_roll(); end if;
  insert into api_requests (workspace_id, key_id, method, route, status, ms, request_id, error_code, error_message)
  values (k.workspace_id, k.id, left(upper(p_method), 10), left(p_route, 200), p_status, greatest(coalesce(p_ms, 0), 0), left(p_request_id, 100),
          left(p_code, 60), left(p_message, 300));
  if k.last_used_at is null or k.last_used_at < now() - interval '1 minute' then
    update api_keys set last_used_at = now() where id = k.id;
  end if;
  return true;
end;
$$;

-- A page of the log, newest first, with each key's name and start. p_class: '2xx', '4xx' or '5xx'.
create or replace function public.api_requests_page(p_ws uuid, p_class text, p_key uuid, p_before timestamptz, p_limit int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return (
    select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
      select r.id, r.method, r.route, r.status, r.ms, r.request_id, r.error_code, r.error_message, r.created_at, r.key_id,
             k.name as key_name, k.prefix as key_prefix
      from api_requests r left join api_keys k on k.id = r.key_id
      where r.workspace_id = p_ws and r.created_at > now() - interval '30 days'
        and (p_key is null or r.key_id = p_key)
        and (p_class is null or (p_class = '2xx' and r.status between 200 and 299) or (p_class = '4xx' and r.status between 400 and 499)
             or (p_class = '5xx' and r.status >= 500))
        and (p_before is null or r.created_at < p_before)
      order by r.created_at desc
      limit least(greatest(coalesce(p_limit, 100), 1), 100)
    ) x
  );
end;
$$;

create or replace function public.api_requests_prune() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform api_requests_roll();
  delete from api_requests where created_at < now() - interval '30 days';
end;
$$;

-- Events from the API (T10) -----------------------------------------------------------------------------------------

-- The idempotency keys of events, kept a day.
create table if not exists public.api_event_keys (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  key text not null check (length(key) between 1 and 200),
  answer jsonb not null,
  at timestamptz not null default now(),
  primary key (workspace_id, key)
);
alter table public.api_event_keys enable row level security;
revoke all on public.api_event_keys from anon, authenticated;

-- Does one property pass a trigger's test? Ops as the router's (src/lib/router/types.ts).
create or replace function public.event_cond_match(p_props jsonb, c jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  v jsonb := p_props -> (c->>'field');
  s text := case when v is null or jsonb_typeof(v) = 'null' then null when jsonb_typeof(v) = 'string' then v #>> '{}' else v::text end;
  want jsonb := c->'value';
  w text := case when want is null or jsonb_typeof(want) = 'null' then null when jsonb_typeof(want) = 'string' then want #>> '{}' else want::text end;
  n numeric;
begin
  case c->>'op'
    when 'filled' then return coalesce(s, '') <> '';
    when 'empty' then return coalesce(s, '') = '';
    when 'is' then return lower(s) = lower(w);
    when 'is_not' then return s is null or lower(s) <> lower(w);
    when 'contains' then return position(lower(coalesce(w, '')) in lower(coalesce(s, ''))) > 0 and s is not null;
    when 'starts_with' then return s is not null and lower(s) like lower(replace(replace(coalesce(w, ''), '%', '\%'), '_', '\_')) || '%';
    when 'one_of' then return s is not null and jsonb_typeof(want) = 'array' and exists (select 1 from jsonb_array_elements(want) x where lower(case when jsonb_typeof(x) = 'string' then x #>> '{}' else x::text end) = lower(s));
    when 'not_one_of' then return s is null or jsonb_typeof(want) <> 'array' or not exists (select 1 from jsonb_array_elements(want) x where lower(case when jsonb_typeof(x) = 'string' then x #>> '{}' else x::text end) = lower(s));
    else null;
  end case;
  if s is null or s !~ '^\s*-?\d+(\.\d+)?\s*$' then return false; end if;
  n := s::numeric;
  case c->>'op'
    when 'gt' then return w ~ '^\s*-?\d+(\.\d+)?\s*$' and n > w::numeric;
    when 'gte' then return w ~ '^\s*-?\d+(\.\d+)?\s*$' and n >= w::numeric;
    when 'lt' then return w ~ '^\s*-?\d+(\.\d+)?\s*$' and n < w::numeric;
    when 'lte' then return w ~ '^\s*-?\d+(\.\d+)?\s*$' and n <= w::numeric;
    when 'between' then
      return jsonb_typeof(want) = 'array' and jsonb_array_length(want) = 2
        and (want->>0) ~ '^\s*-?\d+(\.\d+)?\s*$' and (want->>1) ~ '^\s*-?\d+(\.\d+)?\s*$'
        and n between (want->>0)::numeric and (want->>1)::numeric;
    else return false;
  end case;
end;
$$;

-- Every test passes (an empty list passes).
create or replace function public.event_where_match(p_props jsonb, p_where jsonb) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(bool_and(event_cond_match(coalesce(p_props, '{}'::jsonb), c)), true)
  from jsonb_array_elements(case when jsonb_typeof(p_where) = 'array' then p_where else '[]'::jsonb end) c;
$$;

/*
 * POST /api/v1/events. Finds the person by email, or adds them when p_add (source api, no marketing consent; adding
 * them starts no list workflow). p_fields are saved onto them. The event is kept on their activity and starts each
 * live workflow waiting for its name whose tests pass, once per event. Answers { id, workflows, contact_id, repeat }.
 * A repeat key answers the first call's answer.
 */
create or replace function public.api_event_add(p_ws uuid, p_name text, p_email text, p_props jsonb, p_fields jsonb, p_add boolean, p_key text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  em text := lower(btrim(coalesce(p_email, '')));
  nm text := btrim(coalesce(p_name, ''));
  cid uuid;
  eid uuid := gen_random_uuid();
  w record;
  n int := 0;
  k int;
  ans jsonb;
  props jsonb := coalesce(p_props, '{}'::jsonb);
  flds jsonb := coalesce(p_fields, '{}'::jsonb);
begin
  if nm !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$' then raise exception 'bad_event_name'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(em) > 254 then raise exception 'bad_email'; end if;
  if jsonb_typeof(props) <> 'object' or length(props::text) > 10000 then raise exception 'bad_properties'; end if;
  if jsonb_typeof(flds) <> 'object' or length(flds::text) > 10000 then raise exception 'bad_fields'; end if;
  if p_key is not null and btrim(p_key) <> '' then
    perform pg_advisory_xact_lock(hashtextextended('api_event:' || p_ws::text || ':' || p_key, 0));
    select answer into ans from api_event_keys where workspace_id = p_ws and key = left(p_key, 200) and at > now() - interval '24 hours';
    if ans is not null then return ans || jsonb_build_object('repeat', true); end if;
  end if;
  select id into cid from contacts where workspace_id = p_ws and email_clean = em and deleted_at is null;
  if cid is null then
    if not coalesce(p_add, false) then raise exception 'person_not_found'; end if;
    insert into contacts (workspace_id, email, email_clean, first_name, last_name, source, fields)
    values (p_ws, em, em, left(flds->>'first_name', 100), left(flds->>'last_name', 100), 'api', flds - 'first_name' - 'last_name')
    on conflict (workspace_id, email_clean) where deleted_at is null do nothing
    returning id into cid;
    if cid is null then select id into cid from contacts where workspace_id = p_ws and email_clean = em and deleted_at is null; end if;
  elsif flds <> '{}'::jsonb then
    update contacts set
      first_name = coalesce(left(flds->>'first_name', 100), first_name),
      last_name = coalesce(left(flds->>'last_name', 100), last_name),
      fields = coalesce(fields, '{}'::jsonb) || (flds - 'first_name' - 'last_name'),
      updated_at = now()
    where id = cid;
  end if;
  if to_regclass('partitions.contact_events_' || to_char(now(), 'YYYY_MM')) is null then perform contact_events_roll(); end if;
  insert into contact_events (id, workspace_id, contact_id, kind, data, source)
  values (eid, p_ws, cid, 'api.event', jsonb_build_object('name', nm, 'properties', props), 'api');
  for w in
    select f.id, f.live_version, v.body->'trigger' as t
    from workflows f join workflow_versions v on v.workflow_id = f.id and v.version = f.live_version
    where f.workspace_id = p_ws and f.status = 'live' and f.trigger_kind = 'event' and v.body->'trigger'->>'name' = nm
  loop
    if event_where_match(props, w.t->'where') and workflow_may_start(w.id, cid) then
      insert into workflow_runs (workspace_id, workflow_id, version, contact_id, key)
      values (p_ws, w.id, w.live_version, cid, 'ev:' || eid)
      on conflict (workflow_id, key) do nothing;
      get diagnostics k = row_count;
      n := n + k;
    end if;
  end loop;
  ans := jsonb_build_object('id', eid, 'event', nm, 'contact_id', cid, 'workflows', n, 'repeat', false);
  if p_key is not null and btrim(p_key) <> '' then
    insert into api_event_keys (workspace_id, key, answer) values (p_ws, left(p_key, 200), ans)
    on conflict (workspace_id, key) do update set answer = excluded.answer, at = now();
  end if;
  return ans;
end;
$$;

-- The event names the API saw in the last 30 days, with the properties of the last call of each (the editor's list).
create or replace function public.api_event_names(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'count', x.n, 'last_at', x.last_at, 'properties', x.props) order by x.last_at desc), '[]')
    from (
      select e.data->>'name' as name, count(*) as n, max(e.at) as last_at,
             (array_agg(e.data->'properties' order by e.at desc))[1] as props
      from contact_events e
      where e.workspace_id = p_ws and e.kind = 'api.event' and e.at > now() - interval '30 days'
      group by e.data->>'name'
      order by max(e.at) desc
      limit 200
    ) x
  );
end;
$$;

-- The event a run started on, for its emails' {{event.x}}: the properties, or null for a run another trigger started.
create or replace function public.workflow_run_event(p_run uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select e.data->'properties'
  from workflow_runs r join contact_events e on e.contact_id = r.contact_id and e.kind = 'api.event'
    and e.at between r.started_at - interval '1 day' and r.started_at + interval '1 minute'
  where r.id = p_run and r.key like 'ev:%' and e.id::text = substr(r.key, 4)
  limit 1;
$$;

-- Old event keys go daily.
create or replace function public.api_event_keys_prune() returns void
language sql security definer set search_path = public as $$
  delete from api_event_keys where at < now() - interval '24 hours';
$$;

-- The sample event (T5) -----------------------------------------------------------------------------------------------

alter table public.emails add column if not exists sample_data jsonb
  check (sample_data is null or (jsonb_typeof(sample_data) = 'object' and length(sample_data::text) <= 10000));

create or replace function public.transactional_sample_save(p_ws uuid, p_id uuid, p_sample jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_sample is not null and (jsonb_typeof(p_sample) <> 'object' or length(p_sample::text) > 10000) then raise exception 'The sample must be a JSON object'; end if;
  update emails set sample_data = p_sample, updated_at = now(), updated_by = auth.uid() where id = p_id and workspace_id = p_ws and kind = 'transactional';
  if not found then raise exception 'Email not found'; end if;
end;
$$;

-- Approvals for sending from Claude (T12) -----------------------------------------------------------------------------

/*
 * A send an MCP client asked for, waiting for a person: its tool and values, the preview they saw, and a link that
 * works once, for 15 minutes. Only the link token's hash is kept.
 */
create table if not exists public.mcp_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  key_id uuid references public.api_keys (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  tool text not null check (tool in ('send_email', 'send_test_email')),
  args jsonb not null check (length(args::text) <= 20000),
  preview jsonb not null default '{}' check (length(preview::text) <= 200000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  used_at timestamptz,
  used_by uuid,
  result jsonb
);
create index if not exists mcp_approvals_ws on public.mcp_approvals (workspace_id, created_at desc);
alter table public.mcp_approvals enable row level security;
revoke all on public.mcp_approvals from anon, authenticated;

create or replace function public.mcp_approval_add(p_ws uuid, p_key uuid, p_hash text, p_tool text, p_args jsonb, p_preview jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  rid uuid;
begin
  if (select count(*) from mcp_approvals where workspace_id = p_ws and created_at > now() - interval '1 hour') >= 200 then raise exception 'too_many'; end if;
  insert into mcp_approvals (workspace_id, key_id, token_hash, tool, args, preview) values (p_ws, p_key, p_hash, p_tool, p_args, coalesce(p_preview, '{}'))
  returning id into rid;
  return rid;
end;
$$;

-- What the approve page shows: for a member of its workspace only.
create or replace function public.mcp_approval_read(p_hash text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', a.id, 'workspace_id', a.workspace_id, 'tool', a.tool, 'args', a.args, 'preview', a.preview,
                            'expires_at', a.expires_at, 'used_at', a.used_at, 'expired', a.expires_at < now(), 'result', a.result,
                            'key_name', k.name)
  from mcp_approvals a left join api_keys k on k.id = a.key_id
  where a.token_hash = p_hash and (auth.uid() is null or is_member(a.workspace_id));
$$;

-- Take an approval to send it: once, before it runs out. Null when it's used, gone or out of time.
create or replace function public.mcp_approval_take(p_hash text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a mcp_approvals%rowtype;
begin
  update mcp_approvals set used_at = now(), used_by = p_user
  where token_hash = p_hash and used_at is null and expires_at > now()
    and exists (select 1 from workspace_members m where m.workspace_id = mcp_approvals.workspace_id and m.user_id = p_user)
  returning * into a;
  if a.id is null then return null; end if;
  return jsonb_build_object('id', a.id, 'workspace_id', a.workspace_id, 'tool', a.tool, 'args', a.args, 'key_id', a.key_id);
end;
$$;

create or replace function public.mcp_approval_result(p_id uuid, p_result jsonb) returns void
language sql security definer set search_path = public as $$
  update mcp_approvals set result = p_result where id = p_id;
$$;

-- Grants --------------------------------------------------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array[
    'webhook_endpoints_on()', 'webhook_emit(uuid, text, text, jsonb, boolean)', 'webhook_wanted(uuid, text)',
    'webhook_message_data(email_messages, emails)', 'email_messages_webhooks()', 'webhook_person_data(contacts)', 'contacts_webhooks()',
    'suppressions_webhooks()', 'subscriptions_webhooks()', 'paid_subscriptions_webhooks()',
    'webhook_done(uuid, text, int, text, text, int)', 'webhook_done(uuid, text, int, text)', 'webhook_off_info(uuid)',
    'webhook_resend(uuid, uuid)', 'webhooks_list(uuid)', 'webhook_deliveries_list(uuid, uuid, int)',
    'webhook_events_page(uuid, uuid, text, timestamptz, int)', 'webhook_tx_only(uuid, uuid, boolean)', 'webhook_prune()',
    'api_requests_roll()', 'api_request_log(text, text, text, int, int, text, text, text)', 'api_requests_prune()',
    'api_event_add(uuid, text, text, jsonb, jsonb, boolean, text)', 'workflow_run_event(uuid)', 'api_event_keys_prune()',
    'mcp_approval_add(uuid, uuid, text, text, jsonb, jsonb)', 'mcp_approval_take(text, uuid)', 'mcp_approval_result(uuid, jsonb)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  -- Read by people in the app (each checks membership) and by the server.
  foreach f in array array[
    'api_requests_page(uuid, text, uuid, timestamptz, int)', 'api_event_names(uuid)', 'transactional_sample_save(uuid, uuid, jsonb)',
    'mcp_approval_read(text)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  execute 'grant execute on function public.event_cond_match(jsonb, jsonb) to authenticated, service_role';
  execute 'grant execute on function public.event_where_match(jsonb, jsonb) to authenticated, service_role';
end;
$$;

-- Daily: the request log keeps 30 days and the next month's part; event keys keep a day.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('claritia-api-requests-prune', '23 4 * * *', 'select public.api_requests_prune()');
    perform cron.schedule('claritia-api-event-keys-prune', '29 4 * * *', 'select public.api_event_keys_prune()');
  end if;
end;
$$;

notify pgrst, 'reload schema';
