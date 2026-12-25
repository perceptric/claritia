-- One time, after 241: the same account's last duplicate workspace goes, and its oldest stays, as its owner asked.
--
-- 241 kept the middle one by mistake: it compared all of its workflows with 240's count, which leaves out the starting
-- workflows nobody touched. This counts them the way 240 did. It still stays (the deploy log says why, in counts only) when
-- it has another member or a paid plan, its API key was used or its website sent a visit in the last 30 days, or it holds
-- more than 240 saw.
--
-- Every row that goes is first copied to claritia_ops.deleted_workspaces (241). Everywhere else this does nothing. An
-- error in here changes nothing and never stops a deploy.

do $$
declare
  v_user uuid;
  v_ids uuid[];
  v_names int;
  v_times int;
  v_made timestamptz;
  v_id uuid;
  v_label text;
  v_why text;
  v_filter text;
  v_n bigint;
  v_rows bigint;
  v_seen bigint;
  i int;
  t record;
begin
  select u.id into v_user from auth.users u where left(encode(sha256(convert_to(lower(u.email), 'UTF8')), 'hex'), 12) = '31a2578450a8';
  if v_user is null then return; end if;

  -- Locked until this finishes, so nothing can be added to them in between.
  perform 1 from public.workspaces w join public.workspace_members m on m.workspace_id = w.id
  where m.user_id = v_user and m.role = 'owner' order by w.id for update of w;
  select array_agg(w.id order by w.created_at), count(distinct w.name), count(distinct w.created_at)
    into v_ids, v_names, v_times
  from public.workspaces w join public.workspace_members m on m.workspace_id = w.id
  where m.user_id = v_user and m.role = 'owner';
  if coalesce(cardinality(v_ids), 0) <> 2 or v_names <> 1 or v_times <> 2 then
    raise warning 'duplicate workspaces: none deleted. Expected 2 with one name; found %, % name(s), % time(s)', coalesce(cardinality(v_ids), 0), v_names, v_times;
    return;
  end if;

  for i in 2 .. 2 loop
    v_id := v_ids[i];
    v_label := 'middle';
    v_why := '';
    select coalesce(workflow_defaults_at, '-infinity') into v_made from public.workspaces where id = v_id;
    for t in
      select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'workspace_id' and not a.attisdropped
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition order by c.relname
    loop
      v_filter := case
        when t.relname = 'workspace_members' then format('user_id <> %L', v_user)
        when t.relname = 'workspace_billing' then 'stripe_customer_id is not null or stripe_subscription_id is not null'
        when t.relname in ('fields', 'objects') then 'not system'
        when t.relname = 'campaign_views' then 'ready is null'
        when t.relname in ('audit_log', 'api_requests', 'plan_usage', 'workflow_folders', 'availability', 'meeting_types', 'workflow_versions') then 'false'
        when t.relname = 'api_keys' then $f$revoked_at is null and last_used_at > now() - interval '30 days'$f$
        when t.relname = 'visitor_sites' then $f$seen_at > now() - interval '30 days'$f$
        when t.relname in ('emails', 'workflows') then 'false'
        else 'true' end;
      execute format('select count(*) filter (where %s), count(*) from public.%I x where workspace_id = $1', v_filter, t.relname) into v_n, v_rows using v_id;
      if t.relname = 'workflows' then
        select count(*) into v_rows from public.workflows where workspace_id = v_id and (created_at <> v_made or updated_at <> created_at or live_version is not null);
      end if;
      -- The owner agreed to lose what 240 saw in the middle one, not anything added since.
      v_seen := case t.relname when 'emails' then 10 when 'workflows' then 7 when 'workflow_versions' then 7 when 'api_keys' then 1 when 'visitor_sites' then 1 when 'meeting_types' then 1 end;
      if v_rows > v_seen then
        v_n := greatest(v_n, v_rows);
      end if;
      if v_n > 0 then v_why := v_why || format(' %s: %s of %s', t.relname, v_n, v_rows); end if;
    end loop;
    if v_why <> '' then
      raise warning 'duplicate workspaces: the % one stays. In use or not seen before:%', v_label, v_why;
      continue;
    end if;

    insert into claritia_ops.deleted_workspaces (workspace_id, table_name, rows)
    select w.id, 'workspaces', jsonb_build_array(to_jsonb(w)) from public.workspaces w where w.id = v_id;
    for t in
      select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'workspace_id' and not a.attisdropped
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition
    loop
      execute format('insert into claritia_ops.deleted_workspaces (workspace_id, table_name, rows) select $1, %L, jsonb_agg(to_jsonb(x)) from public.%I x where x.workspace_id = $1 having count(*) > 0', t.relname, t.relname) using v_id;
    end loop;
    -- Tables that hang off those without a workspace_id of their own, such as a workflow's emails.
    for t in
      select c.relname child, p.relname parent, ca.attname child_col, pa.attname parent_col, k.conname
      from pg_constraint k
      join pg_class c on c.oid = k.conrelid join pg_class p on p.oid = k.confrelid
      join pg_attribute ca on ca.attrelid = c.oid and ca.attnum = k.conkey[1]
      join pg_attribute pa on pa.attrelid = p.oid and pa.attnum = k.confkey[1]
      where k.contype = 'f' and k.confdeltype = 'c' and cardinality(k.conkey) = 1
        and c.relnamespace = 'public'::regnamespace and p.relnamespace = 'public'::regnamespace and not c.relispartition
        and exists (select 1 from pg_attribute a where a.attrelid = p.oid and a.attname = 'workspace_id' and not a.attisdropped)
        and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'workspace_id' and not a.attisdropped)
    loop
      execute format('insert into claritia_ops.deleted_workspaces (workspace_id, table_name, rows) select $1, %L, jsonb_agg(to_jsonb(x)) from public.%I x where x.%I in (select y.%I from public.%I y where y.workspace_id = $1) having count(*) > 0',
        t.child || ' via ' || t.conname, t.child, t.child_col, t.parent_col, t.parent) using v_id;
    end loop;

    delete from public.workspaces where id = v_id;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'would have deleted %', v_n; end if;
    select sum(jsonb_array_length(d.rows)) into v_rows from claritia_ops.deleted_workspaces d where d.workspace_id = v_id;
    raise warning 'duplicate workspaces: the % one is deleted, % rows copied first', v_label, v_rows;
  end loop;

  select count(*) into v_n from public.workspaces where id = v_ids[1];
  if v_n <> 1 then raise exception 'the oldest one is missing'; end if;
  raise warning 'duplicate workspaces: the oldest one is kept, % left in all', (select count(*) from public.workspace_members where user_id = v_user and role = 'owner');
exception when others then
  raise warning 'duplicate workspaces: none deleted. %', sqlerrm;
end;
$$;
