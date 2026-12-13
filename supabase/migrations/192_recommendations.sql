-- Newsletters v3, part S1 (docs/newsletter-v3-plan.md): recommendations between newsletters.
--   A newsletter recommends others (in any workspace) that let themselves be recommended and have a public site.
--   Readers who just subscribed see them on the after-signup page and join any in one click; that join's source is
--   'recommendation' and via_topic names the newsletter that recommended it, so both sides can count what it brought.

alter table public.publications add column if not exists recommendable boolean not null default true;

create table if not exists public.publication_recommendations (
  from_topic uuid not null references public.publications (topic_id) on delete cascade,
  to_topic uuid not null references public.publications (topic_id) on delete cascade,
  at timestamptz not null default now(),
  primary key (from_topic, to_topic),
  check (from_topic <> to_topic)
);
create index if not exists publication_recommendations_to on public.publication_recommendations (to_topic);
alter table public.publication_recommendations enable row level security;
revoke all on public.publication_recommendations from anon, authenticated;

-- Newsletters anyone can recommend: public site on, recommendable, matching p_q. Name, address, description, logo and
-- a rough reader count, nothing else.
create or replace function public.publication_directory(p_q text, p_skip uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'name'), '[]'::jsonb) from (
    select jsonb_build_object('topic_id', p.topic_id, 'slug', p.slug, 'name', t.name, 'description', p.description, 'logo_url', p.logo_url,
             'readers', (select count(*) from subscriptions s where s.topic_id = p.topic_id and s.status = 'subscribed')) x
    from publications p join topics t on t.id = p.topic_id
    where p.archive_on and p.recommendable and p.topic_id is distinct from p_skip
      and (coalesce(btrim(p_q), '') = '' or t.name ilike '%' || replace(replace(btrim(p_q), '%', ''), '_', '') || '%' or p.slug ilike '%' || replace(replace(btrim(p_q), '%', ''), '_', '') || '%')
    order by t.name
    limit 30
  ) y;
$$;

-- Turn a recommendation on or off. Members of the recommending newsletter. Up to 12.
create or replace function public.publication_recommend(p_topic uuid, p_to uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  if p_on then
    if not exists (select 1 from publications where topic_id = p_to and archive_on and recommendable) then raise exception 'That newsletter can''t be recommended'; end if;
    if p_to = p_topic then raise exception 'Pick another newsletter'; end if;
    if (select count(*) from publication_recommendations where from_topic = p_topic) >= 12 then raise exception 'Up to 12 recommendations'; end if;
    insert into publication_recommendations (from_topic, to_topic) values (p_topic, p_to) on conflict do nothing;
  else
    delete from publication_recommendations where from_topic = p_topic and to_topic = p_to;
  end if;
end;
$$;

-- Both sides, for the Grow page: the ones you recommend (and how many readers each sent you), and the ones that
-- recommend you (and how many readers you sent them). Counts only: no reader leaves its workspace here.
create or replace function public.publication_recommendations_read(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'recommendable', (select recommendable from publications where topic_id = p_topic),
    'mine', coalesce((
      select jsonb_agg(jsonb_build_object('topic_id', p.topic_id, 'slug', p.slug, 'name', t.name, 'description', p.description, 'logo_url', p.logo_url,
               'on', p.archive_on and p.recommendable,
               'sent_you', (select count(*) from subscription_events e where e.topic_id = p_topic and e.via_topic = p.topic_id and e.kind = 'joined'),
               'you_sent', (select count(*) from subscription_events e where e.topic_id = p.topic_id and e.via_topic = p_topic and e.kind = 'joined'),
               'recommends_you', exists (select 1 from publication_recommendations b where b.from_topic = p.topic_id and b.to_topic = p_topic)) order by r.at)
      from publication_recommendations r join publications p on p.topic_id = r.to_topic join topics t on t.id = p.topic_id
      where r.from_topic = p_topic
    ), '[]'::jsonb),
    'theirs', coalesce((
      select jsonb_agg(jsonb_build_object('topic_id', p.topic_id, 'slug', p.slug, 'name', t.name, 'logo_url', p.logo_url,
               'sent_you', (select count(*) from subscription_events e where e.topic_id = p_topic and e.via_topic = p.topic_id and e.kind = 'joined'),
               'you_recommend', exists (select 1 from publication_recommendations b where b.from_topic = p_topic and b.to_topic = p.topic_id)) order by r.at)
      from publication_recommendations r join publications p on p.topic_id = r.from_topic join topics t on t.id = p.topic_id
      where r.to_topic = p_topic
    ), '[]'::jsonb)
  );
end;
$$;

-- What the after-signup page offers: the newsletters this one recommends that still allow it, without the ones the
-- reader (by email) already gets. Service only.
create or replace function public.newsletter_recommended(p_slug text, p_email_clean text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('topic_id', p.topic_id, 'slug', p.slug, 'name', t.name, 'description', p.description, 'logo_url', p.logo_url,
           'readers', (select count(*) from subscriptions s where s.topic_id = p.topic_id and s.status = 'subscribed')) order by r.at), '[]'::jsonb)
  from publications f join publication_recommendations r on r.from_topic = f.topic_id
  join publications p on p.topic_id = r.to_topic join topics t on t.id = p.topic_id
  where f.slug = lower(btrim(coalesce(p_slug, ''))) and p.archive_on and p.recommendable
    and not exists (select 1 from subscriptions s join contacts c on c.id = s.contact_id
                    where s.topic_id = p.topic_id and s.status = 'subscribed' and c.email_clean = lower(btrim(coalesce(p_email_clean, ''))));
$$;

-- The email of a signed-in reader, for joining recommended newsletters (the person asked, on the page). Service only.
create or replace function public.reader_email(p_slug text, p_session text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := reader_read(p_slug, p_session);
begin
  if r is null then return null; end if;
  return (select jsonb_build_object('email', c.email, 'email_clean', c.email_clean, 'email_class', c.email_class, 'first_name', c.first_name, 'contact_id', c.id)
          from contacts c where c.id = (r->>'contact_id')::uuid);
end;
$$;

revoke execute on function public.publication_directory(text, uuid) from public, anon;
revoke execute on function public.publication_recommend(uuid, uuid, boolean) from public, anon;
revoke execute on function public.publication_recommendations_read(uuid) from public, anon;
revoke execute on function public.newsletter_recommended(text, text) from public, anon, authenticated;
revoke execute on function public.reader_email(text, text) from public, anon, authenticated;
grant execute on function public.publication_directory(text, uuid) to authenticated, service_role;
grant execute on function public.publication_recommend(uuid, uuid, boolean) to authenticated, service_role;
grant execute on function public.publication_recommendations_read(uuid) to authenticated, service_role;
grant execute on function public.newsletter_recommended(text, text) to service_role;
grant execute on function public.reader_email(text, text) to service_role;
