-- Newsletters v3, part S1 (docs/newsletter-v3-plan.md): paid subscriptions on the team's own Stripe account.
--   publication_plans: the prices (monthly, yearly, founding) and the Stripe prices made for them on the team's
--   connected account (057 payment_accounts). paid_subscriptions: one row per reader and newsletter, kept by the Stripe
--   webhook (or a free month from the team). A "<name> paid" list follows who pays now, so a paid-only post sends to it.
--   paid_events: each payment, for revenue numbers.

alter table public.publications add column if not exists paid_list_id uuid references public.lists (id) on delete set null;

create table if not exists public.publication_plans (
  topic_id uuid primary key references public.publications (topic_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  paid_on boolean not null default false,
  currency text not null default 'usd' check (currency ~ '^[a-z]{3}$'),
  monthly_cents int check (monthly_cents is null or monthly_cents between 100 and 100000),
  yearly_cents int check (yearly_cents is null or yearly_cents between 100 and 1000000),
  founding_cents int check (founding_cents is null or founding_cents between 100 and 1000000),
  stripe_account text,
  stripe_product text,
  stripe_monthly text,
  stripe_yearly text,
  stripe_founding text,
  updated_at timestamptz not null default now()
);
alter table public.publication_plans enable row level security;
drop policy if exists "members read" on public.publication_plans;
create policy "members read" on public.publication_plans for select using (is_member(workspace_id));
revoke all on public.publication_plans from anon;
revoke insert, update, delete on public.publication_plans from authenticated;

create table if not exists public.paid_subscriptions (
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  plan text not null check (plan in ('monthly', 'yearly', 'founding', 'gift')),
  status text not null check (status in ('active', 'trialing', 'past_due', 'canceled', 'unpaid', 'incomplete')),
  amount_cents int not null default 0 check (amount_cents >= 0),
  stripe_subscription text,
  stripe_customer text,
  current_period_end timestamptz,
  started_at timestamptz not null default now(),
  canceled_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (topic_id, contact_id)
);
create index if not exists paid_subscriptions_stripe on public.paid_subscriptions (stripe_subscription) where stripe_subscription is not null;
alter table public.paid_subscriptions enable row level security;
drop policy if exists "members read" on public.paid_subscriptions;
create policy "members read" on public.paid_subscriptions for select using (is_member(workspace_id));
revoke all on public.paid_subscriptions from anon;
revoke insert, update, delete on public.paid_subscriptions from authenticated;

create table if not exists public.paid_events (
  stripe_id text primary key,
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  amount_cents int not null,
  currency text not null,
  at timestamptz not null default now()
);
create index if not exists paid_events_topic on public.paid_events (topic_id, at);
alter table public.paid_events enable row level security;
drop policy if exists "members read" on public.paid_events;
create policy "members read" on public.paid_events for select using (is_member(workspace_id));
revoke all on public.paid_events from anon;
revoke insert, update, delete on public.paid_events from authenticated;

-- Who pays now (191's reader_paid reads the same rule).
create or replace function public.paid_now(s paid_subscriptions) returns boolean
language sql stable as $$
  select s.status in ('active', 'trialing', 'past_due') and (s.current_period_end is null or s.current_period_end > now());
$$;

-- The paid list: made with the plans, then refreshed before each paid-only send and on every change.
create or replace function public.paid_list_ensure(p_topic uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  nm text;
  lname text;
  n int := 1;
  lid uuid;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null then raise exception 'Newsletter not found'; end if;
  if p.paid_list_id is not null and exists (select 1 from lists where id = p.paid_list_id) then return p.paid_list_id; end if;
  select name into nm from topics where id = p_topic;
  lname := left(nm, 68) || ' paid';
  while exists (select 1 from lists where workspace_id = p.workspace_id and lower(name) = lower(lname)) loop
    n := n + 1;
    lname := left(nm, 64) || ' paid ' || n;
  end loop;
  insert into lists (workspace_id, name, created_by) values (p.workspace_id, lname, auth.uid()) returning id into lid;
  update publications set paid_list_id = lid where topic_id = p_topic;
  return lid;
end;
$$;

create or replace function public.paid_list_refresh(p_topic uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  lid uuid := paid_list_ensure(p_topic);
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  delete from list_members m where m.list_id = lid
    and not exists (select 1 from paid_subscriptions s where s.topic_id = p_topic and s.contact_id = m.contact_id and paid_now(s));
  insert into list_members (list_id, contact_id, workspace_id)
  select lid, s.contact_id, ws from paid_subscriptions s where s.topic_id = p_topic and paid_now(s)
  on conflict (list_id, contact_id) do nothing;
  return lid;
end;
$$;

create or replace function public.paid_subscriptions_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform paid_list_refresh(new.topic_id);
  return new;
end;
$$;
drop trigger if exists paid_subscriptions_list on public.paid_subscriptions;
create trigger paid_subscriptions_list after insert or update on public.paid_subscriptions
for each row execute function public.paid_subscriptions_sync();

-- Prices: paid on or off, currency and amounts in cents. Owner. Stripe prices are made by the API afterwards.
create or replace function public.publication_plans_save(p_topic uuid, p_values jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  v jsonb := coalesce(p_values, '{}');
  r publication_plans;
  old publication_plans;
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(ws) then raise exception 'Only the workspace owner can change paid plans'; end if;
  if v ? 'currency' and coalesce(v->>'currency', '') !~ '^[a-z]{3}$' then raise exception 'Pick a currency'; end if;
  select * into old from publication_plans where topic_id = p_topic;
  insert into publication_plans (topic_id, workspace_id) values (p_topic, ws) on conflict (topic_id) do nothing;
  begin
    update publication_plans set
      paid_on = coalesce((v->>'paid_on')::boolean, paid_on),
      currency = coalesce(v->>'currency', currency),
      monthly_cents = case when v ? 'monthly_cents' then (v->>'monthly_cents')::int else monthly_cents end,
      yearly_cents = case when v ? 'yearly_cents' then (v->>'yearly_cents')::int else yearly_cents end,
      founding_cents = case when v ? 'founding_cents' then (v->>'founding_cents')::int else founding_cents end,
      updated_at = now()
    where topic_id = p_topic returning * into r;
  exception when check_violation then
    raise exception 'Prices go from 1 to 1,000 a month and up to 10,000 a year';
  end;
  -- A changed amount or currency needs a new Stripe price.
  update publication_plans set
    stripe_monthly = case when old.monthly_cents is distinct from r.monthly_cents or old.currency is distinct from r.currency then null else stripe_monthly end,
    stripe_yearly = case when old.yearly_cents is distinct from r.yearly_cents or old.currency is distinct from r.currency then null else stripe_yearly end,
    stripe_founding = case when old.founding_cents is distinct from r.founding_cents or old.currency is distinct from r.currency then null else stripe_founding end
  where topic_id = p_topic returning * into r;
  if r.paid_on then
    if r.monthly_cents is null and r.yearly_cents is null then raise exception 'Set a monthly or yearly price'; end if;
    perform paid_list_ensure(p_topic);
  end if;
  return to_jsonb(r) - 'stripe_account';
end;
$$;

-- Stripe prices made on the connected account. Service only (the API).
create or replace function public.publication_plans_stripe(p_topic uuid, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
begin
  update publication_plans set
    stripe_account = coalesce(v->>'account', stripe_account),
    stripe_product = coalesce(v->>'product', stripe_product),
    stripe_monthly = case when v ? 'monthly' then v->>'monthly' else stripe_monthly end,
    stripe_yearly = case when v ? 'yearly' then v->>'yearly' else stripe_yearly end,
    stripe_founding = case when v ? 'founding' then v->>'founding' else stripe_founding end,
    updated_at = now()
  where topic_id = p_topic;
end;
$$;

-- The Grow page's paid card. Members.
create or replace function public.publication_paid_read(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  pl publication_plans;
  subs int;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  select * into pl from publication_plans where topic_id = p_topic;
  subs := (select count(*) from subscriptions where topic_id = p_topic and status = 'subscribed');
  return jsonb_build_object(
    'stripe', (select jsonb_build_object('connected', true, 'ready', ready) from payment_accounts where workspace_id = p.workspace_id),
    'plans', case when pl.topic_id is null then null else to_jsonb(pl) - 'stripe_account' end,
    'paid', (select count(*) from paid_subscriptions s where s.topic_id = p_topic and paid_now(s)),
    'monthly_cents', coalesce((
      select sum(case s.plan when 'monthly' then s.amount_cents when 'yearly' then s.amount_cents / 12 when 'founding' then s.amount_cents / 12 else 0 end)
      from paid_subscriptions s where s.topic_id = p_topic and paid_now(s)), 0),
    'subscribers', subs
  );
end;
$$;

-- What the upgrade page needs: the plans, the account and whether the reader pays already. Service only.
create or replace function public.paid_checkout_info(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('topic_id', p.topic_id, 'workspace_id', p.workspace_id, 'slug', p.slug, 'name', t.name, 'logo_url', p.logo_url,
           'account', (select stripe_account from payment_accounts a where a.workspace_id = p.workspace_id and a.ready),
           'plans', case when pl.paid_on then to_jsonb(pl) - 'stripe_account' end)
  from publications p join topics t on t.id = p.topic_id left join publication_plans pl on pl.topic_id = p.topic_id
  where p.slug = lower(btrim(coalesce(p_slug, '')));
$$;

-- A Stripe subscription changed (the webhook, after it fetched the event from Stripe). p_values: topic_id,
-- contact_id, plan, status, amount_cents, stripe_subscription, stripe_customer, current_period_end, canceled_at.
-- The account must be the newsletter's workspace's own. Service only.
create or replace function public.paid_apply(p_account text, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  t uuid := (v->>'topic_id')::uuid;
  c uuid := (v->>'contact_id')::uuid;
  ws uuid := (select workspace_id from publications where topic_id = t);
begin
  if ws is null or not exists (select 1 from payment_accounts where workspace_id = ws and stripe_account = p_account) then raise exception 'Account does not match'; end if;
  if not exists (select 1 from contacts where id = c and workspace_id = ws) then raise exception 'Reader not found'; end if;
  insert into paid_subscriptions (topic_id, contact_id, workspace_id, plan, status, amount_cents, stripe_subscription, stripe_customer, current_period_end, canceled_at)
  values (t, c, ws, v->>'plan', v->>'status', coalesce((v->>'amount_cents')::int, 0), v->>'stripe_subscription', v->>'stripe_customer',
          (v->>'current_period_end')::timestamptz, (v->>'canceled_at')::timestamptz)
  on conflict (topic_id, contact_id) do update set
    plan = excluded.plan, status = excluded.status, amount_cents = excluded.amount_cents,
    stripe_subscription = coalesce(excluded.stripe_subscription, paid_subscriptions.stripe_subscription),
    stripe_customer = coalesce(excluded.stripe_customer, paid_subscriptions.stripe_customer),
    current_period_end = excluded.current_period_end, canceled_at = excluded.canceled_at, updated_at = now()
  -- A gift doesn't end a paying subscription, and an older Stripe subscription doesn't overwrite a newer one.
  where paid_subscriptions.plan = 'gift' or paid_subscriptions.stripe_subscription is null
     or paid_subscriptions.stripe_subscription = excluded.stripe_subscription or not paid_now(paid_subscriptions);
  -- A paying reader is subscribed.
  perform newsletter_join(t, c, 'paid');
end;
$$;

-- One payment, once (by Stripe's id). Service only.
create or replace function public.paid_event_add(p_account text, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  t uuid := (v->>'topic_id')::uuid;
  ws uuid := (select workspace_id from publications where topic_id = t);
begin
  if ws is null or not exists (select 1 from payment_accounts where workspace_id = ws and stripe_account = p_account) then raise exception 'Account does not match'; end if;
  insert into paid_events (stripe_id, topic_id, contact_id, workspace_id, amount_cents, currency, at)
  values (v->>'stripe_id', t, (select id from contacts where id = (v->>'contact_id')::uuid and workspace_id = ws), ws,
          coalesce((v->>'amount_cents')::int, 0), coalesce(v->>'currency', 'usd'), coalesce((v->>'at')::timestamptz, now()))
  on conflict (stripe_id) do nothing;
end;
$$;

-- The team gives a reader free months of paid (a referral reward, a thank-you). Members.
create or replace function public.paid_gift(p_topic uuid, p_contact uuid, p_days int) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  d int := least(greatest(coalesce(p_days, 30), 1), 366);
  cur paid_subscriptions;
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  if not exists (select 1 from subscriptions where topic_id = p_topic and contact_id = p_contact) then raise exception 'Reader not found'; end if;
  select * into cur from paid_subscriptions where topic_id = p_topic and contact_id = p_contact;
  if cur.topic_id is not null and cur.plan <> 'gift' and paid_now(cur) then raise exception 'This reader pays already'; end if;
  insert into paid_subscriptions (topic_id, contact_id, workspace_id, plan, status, amount_cents, current_period_end)
  values (p_topic, p_contact, ws, 'gift', 'active', 0, now() + make_interval(days => d))
  on conflict (topic_id, contact_id) do update set plan = 'gift', status = 'active', amount_cents = 0,
    current_period_end = greatest(coalesce(paid_subscriptions.current_period_end, now()), now()) + make_interval(days => d), canceled_at = null, updated_at = now();
end;
$$;

-- 191's reader_paid, now that the table exists.
create or replace function public.reader_paid(p_topic uuid, p_contact uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from paid_subscriptions s where s.topic_id = p_topic and s.contact_id = p_contact and paid_now(s));
$$;

revoke execute on function public.paid_list_ensure(uuid) from public, anon, authenticated;
revoke execute on function public.paid_list_refresh(uuid) from public, anon, authenticated;
revoke execute on function public.publication_plans_save(uuid, jsonb) from public, anon;
revoke execute on function public.publication_plans_stripe(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.publication_paid_read(uuid) from public, anon;
revoke execute on function public.paid_checkout_info(text) from public, anon, authenticated;
revoke execute on function public.paid_apply(text, jsonb) from public, anon, authenticated;
revoke execute on function public.paid_event_add(text, jsonb) from public, anon, authenticated;
revoke execute on function public.paid_gift(uuid, uuid, int) from public, anon;
revoke execute on function public.reader_paid(uuid, uuid) from public, anon, authenticated;
grant execute on function public.paid_list_ensure(uuid) to service_role;
grant execute on function public.paid_list_refresh(uuid) to service_role;
grant execute on function public.publication_plans_save(uuid, jsonb) to authenticated, service_role;
grant execute on function public.publication_plans_stripe(uuid, jsonb) to service_role;
grant execute on function public.publication_paid_read(uuid) to authenticated, service_role;
grant execute on function public.paid_checkout_info(text) to service_role;
grant execute on function public.paid_apply(text, jsonb) to service_role;
grant execute on function public.paid_event_add(text, jsonb) to service_role;
grant execute on function public.paid_gift(uuid, uuid, int) to authenticated, service_role;
grant execute on function public.reader_paid(uuid, uuid) to service_role;
