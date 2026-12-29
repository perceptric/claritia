-- 267: Identity, claiming a guest form, Slack in two workspaces, test alerts, and erasing one person.
--   site_visits.shared   two people filled in forms from one address and browser that day, so the visit names neither.
--   site_visit_link, site_visit_time
--                        a visitor's hash already holds its day, so a visit that crosses midnight UTC is found by its
--                        own hash while it's under 30 minutes old.
--   site_lookup_give     a company lookup that failed goes back to the month.
--   site_visits_feed, site_visits_counts, site_visits_more
--                        the newest 2,000 visits and every named or company one, the counts of all of them, and the
--                        older ones a page at a time.
--   contact_erase        one person, gone: their contact, answers and history. A hash of their address stays in
--                        erasures, so no import, sync or API call brings them back and nothing is emailed to them.
--   submissions_zone_to_contact
--                        the country a fill was sent from goes on a contact that fill just made, never on a saved one.
--   guest_claim          drops the workspace a sign-in just made only when nothing at all is in it.
--   slack_installs       one Slack can be connected to several workspaces.
--   alert_events.claimed_at
--                        a round takes its alerts before it sends them, so two rounds never send the same one.
-- Safe to run twice.

-- Identity: visits ----------------------------------------------------------------------------------------------------

alter table public.site_visits add column if not exists shared boolean not null default false;

create or replace function public.site_visit_link(p_site uuid, p_visitor text, p_submission uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  f submissions;
  ok boolean;
begin
  select x.* into f from submissions x join visitor_sites s on s.workspace_id = x.workspace_id
  where x.id = p_submission and s.id = p_site and x.created_at > now() - interval '30 minutes'
    and not x.spam and not x.test and x.contact_id is not null;
  if f.id is null then return false; end if;
  -- A second person on the same visit: a shared address and browser. It names neither, for good.
  update site_visits v set
    shared = v.shared or coalesce(v.contact_id <> f.contact_id, false),
    contact_id = case when v.shared or v.contact_id <> f.contact_id then null else f.contact_id end,
    submission_id = case when v.shared or v.contact_id <> f.contact_id then null else f.id end
  where site_id = p_site and visitor = p_visitor and (day = current_date or (day = current_date - 1 and last_seen > now() - interval '30 minutes'))
  returning not v.shared into ok;
  return coalesce(ok, false);
end;
$function$;

create or replace function public.site_visit_time(p_site uuid, p_visitor text, p_ms bigint)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  update site_visits set active_ms = active_ms + least(greatest(coalesce(p_ms, 0), 0), 1800000), last_seen = now()
  where site_id = p_site and visitor = p_visitor and (day = current_date or (day = current_date - 1 and last_seen > now() - interval '30 minutes'));
$function$;

create or replace function public.site_lookup_give(p_ws uuid) returns void
language sql security definer set search_path = public as $$
  update site_lookup_usage set used = used - 1 where workspace_id = p_ws and month = date_trunc('month', now())::date and used > 0;
$$;

/* The visits with these ids as the page reads them, newest first. */
create or replace function public.site_visit_rows(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(r order by r.last_seen desc), '[]'::jsonb) from (
    select v.id, s.domain as site, v.day, v.first_seen, v.last_seen, v.company_domain, v.company_name, v.country,
           v.city, v.source, v.referrer, v.pages, v.views, v.active_ms,
           case when c.id is not null then jsonb_build_object(
             'id', c.id, 'email', c.email, 'title', c.title,
             'name', nullif(trim(concat_ws(' ', c.first_name, c.last_name)), ''),
             'form', fm.name, 'at', sb.created_at) end as contact
    from site_visits v
    join visitor_sites s on s.id = v.site_id
    left join contacts c on c.id = v.contact_id and c.deleted_at is null
    left join submissions sb on sb.id = v.submission_id
    left join forms fm on fm.id = sb.form_id
    where v.id = any(p_ids)
  ) r;
$$;

-- The newest 2,000, and the newest 5,000 with a name or a company: Accounts is worked out from those.
create or replace function public.site_visits_feed(p_ws uuid, p_days integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select site_visit_rows(array(
    (select v.id from site_visits v
     where v.workspace_id = p_ws and v.day >= current_date - greatest(least(coalesce(p_days, 30), 90), 1)
     order by v.last_seen desc limit 2000)
    union
    (select v.id from site_visits v
     where v.workspace_id = p_ws and v.day >= current_date - greatest(least(coalesce(p_days, 30), 90), 1)
       and (v.contact_id is not null or v.company_domain is not null)
     order by v.last_seen desc limit 5000)));
$function$;

/* The site that sent a visit, else the kind of source: sourceKey in src/lib/visitors/summary.ts. */
create or replace function public.site_visit_from(p_referrer text, p_source text) returns text
language sql immutable set search_path = public as $$
  select coalesce(nullif(regexp_replace(coalesce(p_referrer, ''), '^www\.', ''), ''), p_source);
$$;

-- How many visits there are of each kind, so every number on the page counts all of them. Days are on the reader's
-- clock, and only for the days the chart shows.
create or replace function public.site_visits_counts(p_ws uuid, p_days integer, p_zone text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  z text := coalesce(nullif(p_zone, ''), 'UTC');
begin
  begin
    perform now() at time zone z;
  exception when others then
    z := 'UTC';
  end;
  return (select coalesce(jsonb_agg(r), '[]'::jsonb) from (
    select case when v.day >= current_date - 15 then to_char(v.first_seen at time zone z, 'FMYYYY-FMMM-FMDD') else '' end as day,
           coalesce(v.country, '') as country, site_visit_from(v.referrer, v.source) as source,
           v.contact_id is not null as named, v.company_domain is not null as company, v.source = 'AI' as ai, count(*)::int as n
    from site_visits v
    where v.workspace_id = p_ws and v.day >= current_date - greatest(least(coalesce(p_days, 30), 90), 1)
    group by 1, 2, 3, 4, 5, 6) r);
end;
$$;

-- The next 1,000 visits last seen at or before a moment, of one kind, country and source.
create or replace function public.site_visits_more(p_ws uuid, p_days integer, p_before timestamptz, p_show text, p_country text, p_source text) returns jsonb
language sql stable security definer set search_path = public as $$
  select site_visit_rows(array(
    select v.id from site_visits v
    where v.workspace_id = p_ws and v.day >= current_date - greatest(least(coalesce(p_days, 30), 90), 1)
      and v.last_seen < p_before + interval '1 millisecond'
      and case p_show when 'forms' then v.contact_id is not null when 'companies' then v.company_domain is not null
                      when 'ai' then v.source = 'AI' when 'unknown' then v.company_domain is null else true end
      and (coalesce(p_country, '') = '' or v.country = p_country)
      and (coalesce(p_source, '') = '' or site_visit_from(v.referrer, v.source) = p_source)
    order by v.last_seen desc limit 1000));
$$;

-- Erasing one person ----------------------------------------------------------------------------------------------------

/* Someone erased comes back only by filling in a form or being added by hand, never from an import, a sync or the API. */
create or replace function public.contacts_stay_erased() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from erasures e where e.workspace_id = new.workspace_id and e.value_hash = sha256(convert_to(lower(new.email_clean), 'UTF8')))
     and source_class(new.source) not in ('manual', 'form') then
    return null;
  end if;
  return new;
end;
$$;
drop trigger if exists contacts_stay_erased on public.contacts;
create trigger contacts_stay_erased before insert on public.contacts for each row when (new.email_clean is not null) execute function public.contacts_stay_erased();

/* Owners only. Email numbers stay as counts with no address, and a block they already had stays. */
create or replace function public.contact_erase(p_contact uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  ids uuid[];
  mails text[];
  subs uuid[];
begin
  select workspace_id into ws from contacts where id = p_contact and deleted_at is null for update;
  if ws is null or not is_member(ws) then raise exception 'Contact not found'; end if;
  if not is_owner(ws) then raise exception 'Only owners can erase a contact'; end if;
  -- With the duplicates merged into them and any copy removed before.
  with recursive p as (
    select id, email, email_clean from contacts
    where id = p_contact or (workspace_id = ws and deleted_at is not null and email_clean = (select email_clean from contacts where id = p_contact))
    union
    select c.id, c.email, c.email_clean from contacts c join p on c.merged_into = p.id
  )
  select array_agg(distinct p.id), array_agg(distinct x.e) filter (where x.e <> '')
    into ids, mails from p cross join lateral (values (lower(p.email)), (lower(p.email_clean))) x(e);

  -- Before anything goes, so nothing brings them back meanwhile. This hash is also what keeps them unmailed.
  insert into erasures (workspace_id, value_hash) select ws, sha256(convert_to(e, 'UTF8')) from unnest(mails) e on conflict do nothing;

  -- Emails: what's waiting never goes, and what went stays as a number.
  update email_messages set status = 'skipped', skip_reason = 'erased' where contact_id = any(ids) and status in ('queued', 'sending');
  delete from tx_bodies b using email_messages m where b.message_id = m.id and m.contact_id = any(ids);
  delete from tx_attachments a using email_messages m where a.message_id = m.id and m.contact_id = any(ids);
  update email_messages set to_email = 'erased', vars = null, tx_extra = null where contact_id = any(ids);
  update text_messages set to_phone = '+10000000', body = null, vars = '{}', fallback = null,
    status = case when status in ('queued', 'sending') then 'skipped' else status end
  where contact_id = any(ids);

  -- Forms: their answers and drafts. Their files go with the uploads no answer holds (form_uploads_stale).
  subs := array(select id from submissions where contact_id = any(ids));
  update form_uploads set submission_id = null, created_at = now() - interval '2 days' where submission_id = any(subs);
  delete from submissions where id = any(subs);
  delete from form_submissions where contact_id = any(ids);
  delete from form_drafts where workspace_id = ws and lower(email) = any(mails);

  -- What syncs and routing kept about them.
  delete from source_links where local_id = any(ids) and object = 'contact';
  delete from sync_log where workspace_id = ws and object = 'contact' and local_id = any(ids);
  delete from crm_creates c using sources s where s.id = c.source_id and s.workspace_id = ws and lower(c.email) = any(mails);
  delete from field_history where record_id = any(ids);
  update router_runs set facts = '{}', steps = '[]', trace = null where contact_id = any(ids);

  -- Lists, tags, consents, activity and workflow runs go with the contact; Identity's visits go back to unknown.
  delete from contacts where id = any(ids);
  insert into audit_log (workspace_id, actor, action, target) values (ws, auth.uid(), 'contacts.erase', p_contact::text);
end;
$$;

-- Forms -----------------------------------------------------------------------------------------------------------------

create or replace function public.submissions_zone_to_contact()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.contact_id is not null and new.hidden ? 'tz' then perform contact_zone_set(new.contact_id, new.hidden->>'tz'); end if;
  -- Where the fill was sent from, on a contact made by this same save. A saved contact keeps what it has: its country
  -- decides whether it can be emailed without an opt-in.
  if new.contact_id is not null and new.country is not null then
    update contacts set country = new.country where id = new.contact_id and country is null and created_at = now() and new.country ~ '^[A-Z]{2}$';
  end if;
  return new;
end;
$function$;

-- Claiming a guest form ---------------------------------------------------------------------------------------------------

/* Whether nothing was ever put in a workspace: no row in any table that belongs to it, past what making it adds. */
create or replace function public.workspace_untouched(p_ws uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  made timestamptz := (select created_at from workspaces where id = p_ws);
  t record;
  found_one boolean;
begin
  if exists (select 1 from workspace_billing where workspace_id = p_ws and (stripe_customer_id is not null or stripe_subscription_id is not null or plan <> 'trial'))
     or exists (select 1 from fields where workspace_id = p_ws and created_at <> made)
     or exists (select 1 from objects where workspace_id = p_ws and created_at <> made) then
    return false;
  end if;
  for t in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_class r on r.oid = c.conrelid
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.workspaces'::regclass and not r.relispartition
      and r.relname not in ('workspace_members', 'workspace_billing', 'fields', 'objects')
  loop
    execute format('select exists (select 1 from %s where %I = $1)', t.tbl, t.col) into found_one using p_ws;
    if found_one then return false; end if;
  end loop;
  return true;
end;
$$;

create or replace function public.guest_claim(p_token_hash text, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ws uuid;
  fid uuid;
  spare uuid;
begin
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'no_user'; end if;
  select id into ws from workspaces where guest_token_hash = p_token_hash for update;
  if ws is null then return null; end if;
  select w.id into spare from workspaces w join workspace_members m on m.workspace_id = w.id and m.user_id = p_user
  where not w.named and w.guest_token_hash is null and w.created_at > now() - interval '1 day'
    and (select count(*) from workspace_members x where x.workspace_id = w.id) = 1
    and (select count(*) from workspace_members x where x.user_id = p_user) = 1
  limit 1;
  update workspaces set guest_token_hash = null, guest_until = null, guest_ip_hash = null where id = ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, p_user, 'owner') on conflict do nothing;
  insert into workspace_billing (workspace_id, trial_ends_at) values (ws, greatest(plan_trial_end(ws), now() + interval '14 days'))
  on conflict (workspace_id) do update set trial_ends_at = excluded.trial_ends_at;
  if spare is not null and workspace_untouched(spare) then delete from workspaces where id = spare; end if;
  select id into fid from forms where workspace_id = ws order by created_at limit 1;
  return jsonb_build_object('workspace_id', ws, 'form_id', fid);
end;
$function$;

-- Slack -------------------------------------------------------------------------------------------------------------------

alter table public.slack_installs drop constraint if exists slack_installs_team_id_key;
create index if not exists slack_installs_team on public.slack_installs (team_id);

create or replace function public.slack_install_save(p_ws uuid, p_user uuid, p_team text, p_team_name text, p_bot text, p_sealed text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from workspace_members where workspace_id = p_ws and user_id = p_user) then raise exception 'not_member'; end if;
  insert into slack_installs (workspace_id, team_id, team_name, bot_user_id, sealed, installed_by)
  values (p_ws, p_team, left(p_team_name, 200), p_bot, p_sealed, p_user)
  on conflict (workspace_id) do update set team_id = excluded.team_id, team_name = excluded.team_name, bot_user_id = excluded.bot_user_id,
    sealed = excluded.sealed, installed_by = excluded.installed_by, created_at = now();
end;
$function$;

/* The workspace a button pressed in Slack belongs to: the one with that contact or workflow run, among this Slack's. */
create or replace function public.slack_install_for(p_team text, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('workspace_id', s.workspace_id, 'sealed', s.sealed) from slack_installs s
  where s.team_id = p_team and (exists (select 1 from contacts c where c.id = p_id and c.workspace_id = s.workspace_id)
                                or exists (select 1 from workflow_runs r where r.id = p_id and r.workspace_id = s.workspace_id))
  limit 1;
$$;

/* The member of a workspace with this email. */
create or replace function public.slack_member(p_ws uuid, p_email text) returns uuid
language sql stable security definer set search_path = public as $$
  select m.user_id from workspace_members m join auth.users u on u.id = m.user_id
  where m.workspace_id = p_ws and lower(u.email) = lower(trim(p_email)) limit 1;
$$;

-- Test alerts -------------------------------------------------------------------------------------------------------------

alter table public.alert_events add column if not exists claimed_at timestamptz;

-- Who may call what -------------------------------------------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array['site_visit_link(uuid, text, uuid)', 'site_visit_time(uuid, text, bigint)', 'site_lookup_give(uuid)', 'site_visit_rows(uuid[])',
    'site_visits_feed(uuid, integer)', 'site_visit_from(text, text)', 'site_visits_counts(uuid, integer, text)',
    'site_visits_more(uuid, integer, timestamptz, text, text, text)', 'contacts_stay_erased()', 'submissions_zone_to_contact()', 'workspace_untouched(uuid)', 'guest_claim(text, uuid)',
    'slack_install_save(uuid, uuid, text, text, text, text)', 'slack_install_for(text, uuid)', 'slack_member(uuid, text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;
revoke execute on function public.contact_erase(uuid) from public, anon;
grant execute on function public.contact_erase(uuid) to authenticated;

-- These answer for any workspace's newsletter and don't check who asks. Only other database functions use them.
revoke execute on function public.reader_came_from(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.reader_engagement(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.issue_sent_at(uuid) from public, anon, authenticated;
revoke execute on function public.post_at(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
