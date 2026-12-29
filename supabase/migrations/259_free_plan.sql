-- 259: The Free plan and the prices of December 29, 2026 (docs/pricing.md; src/lib/plans.ts).
--   free            a trial that has ended is the Free plan. Nothing moves a workspace: workspace_billing still says
--                   'trial', and workspace_plan answers 'free' once plan_trial_end has passed, so no job can miss one.
--   trial           Pro's features for its 14 days (Salesforce and the forms domain stay on Scale), with its own limits.
--   limits          Free 500 emails, 100 AI credits and 100 submissions a month, 1 social account and 1 person. Growth,
--                   Pro and Scale have more AI credits than before, and Growth 2,500 submissions.
--   plan_open       always true now: Free sends, posts and uses Tia within its limits. Kept, as older functions ask it.
--   crm             the lock on tools is on CRMs alone (Growth and up, Salesforce on Scale). Every other tool, Slack
--                   included, is on every plan.
--   extra_credits   AI credits a month bought on top of a plan, like extra_sends. Both wait for the first payment.
--   plan_cents, extras_cents
--                   what the workspace pays a month, from Stripe. Teams that paid before this keep their price, so
--                   Settings › Billing can't read it off the plan list.
-- Safe to run twice.

alter table public.workspace_billing add column if not exists extra_credits int not null default 0 check (extra_credits >= 0);
alter table public.workspace_billing add column if not exists plan_cents int;
alter table public.workspace_billing add column if not exists extras_cents int;

-- Until Stripe next says so: what a team that pays today pays, at the prices of 225.
update public.workspace_billing set
  plan_cents = case plan when 'growth' then case billing_interval when 'year' then 3900 else 4900 end
                         when 'pro' then case billing_interval when 'year' then 11900 else 14900 end
                         else case billing_interval when 'year' then 31900 else 39900 end end,
  extras_cents = coalesce((packs ->> '10k')::int, 0) * 1000 + coalesce((packs ->> '50k')::int, 0) * 4000 + coalesce((packs ->> '100k')::int, 0) * 7000
where plan <> 'trial' and stripe_subscription_id is not null and plan_cents is null;

-- Plans ---------------------------------------------------------------------------------------------------------------

create or replace function public.plan_norm(p_plan text) returns text
language sql immutable set search_path = public as $$
  select case p_plan when 'free' then 'free' when 'starter' then 'growth' when 'growth' then 'growth' when 'team' then 'pro' when 'pro' then 'pro'
    when 'business' then 'scale' when 'scale' then 'scale' else 'trial' end;
$$;

-- Free is never saved: a workspace with no plan is on its trial, or past it.
create or replace function public.workspace_billing_norm() returns trigger
language plpgsql set search_path = public as $$
begin
  NEW.plan := plan_norm(nullif(NEW.plan, 'free'));
  return NEW;
end;
$$;

create or replace function public.workspace_plan(p_ws uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when p = 'trial' and now() >= plan_trial_end(p_ws) then 'free' else p end
  from (select plan_norm((select plan from workspace_billing where workspace_id = p_ws)) p) x;
$$;

create or replace function public.plan_open(p_ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select true;
$$;

create or replace function public.plan_limits(p_plan text, out projects int, out minutes int, out credits int)
language sql immutable set search_path = public as $$
  select case when p in ('free', 'trial') then 1 when p = 'growth' then 3 else null end,
         case when p in ('free', 'trial') then 300 when p = 'growth' then 2000 when p = 'pro' then 10000 else null end,
         case when p in ('free', 'trial') then 200 when p = 'growth' then 2000 when p = 'pro' then 10000 else null end
  from (select plan_norm(p_plan) p) x;
$$;

create or replace function public.plan_caps(p_plan text, out submissions int, out ai_credits int, out calendars int, out meeting_types int)
language sql immutable set search_path = public as $$
  select case p when 'free' then 100 when 'growth' then 2500 when 'pro' then 10000 when 'scale' then null else 250 end,
         case p when 'growth' then 2000 when 'pro' then 7500 when 'scale' then 20000 else 100 end,
         -- Calendars and meeting types went with Scheduling (224); kept as they were for its unused checks.
         case when p in ('free', 'trial') then 1 else 6 end,
         case when p in ('free', 'trial') then 1 else null end
  from (select plan_norm(p_plan) p) x;
$$;

create or replace function public.plan_sends(p_plan text) returns int
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'free' then 500 when 'growth' then 10000 when 'pro' then 50000 when 'scale' then 200000 else 1000 end;
$$;

create or replace function public.plan_socials(p_plan text) returns int
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'free' then 1 when 'growth' then 5 when 'pro' then 15 when 'scale' then 50 else 3 end;
$$;

-- The trial has what Pro has.
create or replace function public.plan_rank(p_plan text) returns int
language sql immutable set search_path = public as $$
  select case plan_norm(p_plan) when 'free' then 0 when 'growth' then 1 when 'scale' then 3 else 2 end;
$$;

-- Locks ---------------------------------------------------------------------------------------------------------------

create or replace function public.plan_feature_rank(p_feature text) returns int
language sql immutable set search_path = public as $$
  select case p_feature
    when 'polls' then 1 when 'one_off' then 1 when 'single_use' then 1
    when 'crm' then 1 when 'signatures' then 1 when 'form_payments' then 1 when 'teammates' then 1
    when 'routing' then 2
    when 'salesforce' then 3
    -- Newsletters v4 (K21)
    when 'rss' then 1 when 'local_time' then 1 when 'newsletter_domain' then 1
    when 'ab_content' then 2 when 'stats_cohorts' then 2 when 'custom_css' then 2
    when 'link_edit' then 2 when 'tracking_domain' then 2 when 'inbox_health' then 2
    else 0 end;
$$;

create or replace function public.plan_allows(p_ws uuid, p_feature text) returns boolean
language sql stable security definer set search_path = public as $$
  select plan_rank(workspace_plan(p_ws)) >= plan_feature_rank(p_feature);
$$;

-- The feature a tool needs (toolFeature and CRM_TOOLS in src/lib/plans.ts): null is on every plan.
create or replace function public.plan_tool(p_kind text) returns text
language sql immutable set search_path = public as $$
  select case when p_kind = 'salesforce' then 'salesforce'
    when p_kind in ('hubspot', 'omniscient', 'pipedrive', 'attio', 'close', 'zoho', 'dynamics', 'gohighlevel', 'freshsales', 'copper', 'keap', 'monday') then 'crm' end;
$$;

create or replace function public.plan_line(p_feature text) returns text
language sql immutable set search_path = public as $$
  select case p_feature
    when 'polls' then 'Meeting polls are on Growth and up.'
    when 'one_off' then 'One-off meetings are on Growth and up.'
    when 'single_use' then 'Single-use links are on Growth and up.'
    when 'crm' then 'CRM sync is on Growth and up.'
    when 'signatures' then 'Signatures are on Growth and up.'
    when 'form_payments' then 'Payments on forms are on Growth and up.'
    when 'teammates' then 'Team members are on Growth and up.'
    when 'routing' then 'Routing by answer is on Pro and up.'
    when 'salesforce' then 'Salesforce is on Scale.'
    when 'tracking_domain' then 'A custom tracking domain is on Pro and up.'
    when 'inbox_health' then 'Inbox health is on Pro and up.'
    else 'This is on a higher plan.' end;
$$;

-- Free is for one person: no new invites. Everyone who joined during the trial or on a plan stays.
create or replace function public.invites_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not plan_allows(NEW.workspace_id, 'teammates') then raise exception '%', plan_line('teammates'); end if;
  return NEW;
end;
$$;
drop trigger if exists invites_plan on public.invites;
create trigger invites_plan before insert on public.invites
  for each row execute function public.invites_plan();

-- Limits --------------------------------------------------------------------------------------------------------------

-- A plan picked during the trial whose first payment hasn't gone through (254): it sends Growth's emails at most, and
-- what was bought on top waits.
create or replace function public.plan_unpaid(p_ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_billing where workspace_id = p_ws
    and (status = 'trialing' or (status = 'past_due' and period_start <= plan_trial_end(p_ws) + interval '3 days')));
$$;

create or replace function public.workspace_sends_cap(p_ws uuid) returns int
language sql stable security definer set search_path = public as $$
  select case
    when p in ('free', 'trial') then plan_sends(p)
    when plan_unpaid(p_ws) then plan_sends('growth')
    else plan_sends(p) + coalesce((select extra_sends from workspace_billing where workspace_id = p_ws), 0)
  end from (select workspace_plan(p_ws) p) x;
$$;

create or replace function public.workspace_credits_cap(p_ws uuid) returns int
language sql stable security definer set search_path = public as $$
  select (plan_caps(p)).ai_credits
    + case when p in ('free', 'trial') or plan_unpaid(p_ws) then 0 else coalesce((select extra_credits from workspace_billing where workspace_id = p_ws), 0) end
  from (select workspace_plan(p_ws) p) x;
$$;

create or replace function public.ai_credit_take(p_ws uuid, p_n int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  cap int;
  got int;
begin
  if coalesce(p_n, 0) <= 0 then return true; end if;
  cap := workspace_credits_cap(p_ws) - (plan_carry(p_ws)).ai_credits;
  insert into plan_usage (workspace_id, month) values (p_ws, plan_month()) on conflict do nothing;
  update plan_usage set ai_credits = ai_credits + p_n
  where workspace_id = p_ws and month = plan_month() and ai_credits + p_n <= cap
  returning ai_credits into got;
  return got is not null;
end;
$$;

create or replace function public.submissions_count() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
  p text;
begin
  if NEW.test or NEW.spam then return null; end if;
  if TG_OP = 'UPDATE' and not OLD.spam then return null; end if;
  insert into plan_usage as u (workspace_id, month, submissions) values (NEW.workspace_id, plan_month(), 1)
  on conflict (workspace_id, month) do update set submissions = u.submissions + 1
  returning u.submissions into n;
  -- Every answer is saved. Past the trial's 250, or Free's 100 a month, they stay hidden until a plan is picked.
  p := workspace_plan(NEW.workspace_id);
  if p in ('free', 'trial') and n + (plan_carry(NEW.workspace_id)).submissions > (plan_caps(p)).submissions then
    update submissions set over_cap = true where id = NEW.id;
  end if;
  return null;
end;
$$;

-- What Settings › Billing reads. On the trial, used counts cover the whole of it.
create or replace function public.plan_status(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  b workspace_billing;
  u plan_usage;
  c record;
  p text;
  paid boolean;
begin
  if not (is_member(p_ws) or auth.uid() is null) then raise exception 'Workspace not found'; end if;
  select * into b from workspace_billing where workspace_id = p_ws;
  select * into u from plan_usage where workspace_id = p_ws and month = plan_month();
  select * into c from plan_carry(p_ws);
  p := workspace_plan(p_ws);
  paid := p not in ('free', 'trial');
  return jsonb_build_object(
    'plan', p,
    'interval', coalesce(b.billing_interval, 'month'),
    'status', b.status,
    'period_end', b.period_end,
    'customer', b.stripe_customer_id is not null,
    'subscription', b.stripe_subscription_id is not null,
    'trial_end', case when p = 'trial' then plan_trial_end(p_ws) end,
    'open', true,
    'extra_sends', case when paid then coalesce(b.extra_sends, 0) else 0 end,
    'extra_credits', case when paid then coalesce(b.extra_credits, 0) else 0 end,
    'packs', case when paid then coalesce(b.packs, '{}'::jsonb) else '{}'::jsonb end,
    'plan_cents', case when paid then b.plan_cents end,
    'extras_cents', case when paid then b.extras_cents end,
    'submissions', coalesce(u.submissions, 0) + c.submissions,
    'submissions_cap', (plan_caps(p)).submissions,
    'ai_credits', coalesce(u.ai_credits, 0) + c.ai_credits,
    'ai_credits_cap', workspace_credits_cap(p_ws),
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
  foreach f in array array['plan_unpaid(uuid)', 'workspace_credits_cap(uuid)', 'invites_plan()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
