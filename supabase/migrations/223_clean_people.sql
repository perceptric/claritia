-- 223: clean people (docs/salesforce-hygiene-plan.md H4). One person per email was already true (contacts_email,
-- 033). This adds: unsubscribes that only the person can undo, a nightly duplicate finder
-- with Merge, people not engaged in 12 months marked, the Salesforce sheet's health numbers, and a daily check that
-- alerts the owners when the sync goes wrong.

-- Sticky unsubscribes. Only the person can undo one: their preference page (preferences_save), a sign-up they made
-- (newsletter_join, a form's Sign me up in submission_accept), or a team member's Remove in Blocked addresses
-- (suppressions_remove). A sync, an import, the API or a merge can't. The caller is read from the call stack.
create or replace function public.person_said() returns boolean
language plpgsql stable as $$
declare
  stack text;
begin
  if current_setting('claritia.resubscribe', true) = 'on' then
    return true;
  end if;
  get diagnostics stack = pg_context;
  return stack ~ 'function (public\.)?(preferences_save|newsletter_join|submission_accept|suppressions_remove)\(';
end;
$$;

create or replace function public.subscriptions_sticky() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status <> 'subscribed' and new.status = 'subscribed' and not person_said() then
    new.status := old.status;
    new.at := old.at;
  end if;
  return new;
end;
$$;
drop trigger if exists subscriptions_sticky on public.subscriptions;
create trigger subscriptions_sticky before update of status on public.subscriptions
  for each row execute function public.subscriptions_sticky();

create or replace function public.suppressions_sticky() returns trigger
language plpgsql set search_path = public as $$
begin
  -- A workspace going away takes its rows with it.
  if not exists (select 1 from workspaces w where w.id = old.workspace_id) then
    return old;
  end if;
  if not person_said() then
    return null;
  end if;
  return old;
end;
$$;
drop trigger if exists suppressions_sticky on public.suppressions;
create trigger suppressions_sticky before delete on public.suppressions
  for each row execute function public.suppressions_sticky();

-- A stricter reason never turns back: a complaint or a bounce stays one when an unsubscribe comes in later.
create or replace function public.suppressions_keep_reason() returns trigger
language plpgsql set search_path = public as $$
begin
  if not person_said() and old.reason in ('complained', 'bounced', 'cleaned') and new.reason in ('unsubscribed', 'manual') then
    new.reason := old.reason;
  end if;
  return new;
end;
$$;
drop trigger if exists suppressions_keep_reason on public.suppressions;
create trigger suppressions_keep_reason before update of reason on public.suppressions
  for each row execute function public.suppressions_keep_reason();

-- Merge -------------------------------------------------------------------------------------------------------------

-- Every column that holds a person: foreign keys to contacts, and the few kept without one.
create or replace function public.contact_columns() returns table (tbl regclass, col text)
language sql stable set search_path = public as $$
  select c.conrelid::regclass, a.attname::text
  from pg_constraint c
  join pg_class r on r.oid = c.conrelid
  join pg_namespace n on n.oid = r.relnamespace
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and c.confrelid = 'public.contacts'::regclass and n.nspname = 'public' and not r.relispartition
    and r.relname not in ('subscriptions', 'contacts', 'contact_dupes')
  union
  select t::regclass, 'contact_id' from unnest(array['activity_out', 'routing_assignments', 'routing_reviews', 'reader_star_rows']) t
  where to_regclass('public.' || t) is not null;
$$;

-- Two people become one (server). The kept person fills its blanks from the other; everything that pointed at the
-- other moves over (a row the kept person already has is dropped); the stricter subscription wins on each topic;
-- links to tools move unless the kept person is linked in that tool already; the other is marked merged.
create or replace function public.contacts_merge_server(p_keep uuid, p_drop uuid, p_why text default 'manual') returns void
language plpgsql security definer set search_path = public as $$
declare
  k contacts%rowtype;
  d contacts%rowtype;
  c record;
  r record;
begin
  select * into k from contacts where id = p_keep and deleted_at is null for update;
  select * into d from contacts where id = p_drop and deleted_at is null for update;
  if k.id is null or d.id is null or k.workspace_id <> d.workspace_id or k.id = d.id then
    raise exception 'Contact not found';
  end if;
  update contacts set
    first_name = coalesce(first_name, d.first_name), last_name = coalesce(last_name, d.last_name), title = coalesce(title, d.title),
    phone = coalesce(phone, d.phone), country = coalesce(country, d.country), region = coalesce(region, d.region),
    timezone = coalesce(timezone, d.timezone), lifecycle = coalesce(lifecycle, d.lifecycle), lead_status = coalesce(lead_status, d.lead_status),
    company_id = coalesce(company_id, d.company_id), owner_user_id = coalesce(owner_user_id, d.owner_user_id),
    owner_crm_id = coalesce(owner_crm_id, d.owner_crm_id), linkedin_url = coalesce(linkedin_url, d.linkedin_url),
    first_touch = coalesce(first_touch, d.first_touch),
    fields = d.fields || fields, field_sources = d.field_sources || field_sources, source_ids = d.source_ids || source_ids,
    updated_at = now()
  where id = k.id;

  -- Subscriptions: on a topic both have, the stricter state wins; the rest move.
  update subscriptions ks set status = ds.status, at = ds.at
  from subscriptions ds
  where ks.contact_id = k.id and ds.contact_id = d.id and ds.topic_id = ks.topic_id and ks.status = 'subscribed' and ds.status <> 'subscribed';
  delete from subscriptions ds where ds.contact_id = d.id and exists (select 1 from subscriptions ks where ks.contact_id = k.id and ks.topic_id = ds.topic_id);
  update subscriptions set contact_id = k.id where contact_id = d.id;

  -- Links to tools: one per tool per person.
  update source_links l set deleted_at = now(), updated_at = now()
  where l.local_id = d.id and l.object = 'contact' and l.deleted_at is null
    and exists (select 1 from source_links o where o.source_id = l.source_id and o.object = 'contact' and o.local_id = k.id and o.deleted_at is null);
  update source_links set local_id = k.id, updated_at = now() where local_id = d.id and object = 'contact';

  for c in select * from contact_columns() loop
    begin
      execute format('update %s set %I = $1 where %I = $2', c.tbl, c.col, c.col) using k.id, d.id;
    exception when unique_violation then
      -- Row by row: a row the kept person already has goes.
      for r in execute format('select tableoid, ctid from %s where %I = $1', c.tbl, c.col) using d.id loop
        begin
          execute format('update %s set %I = $1 where tableoid = $2 and ctid = $3', c.tbl, c.col) using k.id, r.tableoid, r.ctid;
        exception when unique_violation then
          execute format('delete from %s where tableoid = $1 and ctid = $2', c.tbl) using r.tableoid, r.ctid;
        end;
      end loop;
    end;
  end loop;

  delete from contact_dupes where a = d.id or b = d.id;
  update contacts set deleted_at = now(), merged_into = k.id, updated_at = now() where id = d.id;
  if to_regclass('partitions.contact_events_' || to_char(now(), 'YYYY_MM')) is null then
    perform contact_events_roll();
  end if;
  insert into contact_events (workspace_id, contact_id, kind, data, source)
  values (k.workspace_id, k.id, 'contact.merged', jsonb_build_object('email', d.email, 'why', left(coalesce(p_why, 'manual'), 40)), 'merge');
end;
$$;

-- Merge, from Audiences: members only.
create or replace function public.contacts_merge(p_keep uuid, p_drop uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from contacts where id = p_keep);
begin
  if ws is null or not is_member(ws) or ws is distinct from (select workspace_id from contacts where id = p_drop) then
    raise exception 'Contact not found';
  end if;
  perform contacts_merge_server(p_keep, p_drop, 'manual');
  insert into audit_log (workspace_id, actor, action, target, data) values (ws, auth.uid(), 'contacts.merge', p_keep::text, jsonb_build_object('dropped', p_drop));
end;
$$;

-- Possible duplicates --------------------------------------------------------------------------------------------

create table if not exists public.contact_dupes (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  a uuid not null references public.contacts (id) on delete cascade,
  b uuid not null references public.contacts (id) on delete cascade,
  why text not null check (why in ('phone', 'name_company')),
  found_at timestamptz not null default now(),
  dismissed boolean not null default false,
  primary key (a, b),
  check (a < b)
);
create index if not exists contact_dupes_ws on public.contact_dupes (workspace_id) where not dismissed;
alter table public.contact_dupes enable row level security;
create policy "members read" on public.contact_dupes for select using (is_member(workspace_id));
revoke all on public.contact_dupes from anon;
revoke insert, update, delete on public.contact_dupes from authenticated;

-- Pairs who share a phone number, or the same first and last name at the same company. Returns how many are new.
create or replace function public.contact_dupes_find(p_ws uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  with live as (
    select id, regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') as digits, lower(btrim(first_name)) as f, lower(btrim(last_name)) as l, company_id
    from contacts where workspace_id = p_ws and deleted_at is null
  ),
  pairs as (
    select x.id as a, y.id as b, 'phone' as why from live x join live y on y.digits = x.digits and x.id < y.id where length(x.digits) >= 7
    union all
    select x.id, y.id, 'name_company' from live x join live y on y.f = x.f and y.l = x.l and y.company_id = x.company_id and x.id < y.id
    where x.company_id is not null and x.f <> '' and x.l <> ''
  )
  insert into contact_dupes (workspace_id, a, b, why)
  select distinct on (a, b) p_ws, a, b, why from pairs order by a, b, why
  on conflict (a, b) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- The pairs for Audiences' Possible duplicates view, side by side.
create or replace function public.contact_dupes_list(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then
    raise exception 'Workspace not found';
  end if;
  return coalesce((select jsonb_agg(x order by x->>'found_at' desc) from (
    select jsonb_build_object('a', person_card(p.a), 'b', person_card(p.b), 'why', p.why, 'found_at', p.found_at) x
    from contact_dupes p join contacts ca on ca.id = p.a and ca.deleted_at is null join contacts cb on cb.id = p.b and cb.deleted_at is null
    where p.workspace_id = p_ws and not p.dismissed
    order by p.found_at desc limit 200) y), '[]');
end;
$$;

create or replace function public.person_card(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', c.id, 'email', c.email, 'name', nullif(trim(concat_ws(' ', c.first_name, c.last_name)), ''),
    'phone', c.phone, 'title', c.title, 'company', co.name, 'created_at', c.created_at)
  from contacts c left join companies co on co.id = c.company_id where c.id = p_id;
$$;

-- Not the same person: the pair stays out of the view.
create or replace function public.contact_dupes_dismiss(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update contact_dupes set dismissed = true
  where a = least(p_a, p_b) and b = greatest(p_a, p_b) and is_member(workspace_id);
end;
$$;

-- Not engaged in 12 months ------------------------------------------------------------------------------------------

alter table public.contacts add column if not exists stale_at timestamptz;
create index if not exists contacts_stale on public.contacts (workspace_id) where stale_at is not null and deleted_at is null;

-- Marks people with no open, click, form fill or booking in 12 months (and here that long); clears the mark when
-- they come back. Returns how many changed.
create or replace function public.contacts_mark_stale(p_ws uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
  m int;
begin
  with active as (
    select distinct e.contact_id from contact_events e
    where e.workspace_id = p_ws and e.at > now() - interval '12 months'
      and e.kind in ('email.opened', 'email.clicked', 'form.submitted', 'meeting.booked', 'meeting.held')
  )
  update contacts c set stale_at = now()
  where c.workspace_id = p_ws and c.deleted_at is null and c.stale_at is null and c.created_at < now() - interval '12 months'
    and not exists (select 1 from active a where a.contact_id = c.id);
  get diagnostics n = row_count;
  update contacts c set stale_at = null
  where c.workspace_id = p_ws and c.stale_at is not null
    and exists (select 1 from contact_events e where e.workspace_id = p_ws and e.contact_id = c.id and e.at > c.stale_at
                and e.kind in ('email.opened', 'email.clicked', 'form.submitted', 'meeting.booked', 'meeting.held'));
  get diagnostics m = row_count;
  return n + m;
end;
$$;

-- Ready-made views: 212's four, plus Possible duplicates and Not engaged in 12 months.
create or replace function public.audience_ready_match(p_contact uuid, p_ready text) returns boolean
language sql stable set search_path = public as $$
  select case p_ready
    when 'opened_30' then exists (select 1 from email_messages m where m.contact_id = p_contact and not m.test
                                    and message_engaged(m) and greatest(m.first_open_at, m.first_click_at) >= now() - interval '30 days')
    when 'never_opened' then exists (select 1 from email_messages m where m.contact_id = p_contact and not m.test and m.sent_at is not null)
                         and not exists (select 1 from email_messages m where m.contact_id = p_contact and not m.test and message_engaged(m))
    when 'booked' then exists (select 1 from meetings mt where mt.contact_id = p_contact and mt.status in ('booked', 'held', 'no_show'))
    when 'filled' then exists (select 1 from form_submissions f where f.contact_id = p_contact)
    when 'stale' then exists (select 1 from contacts c where c.id = p_contact and c.stale_at is not null)
    when 'duplicates' then exists (select 1 from contact_dupes p where (p.a = p_contact or p.b = p_contact) and not p.dismissed)
    else false end
$$;

create or replace function public.audience_ready_counts(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select jsonb_build_object(
    'opened_30', count(*) filter (where audience_ready_match(c.id, 'opened_30')),
    'never_opened', count(*) filter (where audience_ready_match(c.id, 'never_opened')),
    'booked', count(*) filter (where audience_ready_match(c.id, 'booked')),
    'filled', count(*) filter (where audience_ready_match(c.id, 'filled')),
    'stale', count(*) filter (where c.stale_at is not null))
    into out from contacts c where c.workspace_id = p_ws and c.deleted_at is null and c.email is not null;
  return out || jsonb_build_object('duplicates',
    (select count(*) from contact_dupes p join contacts ca on ca.id = p.a and ca.deleted_at is null join contacts cb on cb.id = p.b and cb.deleted_at is null
     where p.workspace_id = p_ws and not p.dismissed));
end;
$$;

-- Health on the Salesforce sheet --------------------------------------------------------------------------------------

create or replace function public.source_health(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s sources%rowtype;
  cap numeric;
begin
  select * into s from sources where id = p_id;
  if s.id is null or not is_member(s.workspace_id) then
    raise exception 'Source not found';
  end if;
  cap := coalesce((s.settings->>'daily_cap')::numeric, 80);
  return jsonb_build_object(
    'no_company', (select count(*) from source_links l join contacts c on c.id = l.local_id and c.deleted_at is null
                   where l.source_id = s.id and l.object = 'contact' and l.deleted_at is null and c.company_id is null),
    'duplicates', (select count(*) from contact_dupes p where p.workspace_id = s.workspace_id and not p.dismissed),
    'failures', (select count(*) from sync_log g where g.source_id = s.id and g.action = 'error' and g.at > now() - interval '7 days'),
    'waiting', coalesce((s.settings->'api'->>'max')::numeric > 0 and (s.settings->'api'->>'used')::numeric >= (s.settings->'api'->>'max')::numeric * cap / 100
                        and (s.settings->'api'->>'at')::timestamptz > now() - interval '1 day', false),
    'api', s.settings->'api', 'daily_cap', cap,
    'blocked', (select count(*) from source_links l where l.source_id = s.id and l.object = 'contact' and l.deleted_at is null and l.blocked_at is not null));
end;
$$;

-- The daily check -------------------------------------------------------------------------------------------------

alter table public.user_alerts drop constraint if exists user_alerts_kind_check;
alter table public.user_alerts add constraint user_alerts_kind_check
  check (kind in ('mention', 'assigned', 'approve', 'review', 'late', 'sync'));

-- Each night: find duplicates and mark stale people in every workspace, then alert the owners of a Salesforce sync
-- that had more than 10 failures in a day, found 20 or more new possible duplicates, or lost its sign-in. An alert
-- of the same kind and link isn't repeated within 20 hours. No AI call.
create or replace function public.contact_hygiene_daily() returns int
language plpgsql security definer set search_path = public as $$
declare
  w record;
  s record;
  fresh int;
  alerts int := 0;
  n int;
begin
  for w in select id from workspaces loop
    fresh := contact_dupes_find(w.id);
    perform contacts_mark_stale(w.id);
    for s in select so.* from sources so where so.workspace_id = w.id and so.kind = 'salesforce' and so.status in ('active', 'error')
               and coalesce((so.settings->>'sync')::boolean, false) loop
      insert into user_alerts (workspace_id, user_id, kind, title, href)
      select w.id, m.user_id, 'sync', t.title, t.href
      from workspace_members m,
        (select 'Salesforce sync failed for ' || count(*) || ' records today' as title, '/apps?app=salesforce&tab=log' as href
           from sync_log g where g.source_id = s.id and g.action = 'error' and g.at > now() - interval '1 day' having count(*) > 10
         union all
         select fresh || ' possible duplicates found', '/audiences/ready/duplicates' where fresh >= 20
         union all
         select 'Sign in to Salesforce again', '/apps?app=salesforce' where s.status = 'error' and s.last_error ~* 'sign in|expired|invalid_grant|refresh') t
      where m.workspace_id = w.id and m.role = 'owner'
        and not exists (select 1 from user_alerts a where a.user_id = m.user_id and a.kind = 'sync' and a.href = t.href and a.created_at > now() - interval '20 hours');
      get diagnostics n = row_count;
      alerts := alerts + n;
    end loop;
  end loop;
  return alerts;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('claritia-contact-hygiene', '37 3 * * *', 'select public.contact_hygiene_daily()');
  end if;
end $$;

revoke execute on function public.contacts_merge_server(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.contacts_merge_server(uuid, uuid, text) to service_role;
revoke execute on function public.contacts_merge(uuid, uuid) from public, anon;
grant execute on function public.contacts_merge(uuid, uuid) to authenticated, service_role;
revoke execute on function public.contact_columns() from public, anon, authenticated;
revoke execute on function public.contact_dupes_find(uuid) from public, anon, authenticated;
grant execute on function public.contact_dupes_find(uuid) to service_role;
revoke execute on function public.contact_dupes_list(uuid) from public, anon;
grant execute on function public.contact_dupes_list(uuid) to authenticated, service_role;
revoke execute on function public.person_card(uuid) from public, anon, authenticated;
revoke execute on function public.contact_dupes_dismiss(uuid, uuid) from public, anon;
grant execute on function public.contact_dupes_dismiss(uuid, uuid) to authenticated, service_role;
revoke execute on function public.contacts_mark_stale(uuid) from public, anon, authenticated;
grant execute on function public.contacts_mark_stale(uuid) to service_role;
revoke execute on function public.source_health(uuid) from public, anon;
grant execute on function public.source_health(uuid) to authenticated, service_role;
revoke execute on function public.contact_hygiene_daily() from public, anon, authenticated;
grant execute on function public.contact_hygiene_daily() to service_role;
