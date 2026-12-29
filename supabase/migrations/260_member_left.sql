-- 260: Someone who leaves a workspace takes their access with them, however they leave (removed in Settings › Team, or
-- their account deleted).
--   mailboxes          their Gmail or Outlook is disconnected, so no workflow sends from it.
--   api_keys.sign_in   marks a key an app got by signing in (127). Theirs are revoked, which signs the app out. A key
--                      made by hand often runs the team's own server, so it keeps working and Settings › API says who
--                      made it.
--   workflow_facts, form_notify_info
--                      a contact's owner who has left is no owner: leads and their answers aren't emailed to them. The
--                      contact keeps its owner, so inviting them back brings everything back.
-- Safe to run twice.

alter table public.api_keys add column if not exists sign_in boolean not null default false;

-- The app keys from before this: named after the app, with full access, as oauth_key_make has always made them.
update public.api_keys k set sign_in = true
where not k.sign_in and not k.test and k.scopes is null
  and (k.name in ('Zapier', 'Make', 'Activepieces') or exists (select 1 from public.oauth_clients c where c.name = k.name and c.used_at is not null)
       or exists (select 1 from public.oauth_codes o where o.key_id = k.id));

-- The key a code turned into, named after the app. The person must still be in the workspace.
create or replace function public.oauth_key_make(p_hash text, p_name text, p_prefix text, p_key_hash text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c oauth_codes%rowtype;
  kid uuid;
begin
  select * into c from oauth_codes where code_hash = p_hash for update;
  if c.code_hash is null or c.used_at is null or c.key_id is not null then raise exception 'bad_code'; end if;
  if not exists (select 1 from workspace_members where workspace_id = c.workspace_id and user_id = c.user_id) then raise exception 'not_member'; end if;
  if (select count(*) from api_keys where workspace_id = c.workspace_id and revoked_at is null) >= 20 then raise exception 'too_many_keys'; end if;
  insert into api_keys (workspace_id, name, prefix, key_hash, created_by, sign_in) values (c.workspace_id, left(p_name, 60), p_prefix, p_key_hash, c.user_id, true)
  returning id into kid;
  update oauth_codes set key_id = kid where code_hash = p_hash;
  return kid;
end;
$function$;

create or replace function public.member_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- The workspace itself is being deleted, and takes these with it.
  if not exists (select 1 from workspaces where id = old.workspace_id) then return null; end if;
  delete from mailboxes where workspace_id = old.workspace_id and user_id = old.user_id;
  update api_keys set revoked_at = now() where workspace_id = old.workspace_id and created_by = old.user_id and sign_in and revoked_at is null;
  return null;
end;
$$;
revoke execute on function public.member_left() from public, anon, authenticated;
drop trigger if exists member_left on public.workspace_members;
create trigger member_left after delete on public.workspace_members for each row execute function public.member_left();

-- Everyone who left before this.
delete from public.mailboxes b
where not exists (select 1 from public.workspace_members m where m.workspace_id = b.workspace_id and m.user_id = b.user_id);
update public.api_keys k set revoked_at = now()
where k.sign_in and k.revoked_at is null and k.created_by is not null
  and not exists (select 1 from public.workspace_members m where m.workspace_id = k.workspace_id and m.user_id = k.created_by);

-- As in 234, and the owner is someone still on the team.
create or replace function public.workflow_facts(p_run uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'contact', jsonb_build_object('id', c.id, 'email', coalesce(c.email_clean, r.to_email), 'email_class', c.email_class, 'first_name', c.first_name, 'last_name', c.last_name,
      'title', c.title, 'seniority', c.seniority, 'department', c.department, 'country', c.country, 'region', c.region, 'lifecycle', c.lifecycle,
      'lead_status', c.lead_status, 'score', c.score, 'score_band', c.score_band, 'qualify_outcome', c.qualify_outcome, 'timezone', c.timezone,
      'owner', c.owner_user_id, 'fields', c.fields, 'deleted', c.id is not null and c.deleted_at is not null, 'merged_into', c.merged_into,
      'suppressed', exists (select 1 from suppressions s where s.workspace_id = r.workspace_id and s.email_clean = coalesce(c.email_clean, r.to_email))),
    'company', (select jsonb_strip_nulls(jsonb_build_object('name', co.name, 'domain', co.domain, 'industry', co.industry, 'size', co.size, 'employees', co.employees, 'country', co.country)) from companies co where co.id = c.company_id),
    'answers', coalesce((select s."values" from submissions s where s.id = r.submission_id), (select s."values" from submissions s where s.contact_id = c.id and not s.test order by s.created_at desc limit 1), '{}'),
    'submission', r.submission_id,
    'booked', exists (select 1 from meetings m where m.contact_id = c.id and m.created_at >= r.started_at and m.status in ('booked', 'held')),
    'tz', coalesce(c.timezone, (select timezone from send_settings where workspace_id = r.workspace_id)),
    'owner', (select jsonb_build_object('id', u.id, 'email', u.email,
                'name', coalesce((select nullif(trim(bp.name), '') from booking_profiles bp where bp.workspace_id = r.workspace_id and bp.user_id = u.id), split_part(u.email, '@', 1)))
              from auth.users u join workspace_members wm on wm.user_id = u.id and wm.workspace_id = r.workspace_id where u.id = c.owner_user_id))
  from workflow_runs r left join contacts c on c.id = r.contact_id
  where r.id = p_run and (c.id is not null or (r.contact_id is null and (r.to_email is not null or r.submission_id is not null)));
$function$;

-- As in 234, and the owner is someone still on the team.
create or replace function public.form_notify_info(p_sid uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with s as (select * from submissions where id = p_sid),
  run as (select r.* from router_runs r, s where r.workspace_id = s.workspace_id and r.key = 'form:' || s.id::text),
  meet as (
    select coalesce(
      (select case when run.by = 'fallback' then v.body->'fallback'->>'meet'
                   else (select x->>'meet' from jsonb_array_elements(v.body->'rules'->'list') x where x->>'id' = run.rule_id limit 1) end
       from run join router_versions v on v.workspace_id = run.workspace_id and v.version = run.version where run.kind = 'owner'),
      (select fv.body->'after'->'schedule'->>'meetingTypeId' from s join form_versions fv on fv.form_id = s.form_id and fv.version = s.form_version)) as id
  )
  select jsonb_build_object(
    'submission', jsonb_build_object('id', s.id, 'workspace_id', s.workspace_id, 'form_id', s.form_id, 'values', s."values",
                                     'spam', s.spam, 'test', s.test, 'contact_id', s.contact_id, 'created_at', s.created_at),
    'form', f.name,
    'body', v.body,
    'contact', case when c.id is null then null else jsonb_build_object('id', c.id, 'email', c.email, 'email_class', c.email_class,
      'first_name', c.first_name, 'last_name', c.last_name, 'company', (select co.name from companies co where co.id = c.company_id),
      'owner', c.owner_user_id) end,
    'owner', case when not exists (select 1 from workspace_members wm where wm.workspace_id = s.workspace_id and wm.user_id = c.owner_user_id) then null else meeting_people(s.workspace_id, array[c.owner_user_id])->0 end,
    'handle', (select coalesce(bp.handle, bp.slug) from booking_profiles bp where bp.workspace_id = s.workspace_id and bp.user_id = c.owner_user_id),
    'workspace', (select name from workspaces w where w.id = s.workspace_id),
    'sealed', (select sealed from router_secrets r where r.workspace_id = s.workspace_id),
    'sending', meeting_sending(s.workspace_id),
    'sent', coalesce((select jsonb_agg(n.part) from form_notify_sent n where n.submission_id = s.id), '[]'),
    'routing', case when not exists (select 1 from routers rt where rt.workspace_id = s.workspace_id and rt.live_version is not null and rt.paused_at is null) then 'none'
                    when exists (select 1 from run) then 'done' else 'pending' end,
    'booked', exists (select 1 from meetings m where m.submission_id = s.id and m.workspace_id = s.workspace_id and m.status in ('booked', 'pending_payment', 'held'))
              or (c.id is not null and exists (select 1 from meetings m where m.contact_id = c.id and m.workspace_id = s.workspace_id
                                                 and m.status in ('booked', 'pending_payment', 'held') and m.created_at >= s.created_at)),
    'meet', (select jsonb_build_object('id', t.id, 'slug', t.slug) from meeting_types t, meet
             where meet.id ~ '^[0-9a-f-]{36}$' and t.id = meet.id::uuid and t.workspace_id = s.workspace_id and t.active and not t.secret))
  from s
  left join forms f on f.id = s.form_id
  left join form_versions v on v.form_id = s.form_id and v.version = s.form_version
  left join contacts c on c.id = s.contact_id;
$function$;

notify pgrst, 'reload schema';
