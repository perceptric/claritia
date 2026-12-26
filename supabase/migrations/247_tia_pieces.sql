-- 247: Tia's drafts and the campaign's plan are one thing (docs/tia-works-plan.md).
--   campaign_made_from_notes  fills tia_made on tasks done before 245, from the "Made: Email …" line of Tia's note, for
--                          each email in the workspace with exactly that name and no other like it.
--   campaign_drafts_link   ties the emails Tia wrote before this to the pieces they were for, so those pieces stop
--                          saying Write. Only a match that can't be another one: the same title, or the same "Email 2:",
--                          with one piece and one email on each side. Safe to run again: it only fills an empty ref.
--   campaign_tasks_list    also gives what Tia made on each task (tia_made, 245), for the cards on the campaign.
--   team                   also gives each person's own photo, from their profile or the account they sign in with.

create or replace function public.campaign_drafts_link() returns int
language plpgsql security definer set search_path = public as $$
declare
  linked int := 0;
  n int;
  lvl int;
begin
  -- The same title first, then the same number, so a sure match is never lost to a looser one.
  for lvl in 1..2 loop
    with mails as (
      select distinct t.plan_id, e.id, e.workspace_id,
        case lvl when 1 then lower(btrim(e.name)) else substring(lower(btrim(e.name)) from '^email\s+(\d+)\s*[:.–-]') end as k
      from campaign_tasks t
      cross join lateral jsonb_array_elements(t.tia_made) m
      join emails e on e.id::text = substring(m ->> 'href' from '^/emails/campaigns/([0-9a-f-]{36})$') and e.workspace_id = t.workspace_id
      where e.kind = 'broadcast' and e.status = 'draft' and e.subject <> ''
        and not exists (select 1 from campaign_items x where x.workspace_id = e.workspace_id and x.ref = e.id::text)),
    pieces as (
      select i.id, i.plan_id,
        case lvl when 1 then lower(btrim(i.title)) else substring(lower(btrim(i.title)) from '^email\s+(\d+)\s*[:.–-]') end as k
      from campaign_items i
      where i.kind = 'email' and i.app = 'claritia' and i.ref = '' and i.status in ('idea', 'draft')),
    pairs as (
      select p.id as piece, m.id as mail, count(*) over (partition by p.id) as mails_n, count(*) over (partition by m.id) as pieces_n
      from pieces p join mails m on m.plan_id = p.plan_id and m.k = p.k
      where p.k is not null)
    update campaign_items i set ref = pairs.mail::text, status = 'draft'
    from pairs where i.id = pairs.piece and pairs.mails_n = 1 and pairs.pieces_n = 1;
    get diagnostics n = row_count;
    linked := linked + n;
  end loop;
  return linked;
end;
$$;
revoke execute on function public.campaign_drafts_link() from public, anon, authenticated;
grant execute on function public.campaign_drafts_link() to service_role;

create or replace function public.campaign_made_from_notes() returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  with noted as (
    select t.id, t.workspace_id, ', ' || btrim(substring(t.tia_note from '\nMade: ([^\n]*)$')) || ', ' as line
    from campaign_tasks t
    where t.assignee = 'tia' and t.tia_made = '[]' and t.status in ('review', 'done') and t.tia_note ~ '\nMade: [^\n]*$'),
  found as (
    select d.id, e.id as email, e.name, position(', Email ' || btrim(e.name) || ', ' in d.line) as at,
      count(*) over (partition by d.id, btrim(e.name)) as same
    from noted d
    join emails e on e.workspace_id = d.workspace_id and e.kind = 'broadcast' and btrim(e.name) <> ''
    where position(', Email ' || btrim(e.name) || ', ' in d.line) > 0)
  update campaign_tasks t set tia_made = m.made
  from (select id, jsonb_agg(jsonb_build_object('kind', 'Email', 'name', left(name, 200), 'href', '/emails/campaigns/' || email) order by at) as made
        from found where same = 1 group by id) m
  where t.id = m.id;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.campaign_made_from_notes() from public, anon, authenticated;
grant execute on function public.campaign_made_from_notes() to service_role;

select public.campaign_made_from_notes();
select public.campaign_drafts_link();

create or replace function public.campaign_tasks_list(p_ws uuid, p_plan uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'plan_id', t.plan_id, 'plan_name', p.name, 'text', t.text, 'status', t.status, 'assignee', t.assignee,
      'starts_on', t.starts_on, 'due', t.due, 'priority', t.priority, 'labels', t.labels, 'item_id', t.item_id,
      'item_title', i.title, 'item_kind', i.kind, 'parent_id', t.parent_id, 'waits_on', t.waits_on, 'rank', t.rank,
      'rev', t.rev, 'made_by', t.made_by, 'done_at', t.done_at, 'updated_at', t.updated_at, 'tia_note', t.tia_note, 'tia_made', t.tia_made,
      'subtasks', (select count(*) from campaign_tasks s where s.parent_id = t.id),
      'subtasks_done', (select count(*) from campaign_tasks s where s.parent_id = t.id and s.status = 'done'),
      'comments', (select count(*) from campaign_comments c where c.target = 'task' and c.target_id = t.id)
    ) order by p.name, t.rank, t.created_at), '[]'::jsonb)
  from campaign_tasks t
  join campaign_plans p on p.id = t.plan_id
  left join campaign_items i on i.id = t.item_id
  where t.workspace_id = p_ws and not p.is_template and (p_plan is null or t.plan_id = p_plan)
    and (auth.uid() is null or is_member(p_ws));
$$;

drop function if exists public.team(uuid);
create function public.team(p_ws uuid) returns table (user_id uuid, email text, role text, joined_at timestamptz, pending boolean, invite_id uuid, photo text)
language sql stable security definer set search_path = public as $$
  select m.user_id, u.email::text, m.role, m.created_at, false, null::uuid,
    (select x from unnest(array[b.photo_url, u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture']) with ordinality a(x, n) where x like 'https://%' order by n limit 1)
  from workspace_members m join auth.users u on u.id = m.user_id
  left join booking_profiles b on b.workspace_id = m.workspace_id and b.user_id = m.user_id
  where m.workspace_id = p_ws and is_member(p_ws)
  union all
  select null, i.email, 'member', i.created_at, true, i.id, null
  from invites i
  where i.workspace_id = p_ws and i.accepted_at is null and i.expires_at > now() and is_member(p_ws)
  order by 5, 4;
$$;
revoke execute on function public.team(uuid) from public, anon;
grant execute on function public.team(uuid) to authenticated;

notify pgrst, 'reload schema';
