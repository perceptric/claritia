-- 268: The affiliate who sent a new workspace (src/lib/referral.ts), read at checkout. Only the server reads or writes it.
--   workspace_untouched  a referral alone doesn't make a workspace used.
--   guest_claim          a form made in chat and claimed at sign-up brings the referral to the claimed workspace, before
--                        the one the sign-in made is dropped.
-- Safe to run twice.

create table if not exists public.workspace_referrals (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  affiliate text not null check (affiliate ~ '^[a-z0-9][a-z0-9-]{1,29}$'),
  created_at timestamptz not null default now()
);
alter table public.workspace_referrals enable row level security;
revoke all on public.workspace_referrals from public, anon, authenticated;
grant select, insert, update, delete on public.workspace_referrals to service_role;

create or replace function public.workspace_untouched(p_ws uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  made timestamptz := (select created_at from workspaces where id = p_ws);
  t record;
  found_one boolean;
begin
  if exists (select 1 from workspace_billing where workspace_id = p_ws and (stripe_customer_id is not null or stripe_subscription_id is not null or plan <> 'trial'))
     or exists (select 1 from fields where workspace_id = p_ws and created_at <> made)
     or exists (select 1 from objects where workspace_id = p_ws and created_at <> made) then
    return false;
  end if;
  for t in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_class r on r.oid = c.conrelid
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.workspaces'::regclass and not r.relispartition
      and r.relname not in ('workspace_members', 'workspace_billing', 'fields', 'objects', 'workspace_referrals')
  loop
    execute format('select exists (select 1 from %s where %I = $1)', t.tbl, t.col) into found_one using p_ws;
    if found_one then return false; end if;
  end loop;
  return true;
end;
$$;

create or replace function public.guest_claim(p_token_hash text, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  limit 1;
  update workspaces set guest_token_hash = null, guest_until = null, guest_ip_hash = null where id = ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, p_user, 'owner') on conflict do nothing;
  insert into workspace_billing (workspace_id, trial_ends_at) values (ws, greatest(plan_trial_end(ws), now() + interval '14 days'))
  on conflict (workspace_id) do update set trial_ends_at = excluded.trial_ends_at;
  if spare is not null then
    insert into workspace_referrals (workspace_id, affiliate) select ws, r.affiliate from workspace_referrals r where r.workspace_id = spare
    on conflict (workspace_id) do nothing;
    if workspace_untouched(spare) then delete from workspaces where id = spare; end if;
  end if;
  select id into fid from forms where workspace_id = ws order by created_at limit 1;
  return jsonb_build_object('workspace_id', ws, 'form_id', fid);
end;
$function$;

revoke execute on function public.workspace_untouched(uuid) from public, anon, authenticated;
revoke execute on function public.guest_claim(text, uuid) from public, anon, authenticated;
grant execute on function public.workspace_untouched(uuid) to service_role;
grant execute on function public.guest_claim(text, uuid) to service_role;

notify pgrst, 'reload schema';
