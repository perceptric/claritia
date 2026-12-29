-- Forms and billing fixes from the December 2026 audit. Safe to run twice, and while the old code still runs.

-- A workspace's billing row is written from what Stripe says, and two writers can read Stripe at once. Each write names
-- the rev it read the row at and moves it on, so one that read Stripe before another wrote reads again
-- (syncSubscription and startCheckout in src/lib/billing.ts).
alter table workspace_billing add column if not exists rev integer not null default 0;

-- A form's payment page couldn't be opened (the account isn't connected, or the provider didn't answer): the answer
-- says so, with what was owed, and the owners are alerted, once a day a form. A payment that's open or paid stays.
create or replace function public.submission_pay_failed(p_sid uuid, p_due jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  update submissions set payment = coalesce(payment, '{}') || coalesce(p_due, '{}') || '{"status": "failed"}'
  where id = p_sid and coalesce(payment->>'status', '') not in ('open', 'paid');
  if not found then return; end if;
  insert into user_alerts (workspace_id, user_id, kind, title, href)
  select s.workspace_id, m.user_id, 'sync', left('Payments on ' || f.name || ' can''t be opened', 300), '/forms/' || f.id
  from submissions s
  join forms f on f.id = s.form_id
  join workspace_members m on m.workspace_id = s.workspace_id and m.role = 'owner'
  where s.id = p_sid
    and not exists (select 1 from user_alerts a where a.user_id = m.user_id and a.kind = 'sync' and a.href = '/forms/' || f.id and a.created_at > now() - interval '20 hours');
end;
$$;
revoke all on function public.submission_pay_failed(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.submission_pay_failed(uuid, jsonb) to service_role;

-- How many real submissions a form has (spam and tests aside), for Settings › Access › limit on the public form.
-- form_fill_count asks for a signed-in member, so the form's own page could never use it.
create or replace function public.form_fills_taken(p_form uuid)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from submissions where form_id = p_form and not spam and not test;
$$;
revoke all on function public.form_fills_taken(uuid) from public, anon, authenticated;
grant execute on function public.form_fills_taken(uuid) to service_role;

-- A send, in one step. Changed from 234:
--   a repeat (same key) answers with what was saved, before any limit is looked at;
--   the form's response limit is counted here, one send at a time on a form that has one;
--   the limits are the live version's, whatever version the visitor started on;
--   the files it names are linked here, so a saved answer never loses them.
create or replace function public.form_submit_all(p_form uuid, p_version integer, p_idem text, p_values jsonb, p_hidden jsonb, p_contact jsonb, p_consent jsonb, p_country text, p_spam text, p_test boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  b jsonb;
  live jsonb;
  ws uuid;
  per numeric;
  most numeric;
  spam text := p_spam;
  contact jsonb := p_contact;
  r jsonb;
  s submissions%rowtype;
  sid text;
begin
  select v.body, l.body, f.workspace_id into b, live, ws
  from forms f
  join form_versions v on v.form_id = f.id and v.version = p_version
  left join form_versions l on l.form_id = f.id and l.version = f.version
  where f.id = p_form;
  most := case when not coalesce(p_test, false) and jsonb_typeof(live->'access'->'limit') = 'number' then (live->'access'->>'limit')::numeric end;
  -- The last place goes to one person: sends to a form with a limit take turns.
  if most > 0 then perform pg_advisory_xact_lock(hashtextextended('form_limit:' || p_form, 0)); end if;
  select * into s from submissions where workspace_id = ws and idem_key = p_idem;
  if s.id is not null then
    return jsonb_build_object('id', s.id, 'contact_id', s.contact_id, 'repeat', true, 'spam', s.spam_reason, 'notified', true);
  end if;
  if most > 0 and form_fills_taken(p_form) >= most then raise exception 'This form isn''t taking answers: full'; end if;
  -- Past the hourly limit (submissions in the last hour, spam and tests aside): kept in Spam, never a contact.
  per := case when jsonb_typeof(live->'spam'->'perHour') = 'number' then (live->'spam'->>'perHour')::numeric end;
  if spam is null and not coalesce(p_test, false) and per > 0 and form_hour_count(p_form) >= per then
    spam := 'rate';
    contact := null;
  end if;
  -- form_submit refuses a form that isn't live and a version it doesn't have.
  r := form_submit(p_form, p_version, p_idem, p_values, p_hidden, contact, p_consent, p_country, spam, p_test);
  sid := r->>'id';
  if coalesce((r->>'repeat')::boolean, false) then
    -- The same send twice at once: this one waited for the other to save.
    select x.spam_reason into spam from submissions x where x.id = sid::uuid;
  elsif spam is null then
    -- Only this form's files, and never one that's another answer's.
    update form_uploads u set submission_id = sid::uuid
    from (select substr(value, 4, 36)::uuid as id from jsonb_each_text(coalesce(p_values, '{}')) where value ~ '^up_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(:|$)') x
    where u.id = x.id and u.form_id = p_form and u.submission_id is null;
    -- One job for what the form sends (it waits for routing): it starts the form's own workflow (234) and posts in Slack.
    -- The key is the submission's, so a repeat never queues twice.
    if not coalesce(p_test, false)
      and ((b->'notify'->'on' = 'true'::jsonb and b->'notify'->'slack' = 'true'::jsonb) or exists (select 1 from workflows w where w.form_id = p_form and w.status = 'live')) then
      perform enqueue_job(ws, 'form_notify', 'form_notify:' || sid, jsonb_build_object('submission', sid));
    end if;
  end if;
  return r || jsonb_build_object('spam', spam, 'notified', true);
end;
$$;

-- A file whose row went with its answer or its form is still in storage: its path waits here until the next clean-up
-- takes it out (form_uploads_stale, called by the upload route).
create table if not exists public.form_files_gone (path text primary key);
alter table public.form_files_gone enable row level security;
revoke all on public.form_files_gone from public, anon, authenticated;
create or replace function public.form_file_gone()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into form_files_gone (path) values (old.path) on conflict do nothing;
  return null;
end;
$$;
revoke all on function public.form_file_gone() from public, anon, authenticated;
drop trigger if exists form_file_gone on public.form_uploads;
create trigger form_file_gone after delete on public.form_uploads for each row execute function public.form_file_gone();

-- The paths to take out of storage: uploads no answer used within a day, and files of deleted answers and forms. A file
-- on a form someone saved to finish later stays as long as their link works. The server was never allowed to call this,
-- so nothing was ever cleared. A file a saved answer names (one held in Spam, or whose link was lost) is linked to it
-- here, never deleted. 200 uploads and 1,000 paths at a time.
create or replace function public.form_uploads_stale()
returns text[] language plpgsql security definer set search_path = public as $$
declare
  paths text[];
  u record;
  sid uuid;
begin
  for u in
    select x.id, x.form_id, x.created_at from form_uploads x
    where x.submission_id is null and x.created_at < now() - interval '1 day'
      and not exists (select 1 from form_drafts d where d.form_id = x.form_id and d.expires_at > now() and strpos(d.answers::text, x.id::text) > 0)
    order by x.created_at limit 200 for update skip locked
  loop
    select s.id into sid from submissions s where s.form_id = u.form_id and s.created_at >= u.created_at and strpos(s."values"::text, u.id::text) > 0 order by s.created_at limit 1;
    if sid is null then delete from form_uploads where id = u.id; else update form_uploads set submission_id = sid where id = u.id; end if;
  end loop;
  with gone as (delete from form_files_gone where path in (select path from form_files_gone limit 1000) returning path)
  select coalesce(array_agg(path), '{}') into paths from gone;
  return paths;
end;
$$;
-- Off for now: the server still can't call it, so no file is deleted. To turn it on, once the first run's files are
-- looked at: grant execute on function public.form_uploads_stale() to service_role;
revoke all on function public.form_uploads_stale() from public, anon, authenticated, service_role;

-- 20 keys a workspace, also when several are made at once: whoever makes one counts again after the one before is saved.
create or replace function public.api_keys_cap()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('api_keys:' || new.workspace_id, 0));
  if (select count(*) from api_keys where workspace_id = new.workspace_id and revoked_at is null) >= 20 then
    raise exception 'A workspace can have 20 keys. Revoke one first.';
  end if;
  return new;
end;
$$;
revoke all on function public.api_keys_cap() from public, anon, authenticated;
drop trigger if exists api_keys_cap on public.api_keys;
create trigger api_keys_cap before insert on public.api_keys for each row when (new.revoked_at is null) execute function public.api_keys_cap();

notify pgrst, 'reload schema';
