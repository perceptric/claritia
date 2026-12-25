-- Finished emails (docs/transactional-build.md): an app that makes its own emails sends the whole thing through
-- POST /api/v1/emails/send, with the sender's name, and hears back by its own tags.
--   from_name       who one send comes from, by name. The address stays the email's own, on a verified domain.
--   html and text   wait in tx_bodies until the email goes, then they're deleted, as attachments are.
--   tags            come back in every email webhook, so the app finds its own record.
-- Apps on the version before keep working: every function keeps its name, its arguments and its answer.

create table if not exists public.tx_bodies (
  message_id uuid primary key references public.email_messages (id) on delete cascade,
  html text not null check (length(html) between 1 and 500000),
  text text not null check (length(text) <= 500000),
  created_at timestamptz not null default now()
);
create index if not exists tx_bodies_at on public.tx_bodies (created_at);
alter table public.tx_bodies enable row level security;
revoke all on public.tx_bodies from anon, authenticated;

/* The email a finished one goes under: an ID or slug the workspace has, else a new one with that slug. */
create or replace function public.transactional_own(p_ws uuid, p_ref text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ref text := lower(btrim(coalesce(p_ref, '')));
  eid uuid;
begin
  select id into eid from emails where workspace_id = p_ws and kind = 'transactional' and status <> 'archived' and slug is not null and (slug = ref or id::text = ref);
  if eid is not null then return eid; end if;
  -- Something shaped like an id that isn't one of ours is a mistake, not a name.
  if ref !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(ref) > 50 or ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'email_id_invalid'; end if;
  -- Two first sends at once make one email.
  perform pg_advisory_xact_lock(hashtextextended('tx_own:' || p_ws::text, 0));
  select id into eid from emails where workspace_id = p_ws and kind = 'transactional' and status <> 'archived' and slug = ref;
  if eid is not null then return eid; end if;
  if (select count(*) from emails where workspace_id = p_ws and kind = 'transactional' and slug is not null and status <> 'archived') >= 200 then raise exception 'Up to 200 transactional emails'; end if;
  insert into emails (workspace_id, name, kind, subject, preheader, html, text, status, marketing, slug)
  values (p_ws, initcap(replace(ref, '-', ' ')), 'transactional', initcap(replace(ref, '-', ' ')), '', '', '', 'draft', false, ref)
  returning id into eid;
  return eid;
end;
$$;
revoke execute on function public.transactional_own(uuid, text) from public, anon, authenticated;
grant execute on function public.transactional_own(uuid, text) to service_role;

/* A final state (232). The change here: a finished email's body goes too. */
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
    delete from tx_bodies where message_id = new.id;
    if coalesce((new.tx_extra->>'hidden')::boolean, false) then
      new.vars := tx_masked(new.vars);
      new.tx_extra := new.tx_extra - 'subject' - 'preheader';
    end if;
  end if;
  return new;
end;
$$;

/* A round of messages to send (232). The change here: a finished email's own body, with no links to track. */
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
          'subject', coalesce(m.tx_extra->>'subject', v.subject, e.subject), 'preheader', case when b.message_id is null then coalesce(m.tx_extra->>'preheader', v.preheader, e.preheader) else m.tx_extra->>'preheader' end,
          'html', coalesce(b.html, v.html, e.html), 'text', coalesce(b.text, v.text, e.text), 'finished', b.message_id is not null,
          'links', case when b.message_id is null then to_jsonb(coalesce(v.links, e.links)) else '[]'::jsonb end, 'variant', m.variant,
          'from_name', coalesce(m.from_name, e.from_name, s.from_name), 'from_email', coalesce(e.from_email, s.from_email),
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

/* One transactional send (232). The changes here: the sender's name and a finished body. */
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
    'headers', o->'headers', 'tags', o->'tags', 'attachments', o->'attachments_meta', 'finished', case when o ? 'body' then true end, 'scheduled_at', case when o ? 'send_at' then o->'send_at' end,
    -- Hide data in Logs: the values are kept only until the email has gone (tx_message_status).
    'hidden', case when e.hide_data then true end));
  if e.hide_data and (blocked or sink) then extra := extra - 'subject' - 'preheader'; end if;

  insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, vars, status, skip_reason, reply_to, from_name, send_after,
    tx, test, tx_extra, sent_at, delivered_at)
  values (p_ws, e.id, cid, em, dd,
    case when e.hide_data and (blocked or sink) then tx_masked(p_data) else coalesce(p_data, '{}') end,
    case when blocked then 'skipped' when sink then 'delivered' else 'queued' end,
    case when blocked then 'suppressed' end, nullif(o->>'reply_to', ''), nullif(left(o->>'from_name', 100), ''), at_t,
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

-- The screens ----------------------------------------------------------------------------------------------------

/* Why an email can't go from its address: null when it can, else no_sender, test or no_domain. */
create or replace function public.tx_sender_state(p_ws uuid, p_from text, p_marketing boolean) returns text
language sql stable security definer set search_path = public as $$
  select case when coalesce(p_from, '') = '' then 'no_sender'
    when lower(p_from) = test_sender() then 'test'
    when (send_domain_for(p_ws, lower(p_from), not p_marketing)).id is null then 'no_domain' end;
$$;

/* What an email webhook says (206). The change here: the send's tags. */
create or replace function public.webhook_message_data(m email_messages, e emails) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', m.id, 'email', e.slug, 'email_id', m.email_id, 'email_name', e.name, 'transactional', e.kind = 'transactional',
    'to', m.to_email, 'contact_id', m.contact_id, 'status', m.status, 'skip_reason', m.skip_reason, 'error', m.error,
    'provider_message_id', m.provider_id, 'bounce', m.bounced, 'created_at', m.created_at, 'sent_at', m.sent_at,
    'delivered_at', m.delivered_at, 'opened_at', m.first_open_at, 'clicked_at', m.first_click_at, 'complained_at', m.complained_at,
    'tags', coalesce(m.tx_extra->'tags', '[]'::jsonb)
  );
$$;

/* The daily tidy (234). The change here: bodies that never went. */
create or replace function public.transactional_daily() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from api_keys where expires_at < now() - interval '30 days';
  update email_messages set vars = '{}', tx_extra = '{}'
  where id in (select id from email_messages where tx and created_at < now() - interval '30 days' and (vars <> '{}'::jsonb or tx_extra <> '{}'::jsonb) limit 50000);
  delete from tx_attachments a using email_messages m where m.id = a.message_id and a.created_at < now() - interval '8 days';
  delete from tx_bodies where created_at < now() - interval '8 days';
  delete from tx_month where month < (date_trunc('month', now()) - interval '13 months')::date;
  delete from tx_day where day < now()::date - 40;
  delete from api_rate where at < now() - interval '1 hour';
  -- Transactional workflows (233): what a failed run was sent goes after a day, and the run itself after 30.
  delete from workflow_run_data d using workflow_runs r where r.id = d.run_id and r.ended_at < now() - interval '1 day';
  delete from workflow_runs where id in (select id from workflow_runs where tx and ended_at < now() - interval '30 days' limit 200000);
  -- A form's own workflow has a run for every answer (234): kept 90 days.
  delete from workflow_runs where id in (select id from workflow_runs where submission_id is not null and ended_at < now() - interval '90 days' limit 200000);
end;
$$;

/* Sends a second and an API key's burst (199), by today's plan names (225): Growth and Scale had the trial's. */
create or replace function public.api_rate_plan(p_plan text, out per_s int, out burst int)
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'growth' then 2 when 'pro' then 10 when 'scale' then 30 else 1 end,
         case plan_norm(p_plan) when 'pro' then 5 when 'scale' then 10 else 3 end;
$$;
