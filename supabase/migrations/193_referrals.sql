-- Newsletters v3, part S1 (docs/newsletter-v3-plan.md): reader referrals.
--   Each subscriber gets a referral code for a newsletter. A signup through /n/<slug>/r/<code> carries the code; the
--   join records its referrer (191). A referrer reaching a step (1, 3 and 10 friends by default) earns that step's
--   reward once; the team marks it given. A friend counts once, however often they leave and come back.

alter table public.publications add column if not exists referrals_on boolean not null default false;
alter table public.publications add column if not exists referral_steps jsonb not null
  default '[{"n":1,"reward":"A thank-you note"},{"n":3,"reward":"A shout-out in the next post"},{"n":10,"reward":"A free month of paid"}]'::jsonb
  check (jsonb_typeof(referral_steps) = 'array' and jsonb_array_length(referral_steps) <= 5 and length(referral_steps::text) <= 2000);

create table if not exists public.referral_codes (
  code text primary key check (code ~ '^[a-z0-9]{8}$'),
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (topic_id, contact_id)
);
alter table public.referral_codes enable row level security;
drop policy if exists "members read" on public.referral_codes;
create policy "members read" on public.referral_codes for select using (is_member(workspace_id));
revoke all on public.referral_codes from anon;
revoke insert, update, delete on public.referral_codes from authenticated;

create table if not exists public.referral_rewards (
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  step int not null check (step between 1 and 100000),
  reward text not null default '' check (length(reward) <= 120),
  earned_at timestamptz not null default now(),
  given_at timestamptz,
  primary key (topic_id, contact_id, step)
);
alter table public.referral_rewards enable row level security;
drop policy if exists "members read" on public.referral_rewards;
create policy "members read" on public.referral_rewards for select using (is_member(workspace_id));
revoke all on public.referral_rewards from anon;
revoke insert, update, delete on public.referral_rewards from authenticated;

-- A subscriber's code, made the first time it's asked for. Service only (the public pages and the share link).
create or replace function public.referral_code_for(p_topic uuid, p_contact uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  c text;
  ws uuid := (select workspace_id from topics where id = p_topic);
begin
  select code into c from referral_codes where topic_id = p_topic and contact_id = p_contact;
  if c is not null then return c; end if;
  if ws is null or not exists (select 1 from contacts where id = p_contact and workspace_id = ws) then raise exception 'Reader not found'; end if;
  loop
    c := left(md5(gen_random_uuid()::text), 8);
    begin
      insert into referral_codes (code, topic_id, contact_id, workspace_id) values (c, p_topic, p_contact, ws)
      on conflict (topic_id, contact_id) do nothing;
      exit;
    exception when unique_violation then
      -- Another code took that text: try again.
    end;
  end loop;
  return (select code from referral_codes where topic_id = p_topic and contact_id = p_contact);
end;
$$;

-- The referrer behind a code on a publication, or null.
create or replace function public.referral_referrer(p_slug text, p_code text) returns uuid
language sql stable security definer set search_path = public as $$
  select r.contact_id from referral_codes r join publications p on p.topic_id = r.topic_id
  where p.slug = lower(btrim(coalesce(p_slug, ''))) and r.code = lower(btrim(coalesce(p_code, '')));
$$;

-- When a friend joins through a referral: the referrer earns each step they've reached, once.
create or replace function public.referral_earn() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  total int;
  s jsonb;
begin
  if new.kind <> 'joined' or new.referrer is null then return new; end if;
  select * into p from publications where topic_id = new.topic_id;
  if p.topic_id is null or not p.referrals_on then return new; end if;
  select count(distinct contact_id) into total from subscription_events
  where topic_id = new.topic_id and referrer = new.referrer and kind = 'joined';
  for s in select * from jsonb_array_elements(p.referral_steps) loop
    if (s->>'n') ~ '^[0-9]+$' and (s->>'n')::int between 1 and 100000 and total >= (s->>'n')::int then
      insert into referral_rewards (topic_id, contact_id, workspace_id, step, reward)
      values (new.topic_id, new.referrer, new.workspace_id, (s->>'n')::int, left(coalesce(s->>'reward', ''), 120))
      on conflict do nothing;
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists subscription_events_referral on public.subscription_events;
create trigger subscription_events_referral after insert on public.subscription_events
for each row execute function public.referral_earn();

-- Referral settings: on or off, and the steps ([{ n, reward }], up to 5). Owner.
create or replace function public.publication_referrals_save(p_topic uuid, p_on boolean, p_steps jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  s jsonb;
  clean jsonb := '[]'::jsonb;
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(ws) then raise exception 'Only the workspace owner can change newsletters'; end if;
  if p_steps is not null then
    if jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) > 5 then raise exception 'Up to 5 steps'; end if;
    for s in select * from jsonb_array_elements(p_steps) loop
      if coalesce(s->>'n', '') !~ '^[0-9]{1,5}$' or (s->>'n')::int < 1 then raise exception 'Each step needs a number of friends'; end if;
      if btrim(coalesce(s->>'reward', '')) = '' or length(s->>'reward') > 120 then raise exception 'Name each reward, under 120 characters'; end if;
      clean := clean || jsonb_build_array(jsonb_build_object('n', (s->>'n')::int, 'reward', btrim(s->>'reward')));
    end loop;
    select coalesce(jsonb_agg(x order by (x->>'n')::int), '[]'::jsonb) into clean from jsonb_array_elements(clean) x;
  end if;
  update publications set referrals_on = coalesce(p_on, referrals_on), referral_steps = coalesce(clean, referral_steps)
  where topic_id = p_topic and (p_steps is not null or p_on is not null);
end;
$$;

-- The Grow page's referral card: settings, totals, top referrers and rewards earned. Members.
create or replace function public.publication_referrals_read(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'on', p.referrals_on, 'steps', p.referral_steps,
    'referrers', (select count(distinct referrer) from subscription_events where topic_id = p_topic and referrer is not null and kind = 'joined'),
    'joined', (select count(distinct contact_id) from subscription_events where topic_id = p_topic and referrer is not null and kind = 'joined'),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('contact_id', x.referrer, 'n', x.n, 'email', c.email,
               'name', nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) order by x.n desc)
      from (select referrer, count(distinct contact_id) n from subscription_events
            where topic_id = p_topic and referrer is not null and kind = 'joined' group by referrer order by 2 desc limit 5) x
      join contacts c on c.id = x.referrer
    ), '[]'::jsonb),
    'rewards', coalesce((
      select jsonb_agg(jsonb_build_object('contact_id', r.contact_id, 'step', r.step, 'reward', r.reward, 'earned_at', r.earned_at, 'given_at', r.given_at,
               'email', c.email, 'name', nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), '')) order by r.given_at nulls first, r.earned_at desc)
      from (select * from referral_rewards where topic_id = p_topic order by given_at nulls first, earned_at desc limit 50) r
      join contacts c on c.id = r.contact_id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.referral_reward_given(p_topic uuid, p_contact uuid, p_step int, p_given boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  update referral_rewards set given_at = case when p_given then coalesce(given_at, now()) end
  where topic_id = p_topic and contact_id = p_contact and step = p_step;
end;
$$;

-- A share link from an issue (the message's signed token, read by the web app): the referral code for its reader.
create or replace function public.referral_code_for_message(p_message uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m email_messages;
  t uuid;
  s text;
begin
  select * into m from email_messages where id = p_message;
  if m.id is null or m.contact_id is null then return null; end if;
  select topic_id into t from emails where id = m.email_id;
  select slug into s from publications where topic_id = t;
  if s is null then return null; end if;
  return jsonb_build_object('slug', s, 'code', referral_code_for(t, m.contact_id), 'topic_id', t, 'contact_id', m.contact_id, 'email_id', m.email_id);
end;
$$;

revoke execute on function public.referral_code_for(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.referral_referrer(text, text) from public, anon, authenticated;
revoke execute on function public.publication_referrals_save(uuid, boolean, jsonb) from public, anon;
revoke execute on function public.publication_referrals_read(uuid) from public, anon;
revoke execute on function public.referral_reward_given(uuid, uuid, int, boolean) from public, anon;
revoke execute on function public.referral_code_for_message(uuid) from public, anon, authenticated;
grant execute on function public.referral_code_for(uuid, uuid) to service_role;
grant execute on function public.referral_referrer(text, text) to service_role;
grant execute on function public.publication_referrals_save(uuid, boolean, jsonb) to authenticated, service_role;
grant execute on function public.publication_referrals_read(uuid) to authenticated, service_role;
grant execute on function public.referral_reward_given(uuid, uuid, int, boolean) to authenticated, service_role;
grant execute on function public.referral_code_for_message(uuid) to service_role;
