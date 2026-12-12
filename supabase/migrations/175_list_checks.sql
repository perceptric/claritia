-- List checks (docs/optimize-plan.md O2): every address gets a check (valid, risky or invalid) from free checks: syntax,
-- throwaway domains, shared inboxes, known misspellings and DNS (MX, null MX, A). Check list in Audiences checks a list
-- in the background (job list_check, claritia-intel); Leave out invalid suppresses them as 'cleaned'. Marketing sends
-- skip addresses checked invalid.

-- Domain answers, shared by every workspace (a domain's mail servers aren't personal data), kept 7 days. "Unknown"
-- (a timeout, a failing server) is never stored, so the next check asks again.
create table if not exists public.email_domain_checks (
  domain text primary key check (length(domain) between 1 and 253),
  status text not null check (status in ('ok', 'no_mail', 'null_mx', 'no_domain')),
  checked_at timestamptz not null default now()
);
alter table public.email_domain_checks enable row level security;
revoke all on public.email_domain_checks from anon, authenticated;

alter table public.contacts
  add column if not exists email_check text check (email_check in ('valid', 'risky', 'invalid')),
  add column if not exists email_check_reason text check (email_check_reason in ('ok', 'shared_inbox', 'syntax', 'disposable', 'typo', 'no_mail', 'null_mx', 'no_domain')),
  add column if not exists email_checked_at timestamptz;

-- Imports count what they fixed (gmial.com) and what they left out for a domain that takes no mail.
alter table public.contact_import_log
  add column if not exists fixed int not null default 0,
  add column if not exists dead int not null default 0;

-- One run of Check list. At most one waits or runs per list: starting again while it runs answers the one running.
create table if not exists public.list_checks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  list_id uuid not null references public.lists (id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'done')),
  total int not null default 0,
  valid int not null default 0,
  risky int not null default 0,
  invalid int not null default 0,
  unknown int not null default 0,
  cleaned int,
  created_by uuid,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  cleaned_at timestamptz
);
create unique index if not exists list_checks_one_open on public.list_checks (list_id) where status in ('queued', 'running');
create index if not exists list_checks_list on public.list_checks (list_id, created_at desc);
alter table public.list_checks enable row level security;
drop policy if exists "members read" on public.list_checks;
create policy "members read" on public.list_checks for select using (is_member(workspace_id));
revoke all on public.list_checks from anon;
revoke insert, update, delete on public.list_checks from authenticated;

-- Check list: any member. Returns the run, new or the one already going.
create or replace function public.list_check_start(p_ws uuid, p_list uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  id_out uuid;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if not exists (select 1 from lists where id = p_list and workspace_id = p_ws) then raise exception 'List not found'; end if;
  -- Two clicks at once: the advisory lock makes the second see the first's row.
  perform pg_advisory_xact_lock(hashtextextended('list_check:' || p_list::text, 0));
  select id into id_out from list_checks where list_id = p_list and status in ('queued', 'running');
  if id_out is not null then return id_out; end if;
  insert into list_checks (workspace_id, list_id, created_by, total)
  values (p_ws, p_list, auth.uid(), (select count(*) from list_members m join contacts c on c.id = m.contact_id
                                      where m.list_id = p_list and c.deleted_at is null and c.email_clean is not null))
  returning id into id_out;
  perform enqueue_job(p_ws, 'list_check', id_out::text, jsonb_build_object('check', id_out, 'lane', 'bulk'), 0, 5);
  return id_out;
end;
$$;

-- The worker's page of people to check (server): the list's people after p_after, by id. Marks the run running.
create or replace function public.list_check_people(p_check uuid, p_after uuid, p_limit int default 500)
returns table (id uuid, email_clean text, email_class text)
language plpgsql security definer set search_path = public as $$
declare
  k list_checks;
begin
  select * into k from list_checks where list_checks.id = p_check;
  if k.id is null or k.status = 'done' then return; end if;
  if k.status = 'queued' then update list_checks set status = 'running' where list_checks.id = p_check; end if;
  return query
    select c.id, c.email_clean, c.email_class from list_members m join contacts c on c.id = m.contact_id
    where m.list_id = k.list_id and c.deleted_at is null and c.email_clean is not null
      and (p_after is null or c.id > p_after)
    order by c.id
    limit least(greatest(coalesce(p_limit, 500), 1), 1000);
end;
$$;

-- Domain answers checked in the last 7 days (server).
create or replace function public.email_domains_known(p_domains text[]) returns table (domain text, status text)
language sql stable security definer set search_path = public as $$
  select d.domain, d.status from email_domain_checks d
  where d.domain = any(coalesce(p_domains, '{}')) and d.checked_at > now() - interval '7 days';
$$;

-- New domain answers (server): [{domain, status}]; "unknown" and anything else unexpected is left out.
create or replace function public.email_domains_save(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then raise exception 'Send up to 5,000 at a time'; end if;
  insert into email_domain_checks (domain, status, checked_at)
  select distinct on (lower(r.domain)) lower(r.domain), r.status, now() from jsonb_to_recordset(p_rows) as r(domain text, status text)
  where coalesce(r.domain, '') <> '' and length(r.domain) <= 253 and r.status in ('ok', 'no_mail', 'null_mx', 'no_domain')
  on conflict (domain) do update set status = excluded.status, checked_at = excluded.checked_at;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Each person's check (server): [{id, check, reason}], only for people of this workspace.
create or replace function public.email_check_save(p_ws uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then raise exception 'Send up to 5,000 at a time'; end if;
  update contacts c set email_check = r."check", email_check_reason = r.reason, email_checked_at = now()
  from jsonb_to_recordset(p_rows) as r(id uuid, "check" text, reason text)
  where c.id = r.id and c.workspace_id = p_ws and r."check" in ('valid', 'risky', 'invalid')
    and r.reason in ('ok', 'shared_inbox', 'syntax', 'disposable', 'typo', 'no_mail', 'null_mx', 'no_domain');
  get diagnostics n = row_count;
  return n;
end;
$$;

-- The end of a run (server): the counts are read from the people as they are now, so a page checked twice counts once.
-- People this run couldn't check (DNS gave no answer) are "unknown".
create or replace function public.list_check_finish(p_check uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  k list_checks;
begin
  select * into k from list_checks where id = p_check for update;
  if k.id is null then return null; end if;
  if k.status = 'done' then return to_jsonb(k); end if;
  update list_checks x set status = 'done', finished_at = now(),
    total = q.total, valid = q.valid, risky = q.risky, invalid = q.invalid, unknown = q.total - q.valid - q.risky - q.invalid
  from (
    select count(*)::int total,
      count(*) filter (where c.email_checked_at >= k.created_at and c.email_check = 'valid')::int valid,
      count(*) filter (where c.email_checked_at >= k.created_at and c.email_check = 'risky')::int risky,
      count(*) filter (where c.email_checked_at >= k.created_at and c.email_check = 'invalid')::int invalid
    from list_members m join contacts c on c.id = m.contact_id
    where m.list_id = k.list_id and c.deleted_at is null and c.email_clean is not null) q
  where x.id = p_check
  returning x.* into k;
  return to_jsonb(k);
end;
$$;

-- Leave out invalid: the run's invalid people are suppressed as 'cleaned' (owner). Twice is once.
create or replace function public.list_check_clean(p_ws uuid, p_check uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  k list_checks;
  n int;
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can leave people out'; end if;
  select * into k from list_checks where id = p_check and workspace_id = p_ws for update;
  if k.id is null then raise exception 'Check not found'; end if;
  if k.status <> 'done' then raise exception 'The check is still running'; end if;
  if k.cleaned_at is not null then return k.cleaned; end if;
  select suppress(p_ws, 'list_check', coalesce(jsonb_agg(jsonb_build_object('email_clean', c.email_clean, 'reason', 'cleaned')), '[]'))
  into n
  from list_members m join contacts c on c.id = m.contact_id
  where m.list_id = k.list_id and c.deleted_at is null and c.email_clean is not null and c.email_check = 'invalid'
    and not exists (select 1 from suppressions s where s.workspace_id = p_ws and s.email_clean = c.email_clean);
  update list_checks set cleaned = coalesce(n, 0), cleaned_at = now() where id = p_check;
  insert into audit_log (workspace_id, actor, action, target, data) values (p_ws, auth.uid(), 'list.cleaned', k.list_id::text, jsonb_build_object('check', p_check, 'cleaned', coalesce(n, 0)));
  return coalesce(n, 0);
end;
$$;

-- Sends skip invalid addresses (email_guard from 039, with one rule added for marketing).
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

  -- Every kind, tests included: suppressions and erasures.
  if exists (select 1 from suppressions where workspace_id = m.workspace_id and email_clean = lower(m.to_email)) then
    return jsonb_build_object('reason', 'suppressed');
  end if;
  if exists (select 1 from erasures where workspace_id = m.workspace_id and value_hash = sha256(convert_to(lower(m.to_email), 'UTF8'))) then
    return jsonb_build_object('reason', 'erased');
  end if;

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
  -- A list check found the address can't take mail (175): marketing stops; a meeting or workflow email to someone
  -- who just gave the address still goes, in case the domain was fixed since.
  if c.email_check = 'invalid' then return jsonb_build_object('reason', 'invalid_address'); end if;
  if coalesce(trim(s.address), '') = '' then return jsonb_build_object('reason', 'no_address'); end if;

  -- Lawful basis (9.1): opt-in or soft opt-in anywhere; legitimate interest or no record only in the US.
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

-- The send panel's count leaves them out the same way (campaign_block_reason from 151, one rule added).
create or replace function public.campaign_block_reason(c contacts, p_topic uuid) returns text
language plpgsql stable set search_path = public as $$
declare
  k consents;
  sub text;
  on_default boolean;
begin
  if exists (select 1 from suppressions where workspace_id = c.workspace_id and email_clean = c.email_clean) then return 'suppressed'; end if;
  if c.email_check = 'invalid' then return 'invalid_address'; end if;
  select * into k from consents where contact_id = c.id and channel = 'email' order by at desc, id desc limit 1;
  if k.id is not null and k.status = 'withdrawn' then return 'withdrawn'; end if;
  if k.id is not null and k.basis = 'none' then return 'no_basis'; end if;
  if (k.id is null or k.basis = 'legitimate_interest') and coalesce(c.country, '') <> 'US' then return 'no_basis'; end if;
  if p_topic is not null then
    select status into sub from subscriptions where contact_id = c.id and topic_id = p_topic;
    select default_on into on_default from topics where id = p_topic;
    if sub = 'unsubscribed' or (sub is null and not coalesce(on_default, false)) then return 'not_subscribed'; end if;
  end if;
  return null;
end;
$$;

-- The send panel's counts (email_audience_counts from 159; email_audience_preview reads it), invalid addresses counted.
create or replace function public.email_audience_counts(p_ws uuid, p_lists uuid[], p_everyone boolean, p_topic uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with a as (select x.id, campaign_block_reason(x, p_topic) r from campaign_audience(p_ws, p_lists, p_everyone) x),
  s as (select how, count(*) n from audience_send_hours(p_ws, array(select id from a where r is null)) group by how)
  select jsonb_build_object(
    'total', (select count(*) from a),
    'ready', (select count(*) from a where r is null),
    'suppressed', (select count(*) from a where r = 'suppressed'),
    'no_consent', (select count(*) from a where r in ('withdrawn', 'no_basis')),
    'not_subscribed', (select count(*) from a where r = 'not_subscribed'),
    'invalid', (select count(*) from a where r = 'invalid_address'),
    'room', send_month_room(p_ws),
    'smart', coalesce((select jsonb_object_agg(how, n) from s), '{}'),
    'warm', (
      select jsonb_build_object('domain', d.domain, 'since', coalesce(d.verified_at, d.created_at),
        'left_today', greatest(domain_warm_cap(coalesce(d.verified_at, d.created_at)) - domain_sent_day(p_ws, d.domain), 0))
      from send_settings st, verified_domain_for(p_ws, st.from_email) d
      where st.workspace_id = p_ws and d.id is not null and domain_warm_cap(coalesce(d.verified_at, d.created_at)) is not null));
$$;

-- Audiences shows each person's check (audience_people from 162, two columns added and sorting by them).
drop function if exists public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean);
create or replace function public.audience_people(
  p_ws uuid, p_q text default null, p_before timestamptz default null, p_limit int default 50, p_list uuid default null,
  p_sort text default 'added', p_desc boolean default true
)
returns table (
  id uuid, email text, first_name text, last_name text, phone text, title text, country text, lists text[],
  source text, created_at timestamptz, status text, last_sent timestamptz, email_check text, email_check_reason text
)
language sql stable set search_path = public as $$
  with people as (
    select c.id, c.email, c.first_name, c.last_name, c.phone, c.title, c.country,
      coalesce((select array_agg(l.name order by l.name) from list_members lm join lists l on l.id = lm.list_id where lm.contact_id = c.id), '{}') lists,
      c.source, c.created_at,
      coalesce(
        (select case s.reason when 'manual' then 'unsubscribed' when 'cleaned' then 'bounced' else s.reason end from suppressions s where s.workspace_id = c.workspace_id and s.email_clean = c.email_clean),
        (select case k.status when 'granted' then 'subscribed' when 'withdrawn' then 'unsubscribed' else 'no consent' end
           from consents k where k.contact_id = c.id and k.channel = 'email' order by k.at desc limit 1),
        'no consent') status,
      (select max(m.sent_at) from email_messages m where m.contact_id = c.id) last_sent,
      c.email_check, c.email_check_reason
    from contacts c
    where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null
      and (p_list is null or exists (select 1 from list_members lm where lm.list_id = p_list and lm.contact_id = c.id))
      and (p_before is null or c.created_at < p_before)
      and (coalesce(btrim(p_q), '') = ''
        or c.email_clean ilike '%' || lower(btrim(p_q)) || '%'
        or (coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')) ilike '%' || btrim(p_q) || '%'
        or (length(regexp_replace(p_q, '[^0-9]', '', 'g')) >= 3 and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') like '%' || regexp_replace(p_q, '[^0-9]', '', 'g') || '%'))
  )
  select * from people
  order by
    -- Text columns sort by their words, empty ones last either way.
    case when not p_desc then case p_sort when 'first' then lower(first_name) when 'last' then lower(last_name) when 'email' then lower(email) when 'phone' then phone
      when 'title' then lower(title) when 'country' then country when 'status' then status when 'from' then source when 'check' then email_check end end asc nulls last,
    case when p_desc then case p_sort when 'first' then lower(first_name) when 'last' then lower(last_name) when 'email' then lower(email) when 'phone' then phone
      when 'title' then lower(title) when 'country' then country when 'status' then status when 'from' then source when 'check' then email_check end end desc nulls last,
    case when p_sort = 'last_email' and not p_desc then last_sent end asc nulls last,
    case when p_sort = 'last_email' and p_desc then last_sent end desc nulls last,
    case when not p_desc and p_sort = 'added' then created_at end asc,
    created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

revoke execute on function public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean) from public, anon;
grant execute on function public.audience_people(uuid, text, timestamptz, int, uuid, text, boolean) to authenticated, service_role;

revoke execute on function public.list_check_start(uuid, uuid) from public, anon;
grant execute on function public.list_check_start(uuid, uuid) to authenticated, service_role;
revoke execute on function public.list_check_clean(uuid, uuid) from public, anon;
grant execute on function public.list_check_clean(uuid, uuid) to authenticated, service_role;
revoke execute on function public.list_check_people(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.list_check_people(uuid, uuid, int) to service_role;
revoke execute on function public.email_domains_known(text[]) from public, anon, authenticated;
grant execute on function public.email_domains_known(text[]) to service_role;
revoke execute on function public.email_domains_save(jsonb) from public, anon, authenticated;
grant execute on function public.email_domains_save(jsonb) to service_role;
revoke execute on function public.email_check_save(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.email_check_save(uuid, jsonb) to service_role;
revoke execute on function public.list_check_finish(uuid) from public, anon, authenticated;
grant execute on function public.list_check_finish(uuid) to service_role;
