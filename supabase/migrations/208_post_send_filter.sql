-- Posts: one send that does everything (docs/transactional-newsletter-v4-plan.md K4, K6, K9).
-- 202 (newsletter_post_send) narrows who gets a post by tags, segments and stars; 207 (post_send) adds the A/B split
-- and each reader's time zone. They were built side by side, so post_send now takes the filter and narrows the
-- readers first, through newsletter_post_send, in the same transaction, before the test split and the zone slots.

create or replace function public.post_send(p_ws uuid, p_user uuid, p_email uuid, p_values jsonb, p_filter jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  t jsonb := nullif(p_values->'test', 'null');
  lt timestamp := nullif(p_values->>'local_time', '')::timestamp;
  plan_n int := plan_rank(workspace_plan(p_ws));
  t_kind text;
  versions jsonb;
  n_versions int;
  minutes int;
  share int;
  aud_n int;
  per_version int;
  nz text;
  first_at timestamptz;
  res jsonb;
  v jsonb;
  s record;
  slots int := 0;
begin
  if not exists (select 1 from workspace_members where workspace_id = p_ws and user_id = p_user) then raise exception 'Workspace not found'; end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast' for update;
  if e.id is null then raise exception 'Email not found'; end if;
  if e.ab_of is not null then raise exception 'This is version B of a test'; end if;
  if e.status <> 'draft' then
    return jsonb_build_object('queued', (select count(*) from email_messages where email_id = e.id), 'status', e.status, 'already', true);
  end if;

  if t is not null then
    t_kind := coalesce(t->>'kind', '');
    versions := coalesce(t->'versions', '[]');
    if t_kind not in ('subject', 'content') then raise exception 'Test the subject or the content'; end if;
    if jsonb_typeof(versions) <> 'array' or jsonb_array_length(versions) < 1 then raise exception 'Add a second version'; end if;
    n_versions := jsonb_array_length(versions) + 1;
    if lt is not null then raise exception 'A test can''t send in each reader''s time zone'; end if;
    if t_kind = 'subject' and n_versions > 5 then raise exception 'Test up to 5 titles'; end if;
    if t_kind = 'subject' and n_versions > post_test_max(workspace_plan(p_ws)) then
      raise exception 'Your plan tests up to % titles', post_test_max(workspace_plan(p_ws));
    end if;
    if t_kind = 'content' and n_versions <> 2 then raise exception 'A content test has versions A and B'; end if;
    if t_kind = 'content' and plan_n < 2 then raise exception 'Content tests are on Pro and up'; end if;
    minutes := coalesce(nullif(t->>'minutes', '')::int, 240);
    if minutes < 30 or minutes > 240 or minutes % 30 <> 0 then raise exception 'Pick a test time of 30 minutes to 4 hours'; end if;
    for v in select value from jsonb_array_elements(versions) loop
      if coalesce(btrim(v->>'subject'), '') = '' then raise exception 'Add a title to each version'; end if;
      if coalesce(v->>'html', '') = '' then raise exception 'The email is empty'; end if;
    end loop;
    if t_kind = 'subject' and (select count(distinct lower(btrim(x))) from (
          select p_values->>'subject' as x union all select value->>'subject' from jsonb_array_elements(versions)) q) < n_versions then
      raise exception 'Give each version its own title';
    end if;
  end if;

  if lt is not null then
    if plan_n < 1 then raise exception 'Each reader''s time zone is on Starter and up'; end if;
    nz := coalesce(zone_known(ws_tz(p_ws)), 'UTC');
    if (lt at time zone nz) < now() + interval '30 hours' then raise exception 'Pick a time at least 30 hours ahead'; end if;
    if (lt at time zone nz) > now() + interval '1 year' then raise exception 'Pick a time within a year'; end if;
    -- The earliest it can be anywhere (UTC+14); moved to the first real slot below.
    p_values := p_values || jsonb_build_object('send_at', lt at time zone 'Etc/GMT-14');
  end if;

  -- Readers outside the picked tags, segments and stars (202) are dropped before the test split and the zone slots.
  res := newsletter_post_send(p_ws, p_user, p_email, (p_values - 'test' - 'local_time') || '{"ab": null}'::jsonb, p_filter);
  if coalesce((res->>'already')::boolean, false) then return res; end if;
  select * into e from emails where id = p_email;

  if t is not null then
    select count(*) into aud_n from email_messages where email_id = e.id;
    share := case when n_versions = 2 then 15 else 10 end;
    per_version := floor(aud_n * share / 100.0);
    if per_version < 1 then raise exception 'Too few readers for a test'; end if;
    delete from email_variants where email_id = e.id;
    insert into email_variants (email_id, workspace_id, key, subject, preheader, html, text, links, source_email)
    select e.id, p_ws, chr(66 + (o - 1)::int), left(btrim(x->>'subject'), 300), left(coalesce(x->>'preheader', e.preheader, ''), 300), x->>'html',
      coalesce(x->>'text', ''), coalesce(array(select jsonb_array_elements_text(coalesce(x->'links', '[]'))), '{}'), nullif(x->>'source_email', '')::uuid
    from jsonb_array_elements(versions) with ordinality as q(x, o);
    update emails set ab = jsonb_build_object('post', true, 'kind', t_kind, 'share', share, 'wait_minutes', minutes,
      'by', case when t_kind = 'subject' then 'opens' else 'clicks' end, 'versions', n_versions, 'per_version', per_version,
      'pick_at', e.send_at + make_interval(mins => minutes))
    where id = e.id returning * into e;
    -- Split by a hash of the post and the reader: even, and the same on a repeat. Everyone else waits for the winner.
    with r as (
      select id, row_number() over (order by md5(e.id::text || coalesce(contact_id::text, to_email)), id) - 1 as i
      from email_messages where email_id = e.id
    )
    update email_messages m set
      variant = case when r.i < per_version * n_versions then chr(65 + (r.i % n_versions)::int) end,
      ab_hold = r.i >= per_version * n_versions,
      send_after = case when r.i < per_version * n_versions then m.send_after else 'infinity'::timestamptz end
    from r where m.id = r.id;
    perform enqueue_job(p_ws, 'ab_pick', e.id::text, jsonb_build_object('email', e.id),
      greatest(0, ceil(extract(epoch from (e.ab->>'pick_at')::timestamptz - now()))::int), 5);
    return res || jsonb_build_object('send_at', e.send_at, 'test', per_version * n_versions);
  end if;
  update emails set ab = null where id = e.id and ab is not null;

  if lt is not null then
    -- Each reader's zone, read once now: theirs, their country's, or the newsletter's.
    with z as (
      select m.id, coalesce(z1.name, z2.name, nz) as tz
      from email_messages m
      left join contacts c on c.id = m.contact_id
      left join pg_timezone_names z1 on z1.name = c.timezone
      left join pg_timezone_names z2 on z2.name = country_one_zone(c.country)
      where m.email_id = e.id
    )
    update email_messages m set
      utc_offset_min = round(extract(epoch from (lt - ((lt at time zone z.tz) at time zone 'UTC'))) / 60)::int,
      send_after = lt at time zone z.tz,
      ab_hold = true
    from z where m.id = z.id;
    delete from email_send_slots where email_id = e.id;
    insert into email_send_slots (email_id, workspace_id, utc_offset_min, at, people)
    select e.id, p_ws, utc_offset_min, min(send_after), count(*) from email_messages where email_id = e.id group by utc_offset_min;
    select min(at) into first_at from email_send_slots where email_id = e.id;
    update emails set local_time = lt, send_at = first_at,
      status = case when first_at > now() + interval '1 minute' then 'scheduled' else status end
    where id = e.id;
    for s in select * from email_send_slots where email_id = e.id loop
      perform enqueue_job(p_ws, 'send_slot', e.id::text || ':' || s.utc_offset_min, jsonb_build_object('email', e.id, 'offset', s.utc_offset_min),
        greatest(0, ceil(extract(epoch from s.at - now()))::int), 5);
      slots := slots + 1;
    end loop;
    return res || jsonb_build_object('send_at', first_at, 'slots', slots);
  end if;
  update emails set local_time = null where id = e.id and local_time is not null;
  delete from email_send_slots where email_id = e.id;
  return res || jsonb_build_object('send_at', e.send_at);
end;
$$;

-- The 4-argument form stays for callers that send no filter.
create or replace function public.post_send(p_ws uuid, p_user uuid, p_email uuid, p_values jsonb) returns jsonb
language sql security definer set search_path = public as $$
  select post_send(p_ws, p_user, p_email, p_values, null::jsonb);
$$;

revoke execute on function public.post_send(uuid, uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.post_send(uuid, uuid, uuid, jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';
