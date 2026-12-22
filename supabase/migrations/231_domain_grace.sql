-- Sending domains that stay on (docs/transactional-build.md, part 1). Safe to run twice.
--
-- Before: one check that didn't pass turned a verified domain off, and every message due before the next check was
-- skipped for good. Now:
--   tx_ready        DKIM and the return path check out: transactional emails can go. `status = 'verified'` still means
--                   ready for campaigns and workflows, which need a DMARC record too.
--   failing_since   a ready domain's records stopped checking out. It keeps sending for 72 hours while its owner fixes
--                   them (checked every hour, one email to the owners), then it's turned off.
--   lost_at         when it was turned off. Its waiting messages are held, never skipped, for 72 hours more
--                   (transactional ones for an hour: a late sign-in code helps nobody).
-- A provider that says the records failed for good ('failed') turns it off at once, since it refuses every send.

alter table public.sending_domains add column if not exists tx_ready boolean not null default false;
alter table public.sending_domains add column if not exists failing_since timestamptz;
alter table public.sending_domains add column if not exists fail_emailed_at timestamptz;
alter table public.sending_domains add column if not exists lost_at timestamptz;
update public.sending_domains set tx_ready = true where status = 'verified' and not tx_ready;

create or replace function public.domain_grace() returns interval
language sql immutable set search_path = public as $$ select interval '72 hours' $$;

create or replace function public.workspace_owner_emails(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(u.email order by u.email), '[]') from workspace_members wm join auth.users u on u.id = wm.user_id
  where wm.workspace_id = p_ws and wm.role = 'owner' and u.email is not null;
$$;

/* A check's answer onto the domain: what it can send now, the grace while it fails, and the emails about it. */
create or replace function public.sending_domain_settle(p_id uuid, p_status text, p_tx boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  d sending_domains;
  tx boolean;
  lost boolean;
  since timestamptz;
begin
  select * into d from sending_domains where id = p_id for update;
  if d.id is null then return; end if;
  tx := case when p_status = 'failed' then false when p_status = 'verified' then true else coalesce(p_tx, d.tx_ready) end;
  lost := (d.status = 'verified' and p_status <> 'verified') or (d.tx_ready and not tx);

  if not lost then
    update sending_domains set status = p_status, tx_ready = tx, failing_since = null, fail_emailed_at = null,
      lost_at = case when p_status = 'verified' then null else lost_at end,
      verified_at = case when p_status = 'verified' then coalesce(verified_at, now()) when tx then verified_at else null end
    where id = p_id;
    -- Ready again: what was held for it goes now.
    if (p_status = 'verified' and d.status <> 'verified') or (tx and not d.tx_ready) then
      update email_messages set send_after = now(), error = null
      where workspace_id = d.workspace_id and status = 'queued' and error = 'Waiting for the sending domain';
      if found then perform enqueue_job(d.workspace_id, 'send', d.workspace_id::text, '{}', 0, 3); end if;
    end if;
    return;
  end if;

  since := coalesce(d.failing_since, now());
  if p_status <> 'failed' and now() < since + domain_grace() then
    update sending_domains set failing_since = since, fail_emailed_at = coalesce(fail_emailed_at, now()) where id = p_id;
    if d.fail_emailed_at is null then
      perform enqueue_job(d.workspace_id, 'sending_note', 'domain_failing:' || p_id::text, jsonb_build_object('about', 'domain_failing', 'domain_id', p_id), 0, 5);
    end if;
    return;
  end if;
  update sending_domains set status = p_status, tx_ready = tx, failing_since = null, fail_emailed_at = null, lost_at = now(),
    verified_at = case when tx then verified_at else null end
  where id = p_id;
  perform enqueue_job(d.workspace_id, 'sending_note', 'domain_off:' || p_id::text, jsonb_build_object('about', 'domain_off', 'domain_id', p_id), 0, 5);
  insert into audit_log (workspace_id, action, target) values (d.workspace_id, 'sending.domain_off', d.domain);
end;
$$;

drop function if exists public.sending_domain_update(uuid, text, jsonb, text, text);
create or replace function public.sending_domain_update(p_id uuid, p_provider_id text, p_records jsonb, p_status text, p_error text default null, p_tx boolean default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('pending', 'verified', 'failed') then raise exception 'Bad status'; end if;
  update sending_domains set
    provider_id = coalesce(p_provider_id, provider_id),
    records = coalesce(p_records, records),
    error = left(p_error, 500),
    checked_at = now()
  where id = p_id;
  perform sending_domain_settle(p_id, p_status, p_tx);
end;
$$;

drop function if exists public.sending_domain_ses_update(uuid, jsonb, text, text, text);
create or replace function public.sending_domain_ses_update(p_id uuid, p_records jsonb, p_status text, p_mail_from text, p_error text default null, p_tx boolean default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  d sending_domains;
  kept sending_domains;
  -- A domain that also has Resend moves to SES once everything checks out there.
  sends boolean := p_status = 'verified';
begin
  if p_status not in ('pending', 'verified', 'failed') then raise exception 'Bad status'; end if;
  select * into d from sending_domains where id = p_id for update;
  if d.id is null then return; end if;
  update sending_domains set
    ses_records = coalesce(p_records, ses_records),
    ses_mail_from = coalesce(p_mail_from, ses_mail_from),
    ses_error = left(p_error, 500),
    checked_at = now(),
    records = case when d.provider_id is null then coalesce(p_records, records) else records end
  where id = p_id;
  if d.provider_id is null then
    -- Only on SES: the domain's own state, with its grace. SES sends for it as soon as DKIM and the return path check
    -- out; the DMARC record is ours to ask for.
    perform sending_domain_settle(p_id, p_status, p_tx);
    select * into kept from sending_domains where id = p_id;
    sends := kept.tx_ready or kept.status = 'verified';
  end if;
  update sending_domains set
    ses_status = case when d.provider_id is null then kept.status else p_status end,
    provider = case when sends then 'ses' else provider end
  where id = p_id;
  if sends and d.provider is distinct from 'ses' then
    insert into audit_log (workspace_id, action, target) values (d.workspace_id, 'sending.domain_on_ses', d.domain);
  end if;
end;
$$;

/* What a sending_note email says (worker-intel/jobs/sendingNote.ts); null when it's no longer true. */
create or replace function public.sending_note_info(p_ws uuid, p_payload jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  about text := p_payload->>'about';
  d sending_domains;
begin
  if about not in ('domain_failing', 'domain_off') then return null; end if;
  select * into d from sending_domains where id = (p_payload->>'domain_id')::uuid and workspace_id = p_ws;
  if d.id is null or (about = 'domain_failing' and d.failing_since is null) or (about = 'domain_off' and d.lost_at is null) then return null; end if;
  return jsonb_build_object(
    'workspace', (select name from workspaces where id = p_ws),
    'owners', workspace_owner_emails(p_ws),
    'domain', d.domain, 'until', d.failing_since + domain_grace(), 'records', d.records);
end;
$$;

/* The domain an address can send from: ready for campaigns, or (p_tx) for plain transactional emails. */
create or replace function public.send_domain_for(p_ws uuid, p_email text, p_tx boolean) returns sending_domains
language sql stable security definer set search_path = public as $$
  select d.* from sending_domains d
  where d.workspace_id = p_ws and (d.status = 'verified' or (p_tx and d.tx_ready))
    and (lower(split_part(p_email, '@', 2)) = d.domain or lower(split_part(p_email, '@', 2)) like '%.' || d.domain)
  order by length(d.domain) desc
  limit 1;
$$;

/* True while messages from an address should wait for its domain: it sent before and was turned off lately. */
create or replace function public.domain_waits(p_ws uuid, p_email text, p_tx boolean, p_due timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from sending_domains d
    where d.workspace_id = p_ws and d.lost_at > now() - domain_grace()
      and (lower(split_part(p_email, '@', 2)) = d.domain or lower(split_part(p_email, '@', 2)) like '%.' || d.domain)
      and (not p_tx or p_due > now() - interval '1 hour'));
$$;

/* Checks due: as before, and every hour while a ready domain's records are missing. */
create or replace function public.domain_checks_due() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select id, workspace_id from sending_domains
    where (status <> 'verified' and created_at > now() - interval '3 days' and coalesce(checked_at, created_at) < now() - interval '10 minutes')
       or (status <> 'verified' and created_at <= now() - interval '3 days' and coalesce(checked_at, created_at) < now() - interval '1 hour')
       or (status = 'verified' and coalesce(checked_at, created_at) < now() - interval '1 day')
       or (failing_since is not null and coalesce(checked_at, created_at) < now() - interval '1 hour')
       or (ses_status = 'pending' and provider_id is not null and coalesce(checked_at, created_at) < now() - interval '10 minutes')
    order by checked_at nulls first
    limit 200
  loop
    perform enqueue_job(r.workspace_id, 'domain_check', r.id::text, jsonb_build_object('domain_id', r.id), 0, 5);
    n := n + 1;
  end loop;
  return n;
end;
$$;

do $$
begin
  execute 'revoke execute on function public.domain_grace() from public, anon, authenticated';
  execute 'revoke execute on function public.workspace_owner_emails(uuid) from public, anon, authenticated';
  execute 'revoke execute on function public.sending_note_info(uuid, jsonb) from public, anon, authenticated';
  execute 'revoke execute on function public.sending_domain_settle(uuid, text, boolean) from public, anon, authenticated';
  execute 'revoke execute on function public.sending_domain_update(uuid, text, jsonb, text, text, boolean) from public, anon, authenticated';
  execute 'revoke execute on function public.sending_domain_ses_update(uuid, jsonb, text, text, text, boolean) from public, anon, authenticated';
  execute 'revoke execute on function public.send_domain_for(uuid, text, boolean) from public, anon, authenticated';
  execute 'revoke execute on function public.domain_waits(uuid, text, boolean, timestamptz) from public, anon, authenticated';
  execute 'revoke execute on function public.domain_checks_due() from public, anon, authenticated';
  execute 'grant execute on function public.domain_grace(), public.workspace_owner_emails(uuid), public.sending_note_info(uuid, jsonb), public.sending_domain_settle(uuid, text, boolean), public.sending_domain_update(uuid, text, jsonb, text, text, boolean), public.sending_domain_ses_update(uuid, jsonb, text, text, text, boolean), public.send_domain_for(uuid, text, boolean), public.domain_waits(uuid, text, boolean, timestamptz), public.domain_checks_due() to service_role';
end;
$$;
