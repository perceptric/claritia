-- Transactional emails (docs/audienceful-gaps-plan.md G6): one-off emails an app sends through the API
-- (POST /api/v1/emails/send) or Claude (the send_email MCP tool): a receipt, a password reset, a welcome.
--   emails.kind 'transactional': edited on their own canvas (campaigns/group/transactional), named by a slug the API
--     uses. Not marketing: no footer, no consent check, no cap or quiet hours. A marketing unsubscribe doesn't stop
--     one; a bounce, a complaint or a manual block does.
--   transactional_send (service only): one message per idempotency key, forever, so a retried call (or two at once)
--     sends one email and answers the first. Each send keeps its data as the message's merge values. The email's HTML
--     is built by the route from the saved draft and kept on the email with the revision it came from.
--   Logs are the email_messages of these emails; members read them as they read every message.

alter table public.emails drop constraint if exists emails_kind_check;
alter table public.emails add constraint emails_kind_check check (kind in ('broadcast', 'journey', 'one_to_one', 'test', 'system', 'transactional'));
alter table public.emails add column if not exists slug text check (slug is null or slug ~ '^[a-z0-9][a-z0-9-]{0,59}$');
alter table public.emails add column if not exists built_rev int;
create unique index if not exists emails_tx_slug on public.emails (workspace_id, slug) where kind = 'transactional' and status <> 'archived';
create index if not exists emails_tx on public.emails (workspace_id, created_at) where kind = 'transactional';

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
  -- A transactional email (187) skips a marketing unsubscribe, but never a bounce, a complaint or a manual block.
  if exists (select 1 from suppressions where workspace_id = m.workspace_id and email_clean = lower(m.to_email)
             and (e.kind <> 'transactional' or reason <> 'unsubscribed')) then
    return jsonb_build_object('reason', 'suppressed');
  end if;
  if exists (select 1 from erasures where workspace_id = m.workspace_id and value_hash = sha256(convert_to(lower(m.to_email), 'UTF8'))) then
    return jsonb_build_object('reason', 'erased');
  end if;

  -- A transactional email goes to the address the API named, with or without a contact.
  if e.kind = 'transactional' then return null; end if;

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

create or replace function public.email_draft_save(p_ws uuid, p_id uuid, p_name text, p_subject text, p_preheader text, p_doc jsonb, p_rev int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  eid uuid;
  e emails;
  n text := left(coalesce(nullif(btrim(p_name), ''), 'Untitled email'), 200);
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_doc is not null and jsonb_typeof(p_doc) <> 'object' then raise exception 'The email is not valid'; end if;
  if p_id is null then
    if (select count(*) from emails where workspace_id = p_ws and kind = 'broadcast' and status = 'draft') >= 500 then raise exception 'Up to 500 drafts'; end if;
    insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, created_by, updated_by)
    values (p_ws, n, 'broadcast', left(coalesce(btrim(p_subject), ''), 300), left(coalesce(p_preheader, ''), 300), '', '', p_doc, 'draft', auth.uid(), auth.uid())
    returning id into eid;
  else
    select * into e from emails
    where id = p_id and workspace_id = p_ws and status = 'draft' and (kind in ('broadcast', 'system', 'transactional') or (kind = 'journey' and workflow_id is not null))
    for update;
    if e.id is null then raise exception 'This email is not a draft anymore'; end if;
    -- Someone else saved since this editor last read it (177): refused, and the editor takes their copy. A save of the
    -- same person's (another tab, Tia, a paste) is never a conflict.
    if p_rev is not null and p_rev <> e.draft_rev and e.updated_by is distinct from auth.uid() then
      raise exception 'Changed elsewhere';
    end if;
    update emails set name = n, subject = left(coalesce(btrim(p_subject), ''), 300), preheader = left(coalesce(p_preheader, ''), 300), doc = p_doc,
      updated_at = now(), updated_by = auth.uid(), draft_rev = draft_rev + 1
    where id = e.id
    returning id into eid;
  end if;
  return eid;
end;
$$;

create or replace function public.email_version_save(p_ws uuid, p_email uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  e record;
  last_doc jsonb;
  vid uuid;
  r text := 'em:' || p_email::text;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select doc, subject into e from emails where id = p_email and workspace_id = p_ws and (kind in ('broadcast', 'system', 'transactional') or (kind = 'journey' and workflow_id is not null));
  if not found or e.doc is null then raise exception 'Email not found'; end if;
  select doc into last_doc from email_versions where workspace_id = p_ws and ref = r order by created_at desc limit 1;
  if last_doc is not null and last_doc = e.doc then return null; end if;
  insert into email_versions (workspace_id, ref, doc, subject, note, by_ai, created_by)
  values (p_ws, r, e.doc, left(coalesce(e.subject, ''), 200), left(coalesce(nullif(btrim(p_note), ''), 'Edited'), 300), false, auth.uid())
  returning id into vid;
  delete from email_versions where id in (select id from email_versions where workspace_id = p_ws and ref = r order by created_at desc offset 50);
  return vid;
end;
$$;

-- A new transactional email: a member; its slug from the name, made unique.
create or replace function public.transactional_new(p_ws uuid, p_name text, p_doc jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n text := left(coalesce(nullif(btrim(p_name), ''), 'Untitled email'), 200);
  base text;
  sl text;
  i int := 1;
  eid uuid;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_doc is not null and jsonb_typeof(p_doc) <> 'object' then raise exception 'The email is not valid'; end if;
  if (select count(*) from emails where workspace_id = p_ws and kind = 'transactional' and status <> 'archived') >= 200 then raise exception 'Up to 200 transactional emails'; end if;
  base := left(trim(both '-' from regexp_replace(lower(n), '[^a-z0-9]+', '-', 'g')), 50);
  if base = '' then base := 'email'; end if;
  sl := base;
  while exists (select 1 from emails where workspace_id = p_ws and kind = 'transactional' and status <> 'archived' and slug = sl) loop
    i := i + 1;
    sl := base || '-' || i;
  end loop;
  insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, marketing, slug, created_by, updated_by)
  values (p_ws, n, 'transactional', n, '', '', '', p_doc, 'draft', false, sl, auth.uid(), auth.uid())
  returning id into eid;
  return jsonb_build_object('id', eid, 'slug', sl);
end;
$$;
revoke execute on function public.transactional_new(uuid, text, jsonb) from public, anon;
grant execute on function public.transactional_new(uuid, text, jsonb) to authenticated, service_role;

-- Rename (and re-slug) or remove one. Removing archives it: its log stays.
create or replace function public.transactional_update(p_ws uuid, p_id uuid, p_name text, p_slug text, p_archive boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  sl text := nullif(lower(btrim(coalesce(p_slug, ''))), '');
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if not exists (select 1 from emails where id = p_id and workspace_id = p_ws and kind = 'transactional') then raise exception 'Email not found'; end if;
  if coalesce(p_archive, false) then
    update emails set status = 'archived', updated_at = now(), updated_by = auth.uid() where id = p_id;
    return;
  end if;
  if sl is not null and sl !~ '^[a-z0-9][a-z0-9-]{0,59}$' then raise exception 'Use lowercase letters, numbers and dashes for the ID'; end if;
  if sl is not null and exists (select 1 from emails where workspace_id = p_ws and kind = 'transactional' and status <> 'archived' and slug = sl and id <> p_id) then
    raise exception 'Another email has that ID';
  end if;
  update emails set name = coalesce(left(nullif(btrim(p_name), ''), 200), name), slug = coalesce(sl, slug), updated_at = now(), updated_by = auth.uid() where id = p_id;
end;
$$;
revoke execute on function public.transactional_update(uuid, uuid, text, text, boolean) from public, anon;
grant execute on function public.transactional_update(uuid, uuid, text, text, boolean) to authenticated, service_role;

-- One send. p_build: the email as the route built it ({ rev, html, text, links, preheader }), kept when it's newer.
-- Answers { id, status, repeat }: repeat when this key was sent before (nothing new goes out).
create or replace function public.transactional_send(p_ws uuid, p_email uuid, p_to text, p_data jsonb, p_key text, p_build jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  dd text := 'tx:' || left(coalesce(nullif(btrim(p_key), ''), gen_random_uuid()::text), 200);
  em text := lower(btrim(coalesce(p_to, '')));
  cid uuid;
  mid uuid;
  st text;
  blocked boolean;
begin
  select id, status into mid, st from email_messages where workspace_id = p_ws and dedupe = dd;
  if mid is not null then return jsonb_build_object('id', mid, 'status', st, 'repeat', true); end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'transactional' and status <> 'archived';
  if e.id is null then raise exception 'Email not found'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(em) > 254 then raise exception 'Check the to address'; end if;
  if p_data is not null and jsonb_typeof(p_data) <> 'object' then raise exception 'data must be an object'; end if;
  if p_build is not null and e.built_rev is distinct from (p_build->>'rev')::int then
    update emails set html = coalesce(p_build->>'html', html), text = coalesce(p_build->>'text', text),
      links = coalesce(array(select jsonb_array_elements_text(p_build->'links')), links), preheader = coalesce(p_build->>'preheader', preheader),
      built_rev = (p_build->>'rev')::int
    where id = e.id;
  end if;
  select id into cid from contacts where workspace_id = p_ws and email_clean = em and deleted_at is null;
  blocked := exists (select 1 from suppressions where workspace_id = p_ws and email_clean = em and reason <> 'unsubscribed')
          or exists (select 1 from erasures where workspace_id = p_ws and value_hash = sha256(convert_to(em, 'UTF8')));
  insert into email_messages (workspace_id, email_id, contact_id, to_email, dedupe, vars, status, skip_reason)
  values (p_ws, e.id, cid, em, dd, coalesce(p_data, '{}'), case when blocked then 'skipped' else 'queued' end, case when blocked then 'suppressed' end)
  on conflict (workspace_id, dedupe) do nothing
  returning id, status into mid, st;
  if mid is null then
    -- The same key, sent at the same moment by another call: answer that one.
    select id, status into mid, st from email_messages where workspace_id = p_ws and dedupe = dd;
    return jsonb_build_object('id', mid, 'status', st, 'repeat', true);
  end if;
  if not blocked then perform enqueue_job(p_ws, 'send', p_ws::text, '{}', 0, 3); end if;
  return jsonb_build_object('id', mid, 'status', st, 'repeat', false);
end;
$$;
revoke execute on function public.transactional_send(uuid, uuid, text, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.transactional_send(uuid, uuid, text, jsonb, text, jsonb) to service_role;

notify pgrst, 'reload schema';

-- Email › Transactional's list: each email with its last 7 days of sends.
create or replace function public.transactional_overview(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at), '[]')
    from (
      select e.id, e.name, e.slug, e.subject, e.created_at, e.updated_at,
        count(m.id) as sends,
        count(m.id) filter (where m.first_open_at is not null and not coalesce(m.bot_open, false)) as opened,
        count(m.id) filter (where m.first_click_at is not null) as clicked,
        count(m.id) filter (where m.status in ('bounced', 'complained', 'rejected', 'failed', 'skipped')) as failed
      from emails e
      left join email_messages m on m.email_id = e.id and m.created_at > now() - interval '7 days'
      where e.workspace_id = p_ws and e.kind = 'transactional' and e.status <> 'archived'
      group by e.id
    ) x
  );
end;
$$;
revoke execute on function public.transactional_overview(uuid) from public, anon;
grant execute on function public.transactional_overview(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
