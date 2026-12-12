-- Newsletters v2, W2.3 (docs/newsletter-v2-plan.md): the preference page, /p/<token>, opened from "Manage what you
-- get" under every newsletter issue and from the unsubscribe page. The token is the message's signed unsubscribe
-- token, so it names one person in one workspace and nobody can make one up.
--   It lists the workspace's newsletters with on_preferences on, each with a switch, and "Unsubscribe from
--   everything". Opening it changes nothing (mail filters open links); only the page's POST saves.
--   Turning one off unsubscribes from that topic only, which takes the person off its list (178). Turning one on
--   subscribes them (source 'preferences'); if they had unsubscribed from everything, that unsubscribe is lifted,
--   since they asked from their own link. One-click unsubscribe (039, RFC 8058) is unchanged.
--   preference_settings: the page's headline, intro and logo, per workspace (owner only).

create table if not exists public.preference_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  headline text check (headline is null or length(headline) <= 120),
  intro text check (intro is null or length(intro) <= 500),
  logo_url text check (logo_url is null or (logo_url ~ '^https://' and length(logo_url) <= 1000)),
  updated_at timestamptz not null default now()
);
alter table public.preference_settings enable row level security;
drop policy if exists "members read" on public.preference_settings;
create policy "members read" on public.preference_settings for select using (is_member(workspace_id));
revoke all on public.preference_settings from anon;
revoke insert, update, delete on public.preference_settings from authenticated;

create or replace function public.preference_settings_save(p_ws uuid, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can change this'; end if;
  if length(coalesce(v->>'headline', '')) > 120 then raise exception 'Keep the headline under 120 characters'; end if;
  if length(coalesce(v->>'intro', '')) > 500 then raise exception 'Keep the intro under 500 characters'; end if;
  if nullif(v->>'logo_url', '') is not null and (v->>'logo_url' !~ '^https://' or length(v->>'logo_url') > 1000) then
    raise exception 'Use a logo address that starts with https://';
  end if;
  insert into preference_settings (workspace_id, headline, intro, logo_url)
  values (p_ws, nullif(btrim(coalesce(v->>'headline', '')), ''), nullif(btrim(coalesce(v->>'intro', '')), ''), nullif(v->>'logo_url', ''))
  on conflict (workspace_id) do update set headline = excluded.headline, intro = excluded.intro, logo_url = excluded.logo_url, updated_at = now();
end;
$$;

-- What the page shows: the workspace's words, the address (part hidden), and each newsletter with its state.
create or replace function public.preferences_read(p_message uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  m email_messages;
  c contacts;
  st preference_settings;
  em text;
begin
  select * into m from email_messages where id = p_message;
  if m.id is null or m.contact_id is null then return null; end if;
  select * into c from contacts where id = m.contact_id and deleted_at is null;
  if c.id is null then return null; end if;
  select * into st from preference_settings where workspace_id = m.workspace_id;
  em := lower(coalesce(c.email, m.to_email));
  return jsonb_build_object(
    'workspace', (select coalesce(nullif(s.from_name, ''), w.name) from workspaces w left join send_settings s on s.workspace_id = w.id where w.id = m.workspace_id),
    'headline', st.headline, 'intro', st.intro, 'logo_url', st.logo_url,
    'email', left(split_part(em, '@', 1), 2) || '•••@' || split_part(em, '@', 2),
    'all_off', exists (select 1 from suppressions x where x.workspace_id = m.workspace_id and x.email_clean = lower(coalesce(c.email_clean, m.to_email)) and x.reason = 'unsubscribed'),
    'newsletters', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.topic_id, 'name', t.name, 'description', p.description,
                                          'on', exists (select 1 from subscriptions s where s.contact_id = c.id and s.topic_id = p.topic_id and s.status = 'subscribed'))
                       order by p.created_at)
      from publications p join topics t on t.id = p.topic_id
      where p.workspace_id = m.workspace_id and p.on_preferences), '[]'::jsonb)
  );
end;
$$;

-- Save the page: p_on is the newsletters to get (any other listed one is turned off); p_all unsubscribes from
-- everything, as the unsubscribe page does.
create or replace function public.preferences_save(p_message uuid, p_on uuid[], p_all boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m email_messages;
  c contacts;
  p record;
  want boolean;
  had boolean;
  changed int := 0;
  any_on boolean := false;
  ec text;
begin
  select * into m from email_messages where id = p_message;
  if m.id is null or m.contact_id is null then return null; end if;
  select * into c from contacts where id = m.contact_id and deleted_at is null;
  if c.id is null then return null; end if;
  ec := lower(coalesce(c.email_clean, m.to_email));
  perform pg_advisory_xact_lock(hashtextextended('preferences:' || c.id::text, 0));

  if coalesce(p_all, false) then
    perform email_unsubscribe(m.id, 'all');
    update subscriptions set status = 'unsubscribed', at = now()
    where contact_id = c.id and status = 'subscribed' and topic_id in (select topic_id from publications where workspace_id = m.workspace_id);
    return jsonb_build_object('all', true);
  end if;

  for p in select pb.topic_id from publications pb where pb.workspace_id = m.workspace_id and pb.on_preferences loop
    want := p.topic_id = any(coalesce(p_on, '{}'));
    any_on := any_on or want;
    had := exists (select 1 from subscriptions s where s.contact_id = c.id and s.topic_id = p.topic_id and s.status = 'subscribed');
    if want and not had then
      perform newsletter_join(p.topic_id, c.id, 'preferences');
      changed := changed + 1;
    elsif had and not want then
      insert into subscriptions (workspace_id, contact_id, topic_id, status) values (m.workspace_id, c.id, p.topic_id, 'unsubscribed')
      on conflict (contact_id, topic_id) do update set status = 'unsubscribed', at = now();
      changed := changed + 1;
    end if;
  end loop;
  -- Asking for a newsletter from their own link lifts an earlier "unsubscribe from everything".
  if any_on then
    delete from suppressions where workspace_id = m.workspace_id and email_clean = ec and reason = 'unsubscribed';
  end if;
  return jsonb_build_object('all', false, 'changed', changed);
end;
$$;

revoke execute on function public.preference_settings_save(uuid, jsonb) from public, anon;
revoke execute on function public.preferences_read(uuid) from public, anon, authenticated;
revoke execute on function public.preferences_save(uuid, uuid[], boolean) from public, anon, authenticated;
grant execute on function public.preference_settings_save(uuid, jsonb) to authenticated, service_role;
grant execute on function public.preferences_read(uuid) to service_role;
grant execute on function public.preferences_save(uuid, uuid[], boolean) to service_role;
