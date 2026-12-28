-- 254: The free trial is 14 days for new workspaces (docs/pricing.md, The trial; TRIAL_DAYS in src/lib/plans.ts).
--   workspaces.trial_days  how long this workspace's trial is. Every workspace made before this ran keeps the 30 days it
--                          was promised; one made after gets 14. Only the server writes it (owners may only rename, 005).
--   plan_trial_end         the billing row's date, as before, else trial_days after the workspace was made.
--   guest_claim            a form made in chat before sign-up can wait 14 days for its owner (142), so the trial of a
--                          claimed workspace has at least 14 days left from the claim, never none.
--   workspace_sends_cap    a plan picked during the trial opens at once, but until its first payment it sends at most
--                          Growth's 10,000 emails and email packs wait, so nobody can send in bulk and leave unpaid.
-- plan_carry (225) still looks back 30 days: a shorter trial has nothing before its start, so its sums are the same.
-- Safe to run twice.

alter table public.workspaces add column if not exists trial_days int not null default 30;
alter table public.workspaces alter column trial_days set default 14;

create or replace function public.plan_trial_end(p_ws uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce((select trial_ends_at from workspace_billing where workspace_id = p_ws),
                  (select created_at + make_interval(days => trial_days) from workspaces where id = p_ws), now() + interval '14 days');
$$;

-- 225's, and the limit before the first payment. Stripe's status is trialing until then, and past_due when that first
-- payment fails: the period then starts where the free days ended, at most 49 hours after the trial's own end.
create or replace function public.workspace_sends_cap(p_ws uuid) returns int
language sql stable security definer set search_path = public as $$
  select case
    when workspace_plan(p_ws) = 'trial' then plan_sends('trial')
    when exists (select 1 from workspace_billing where workspace_id = p_ws
      and (status = 'trialing' or (status = 'past_due' and period_start <= plan_trial_end(p_ws) + interval '3 days'))) then plan_sends('growth')
    else plan_sends(workspace_plan(p_ws)) + coalesce((select extra_sends from workspace_billing where workspace_id = p_ws), 0)
  end;
$$;

-- 142's, and the trial's end.
create or replace function public.guest_claim(p_token_hash text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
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
    and not exists (select 1 from forms where workspace_id = w.id)
    and not exists (select 1 from brand_kits where workspace_id = w.id)
    and not exists (select 1 from meeting_types where workspace_id = w.id)
  limit 1;
  update workspaces set guest_token_hash = null, guest_until = null, guest_ip_hash = null where id = ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, p_user, 'owner') on conflict do nothing;
  insert into workspace_billing (workspace_id, trial_ends_at) values (ws, greatest(plan_trial_end(ws), now() + interval '14 days'))
  on conflict (workspace_id) do update set trial_ends_at = excluded.trial_ends_at;
  if spare is not null then delete from workspaces where id = spare; end if;
  select id into fid from forms where workspace_id = ws order by created_at limit 1;
  return jsonb_build_object('workspace_id', ws, 'form_id', fid);
end;
$$;

revoke execute on function public.plan_trial_end(uuid) from public, anon, authenticated;
grant execute on function public.plan_trial_end(uuid) to service_role;
revoke execute on function public.workspace_sends_cap(uuid) from public, anon, authenticated;
grant execute on function public.workspace_sends_cap(uuid) to service_role;
revoke execute on function public.guest_claim(text, uuid) from public, anon, authenticated;
grant execute on function public.guest_claim(text, uuid) to service_role;

notify pgrst, 'reload schema';
