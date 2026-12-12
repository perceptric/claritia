-- Newsletters, part N3 (docs/newsletter-plan.md): signing up from the archive, the embed and the POST address.
--   newsletter_subscribe adds the person (a contact, source form) and subscribes them to the publication's topic.
--   With double opt-in on, it only keeps a pending row with a token; nobody is subscribed until newsletter_confirm
--   runs with that token (the confirm page's button). One confirm email per address per publication a day: a second
--   signup inside that day sends nothing. The web app calls these with the service key after its own checks (rate
--   limit, hidden field, address check); signed-out callers can't.
--   The source ('archive', 'embed', 'api') is set as clr.sub_source for the growth log (181).

create table if not exists public.newsletter_pending (
  token text primary key check (token ~ '^[0-9a-f]{40}$'),
  topic_id uuid not null references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  source text not null check (source in ('archive', 'embed', 'api')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index if not exists newsletter_pending_contact on public.newsletter_pending (topic_id, contact_id, created_at desc);
alter table public.newsletter_pending enable row level security;

-- Subscribe one contact to a topic, writing the consent first so the growth log can read where they came from.
create or replace function public.newsletter_join(p_topic uuid, p_contact uuid, p_source text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from topics where id = p_topic);
  was text;
begin
  select status into was from subscriptions where contact_id = p_contact and topic_id = p_topic;
  if was = 'subscribed' then return false; end if;
  perform set_config('clr.sub_source', p_source, true);
  insert into consents (workspace_id, contact_id, channel, basis, status, source, wording)
  values (ws, p_contact, 'email', 'opt_in', 'granted', 'newsletter:' || p_source, 'Subscribed to ' || (select name from topics where id = p_topic));
  insert into subscriptions (workspace_id, contact_id, topic_id, status) values (ws, p_contact, p_topic, 'subscribed')
  on conflict (contact_id, topic_id) do update set status = 'subscribed', at = now();
  return true;
end;
$$;

-- p_email: { email, email_clean, email_class, first_name }. Returns { status: subscribed | already | pending, token?,
-- send?, contact_id, workspace_id, name, slug }. send is true only when a new confirm email should go out.
create or replace function public.newsletter_subscribe(p_slug text, p_email jsonb, p_source text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  nm text;
  ec text := lower(btrim(coalesce(p_email->>'email_clean', '')));
  up jsonb;
  cid uuid;
  tok text;
  base jsonb;
begin
  if p_source not in ('archive', 'embed', 'api') then raise exception 'Unknown source'; end if;
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  if p.topic_id is null then raise exception 'Newsletter not found'; end if;
  if ec = '' or length(ec) > 320 then raise exception 'Enter a valid email address'; end if;
  select name into nm from topics where id = p.topic_id;

  perform pg_advisory_xact_lock(hashtextextended('newsletter:' || p.topic_id::text || ':' || ec, 0));
  cid := (select id from contacts where workspace_id = p.workspace_id and email_clean = ec and deleted_at is null limit 1);
  if cid is null then
    up := contacts_upsert(p.workspace_id, 'form', jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'email', left(coalesce(p_email->>'email', ec), 320), 'email_clean', ec, 'email_class', case when p_email->>'email_class' in ('work', 'free', 'role', 'own', 'partner') then p_email->>'email_class' end,
      'first_name', nullif(left(btrim(coalesce(p_email->>'first_name', '')), 100), '')))));
    cid := (up->'ids'->>0)::uuid;
  end if;
  if cid is null then raise exception 'Enter a valid email address'; end if;
  base := jsonb_build_object('contact_id', cid, 'workspace_id', p.workspace_id, 'name', nm, 'slug', p.slug);

  if exists (select 1 from subscriptions where contact_id = cid and topic_id = p.topic_id and status = 'subscribed') then
    return base || jsonb_build_object('status', 'already');
  end if;
  if not p.double_opt_in then
    perform newsletter_join(p.topic_id, cid, p_source);
    return base || jsonb_build_object('status', 'subscribed');
  end if;

  -- Double opt-in: reuse a token from the last day, and send nothing more for it.
  select token into tok from newsletter_pending
  where topic_id = p.topic_id and contact_id = cid and confirmed_at is null and created_at > now() - interval '1 day'
  order by created_at desc limit 1;
  if tok is not null then
    return base || jsonb_build_object('status', 'pending', 'token', tok, 'send', false);
  end if;
  tok := left(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 40);
  insert into newsletter_pending (token, topic_id, workspace_id, contact_id, source) values (tok, p.topic_id, p.workspace_id, cid, p_source);
  return base || jsonb_build_object('status', 'pending', 'token', tok, 'send', true);
end;
$$;

-- What the confirm page shows before the click: the publication, and whether the token still works (7 days).
create or replace function public.newsletter_pending_read(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('slug', p.slug, 'name', t.name, 'logo_url', p.logo_url, 'archive_on', p.archive_on,
                            'confirmed', n.confirmed_at is not null, 'expired', n.created_at < now() - interval '7 days')
  from newsletter_pending n join publications p on p.topic_id = n.topic_id join topics t on t.id = n.topic_id
  where n.token = p_token;
$$;

-- The click: subscribes the person once. A second click finds it confirmed and changes nothing.
create or replace function public.newsletter_confirm(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n newsletter_pending;
begin
  select * into n from newsletter_pending where token = p_token for update;
  if n.token is null or n.created_at < now() - interval '7 days' then return jsonb_build_object('ok', false); end if;
  if n.confirmed_at is null then
    perform newsletter_join(n.topic_id, n.contact_id, n.source);
    update newsletter_pending set confirmed_at = now() where token = n.token;
  end if;
  return newsletter_pending_read(p_token) || jsonb_build_object('ok', true);
end;
$$;

-- The confirm email: one transactional message (no unsubscribe footer) to the person who signed up.
create or replace function public.newsletter_confirm_send(p_token text, p_subject text, p_html text, p_text text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  n newsletter_pending;
  eid uuid;
begin
  select * into n from newsletter_pending where token = p_token and confirmed_at is null;
  if n.token is null then raise exception 'Signup not found'; end if;
  eid := email_create(n.workspace_id, null, jsonb_build_object('kind', 'one_to_one', 'name', 'Confirm: ' || left(p_subject, 180),
                      'subject', left(p_subject, 300), 'preheader', '', 'html', p_html, 'text', p_text, 'links', '[]'::jsonb, 'marketing', false));
  perform email_queue(eid, array[n.contact_id]);
  return eid;
end;
$$;

revoke all on table public.newsletter_pending from public, anon, authenticated;
revoke execute on function public.newsletter_join(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.newsletter_subscribe(text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.newsletter_pending_read(text) from public, anon, authenticated;
revoke execute on function public.newsletter_confirm(text) from public, anon, authenticated;
revoke execute on function public.newsletter_confirm_send(text, text, text, text) from public, anon, authenticated;
grant execute on function public.newsletter_join(uuid, uuid, text) to service_role;
grant execute on function public.newsletter_subscribe(text, jsonb, text) to service_role;
grant execute on function public.newsletter_pending_read(text) to service_role;
grant execute on function public.newsletter_confirm(text) to service_role;
grant execute on function public.newsletter_confirm_send(text, text, text, text) to service_role;
