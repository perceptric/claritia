-- Package pricing (docs/pricing.md, December 2026): flat plans sold by email volume, with Forms and Social on every
-- plan and every teammate free. Replaces per-seat pricing (120, 122).
--
--   plans        trial (30 days, no card), growth, pro, scale. Old ids map over: free → trial, starter → growth,
--                team and pro → pro, business → scale (plan_norm). Enterprise is a deal, billed as Scale.
--   trial        30 days from trial_ends_at, or the workspace's creation when no billing row says otherwise. The
--                trial's emails, AI credits and submissions count over the whole 30 days (plan_carry adds the
--                earlier month). When it ends: sending waits, Tia stops, forms keep saving every answer (hidden until
--                a plan is picked), and new social posts stop (the app checks plan_open).
--   email packs  packs and extra_sends on workspace_billing: emails a month bought on top of a paid plan.
--   social       plan_socials: the social accounts a plan may connect.

alter table public.workspace_billing drop constraint if exists workspace_billing_plan_check;
update public.workspace_billing set plan = case plan when 'free' then 'trial' when 'starter' then 'growth' when 'team' then 'pro' when 'business' then 'scale' else plan end;
alter table public.workspace_billing alter column plan set default 'trial';
alter table public.workspace_billing add constraint workspace_billing_plan_check check (plan in ('trial', 'growth', 'pro', 'scale'));
alter table public.workspace_billing add column if not exists trial_ends_at timestamptz;
alter table public.workspace_billing add column if not exists extra_sends int not null default 0 check (extra_sends >= 0);
-- How many of each email pack ("10k", "50k", "100k"), as Stripe has them; extra_sends is their total.
alter table public.workspace_billing add column if not exists packs jsonb not null default '{}'::jsonb;
-- Teams on the old Free plan get a full 30-day trial from today.
update public.workspace_billing set trial_ends_at = now() + interval '30 days' where plan = 'trial' and trial_ends_at is null;
insert into public.workspace_billing (workspace_id, plan, trial_ends_at)
  select w.id, 'trial', now() + interval '30 days' from public.workspaces w
  where not exists (select 1 from public.workspace_billing b where b.workspace_id = w.id) and w.created_at < now() - interval '30 days'
  on conflict (workspace_id) do nothing;

-- Plans ---------------------------------------------------------------------------------------------------------------

create or replace function public.plan_norm(p_plan text) returns text
language sql immutable set search_path = public as $$
  select case p_plan when 'starter' then 'growth' when 'growth' then 'growth' when 'team' then 'pro' when 'pro' then 'pro'
    when 'business' then 'scale' when 'scale' then 'scale' else 'trial' end;
$$;

-- An old id written by older code or a test is saved as its new plan.
create or replace function public.workspace_billing_norm() returns trigger
language plpgsql set search_path = public as $$
begin
  NEW.plan := plan_norm(NEW.plan);
  return NEW;
end;
$$;
drop trigger if exists workspace_billing_norm on public.workspace_billing;
create trigger workspace_billing_norm before insert or update of plan on public.workspace_billing
  for each row execute function public.workspace_billing_norm();

-- The testing product's limits (120) under the new ids.
create or replace function public.plan_limits(p_plan text, out projects int, out minutes int, out credits int)
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'trial' then 1 when 'growth' then 3 else null end,
         case plan_norm(p_plan) when 'trial' then 300 when 'growth' then 2000 when 'pro' then 10000 else null end,
         case plan_norm(p_plan) when 'trial' then 200 when 'growth' then 2000 when 'pro' then 10000 else null end;
$$;

create or replace function public.workspace_plan(p_ws uuid) returns text
language sql stable security definer set search_path = public as $$
  select plan_norm((select plan from workspace_billing where workspace_id = p_ws));
$$;

-- When the trial ends: the billing row's date, else 30 days after the workspace was made.
create or replace function public.plan_trial_end(p_ws uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce((select trial_ends_at from workspace_billing where workspace_id = p_ws),
                  (select created_at + interval '30 days' from workspaces where id = p_ws), now() + interval '30 days');
$$;

-- Whether the workspace may send, use Tia and post: a paid plan, or a trial that hasn't ended.
create or replace function public.plan_open(p_ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select workspace_plan(p_ws) <> 'trial' or now() < plan_trial_end(p_ws);
$$;

create or replace function public.plan_caps(p_plan text, out submissions int, out ai_credits int, out calendars int, out meeting_types int)
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'growth' then 2000 when 'pro' then 10000 when 'scale' then null else 250 end,
         case plan_norm(p_plan) when 'growth' then 1000 when 'pro' then 5000 when 'scale' then 15000 else 100 end,
         -- Calendars and meeting types went with Scheduling (224); kept as they were for its unused checks.
         case plan_norm(p_plan) when 'trial' then 1 else 6 end,
         case plan_norm(p_plan) when 'trial' then 1 else null end;
$$;

create or replace function public.plan_sends(p_plan text) returns int
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'growth' then 10000 when 'pro' then 50000 when 'scale' then 200000 else 1000 end;
$$;

create or replace function public.plan_socials(p_plan text) returns int
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'growth' then 5 when 'pro' then 15 when 'scale' then 50 else 3 end;
$$;

create or replace function public.plan_rank(p_plan text) returns int
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'growth' then 1 when 'pro' then 2 when 'scale' then 3 else 0 end;
$$;

-- The API's rate by plan (199), under the new ids.
create or replace function public.api_rate_plan(p_plan text, out per_s int, out burst int)
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'growth' then 2 when 'pro' then 10 when 'scale' then 30 else 1 end,
         case plan_norm(p_plan) when 'pro' then 5 when 'scale' then 10 else 3 end;
$$;

-- What a trial used in the months before this one, so its limits cover the whole 30 days. Zero on a paid plan.
create or replace function public.plan_carry(p_ws uuid, out submissions int, out ai_credits int, out sends int)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(u.submissions), 0)::int, coalesce(sum(u.ai_credits), 0)::int, coalesce(sum(u.sends), 0)::int
  from plan_usage u
  where workspace_plan(p_ws) = 'trial' and u.workspace_id = p_ws and u.month < plan_month()
    and u.month >= date_trunc('month', plan_trial_end(p_ws) - interval '30 days')::date;
$$;

-- Emails a month: the plan's plus any email packs.
create or replace function public.workspace_sends_cap(p_ws uuid) returns int
language sql stable security definer set search_path = public as $$
  select plan_sends(workspace_plan(p_ws))
    + case when workspace_plan(p_ws) = 'trial' then 0 else coalesce((select extra_sends from workspace_billing where workspace_id = p_ws), 0) end;
$$;

-- Limits --------------------------------------------------------------------------------------------------------------

create or replace function public.ai_credit_take(p_ws uuid, p_n int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  cap int;
  got int;
begin
  if coalesce(p_n, 0) <= 0 then return true; end if;
  if not plan_open(p_ws) then return false; end if;
  cap := (plan_caps(workspace_plan(p_ws))).ai_credits - (plan_carry(p_ws)).ai_credits;
  insert into plan_usage (workspace_id, month) values (p_ws, plan_month()) on conflict do nothing;
  update plan_usage set ai_credits = ai_credits + p_n
  where workspace_id = p_ws and month = plan_month() and ai_credits + p_n <= cap
  returning ai_credits into got;
  return got is not null;
end;
$$;

create or replace function public.send_month_room(p_ws uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when not plan_open(p_ws) then 0 else
    workspace_sends_cap(p_ws) - (plan_carry(p_ws)).sends
    - coalesce((select sends from plan_usage where workspace_id = p_ws and month = plan_month()), 0)
    - (select count(*)::int from email_messages where workspace_id = p_ws and status = 'sending') end;
$$;

create or replace function public.submissions_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if NEW.test or NEW.spam then return null; end if;
  if TG_OP = 'UPDATE' and not OLD.spam then return null; end if;
  insert into plan_usage as u (workspace_id, month, submissions) values (NEW.workspace_id, plan_month(), 1)
  on conflict (workspace_id, month) do update set submissions = u.submissions + 1
  returning u.submissions into n;
  -- On the trial every answer is saved; past its 250, or once it has ended, they stay hidden until a plan is picked.
  if workspace_plan(NEW.workspace_id) = 'trial'
     and (not plan_open(NEW.workspace_id) or n + (plan_carry(NEW.workspace_id)).submissions > (plan_caps('trial')).submissions) then
    update submissions set over_cap = true where id = NEW.id;
  end if;
  return null;
end;
$$;

-- Picking a plan shows every hidden answer.
create or replace function public.billing_plan_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if plan_norm(NEW.plan) <> 'trial' and (TG_OP = 'INSERT' or OLD.plan is distinct from NEW.plan) then
    update submissions set over_cap = false where workspace_id = NEW.workspace_id and over_cap;
  end if;
  return null;
end;
$$;

create or replace function public.plan_line(p_feature text) returns text
language sql immutable set search_path = public as $$
  select case p_feature
    when 'polls' then 'Meeting polls are on Growth and up.'
    when 'one_off' then 'One-off meetings are on Growth and up.'
    when 'single_use' then 'Single-use links are on Growth and up.'
    when 'integrations' then 'Integrations are on Growth and up.'
    when 'signatures' then 'Signatures are on Growth and up.'
    when 'form_payments' then 'Payments on forms are on Growth and up.'
    when 'routing' then 'Routing by answer is on Pro and up.'
    when 'salesforce' then 'Salesforce is on Scale.'
    when 'tracking_domain' then 'A custom tracking domain is on Pro and up.'
    when 'inbox_health' then 'Inbox health is on Pro and up.'
    else 'This is on a higher plan.' end;
$$;

-- What Settings › Billing reads. On the trial, used counts cover the whole 30 days.
create or replace function public.plan_status(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  b workspace_billing;
  u plan_usage;
  c record;
  p text;
begin
  if not (is_member(p_ws) or auth.uid() is null) then raise exception 'Workspace not found'; end if;
  select * into b from workspace_billing where workspace_id = p_ws;
  select * into u from plan_usage where workspace_id = p_ws and month = plan_month();
  select * into c from plan_carry(p_ws);
  p := workspace_plan(p_ws);
  return jsonb_build_object(
    'plan', p,
    'interval', coalesce(b.billing_interval, 'month'),
    'status', b.status,
    'period_end', b.period_end,
    'customer', b.stripe_customer_id is not null,
    'subscription', b.stripe_subscription_id is not null,
    'trial_end', case when p = 'trial' then plan_trial_end(p_ws) end,
    'open', plan_open(p_ws),
    'extra_sends', case when p = 'trial' then 0 else coalesce(b.extra_sends, 0) end,
    'packs', case when p = 'trial' then '{}'::jsonb else coalesce(b.packs, '{}'::jsonb) end,
    'submissions', coalesce(u.submissions, 0) + c.submissions,
    'submissions_cap', (plan_caps(p)).submissions,
    'ai_credits', coalesce(u.ai_credits, 0) + c.ai_credits,
    'ai_credits_cap', (plan_caps(p)).ai_credits,
    'sends', coalesce(u.sends, 0) + c.sends,
    'sends_cap', workspace_sends_cap(p_ws),
    'socials_cap', plan_socials(p),
    'month', plan_month()
  );
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['plan_norm(text)', 'plan_socials(text)', 'plan_sends(text)', 'plan_rank(text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  foreach f in array array['plan_trial_end(uuid)', 'plan_open(uuid)', 'plan_carry(uuid)', 'workspace_sends_cap(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  execute 'revoke execute on function public.plan_status(uuid) from public, anon';
  execute 'grant execute on function public.plan_status(uuid) to authenticated, service_role';
end;
$$;
