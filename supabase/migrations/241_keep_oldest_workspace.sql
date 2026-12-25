-- One time, after 240: the same account keeps its oldest workspace, and its two later duplicates go, as its owner asked.
--
-- 240 deleted nothing, because both older workspaces hold work. The owner then chose the oldest. Each of the other two is
-- judged alone, and stays (the deploy log says why, in counts only) when it has another member or a paid plan, or:
--   the middle one   its API key was used or its website sent a visit in the last 30 days, or it holds more than 240 saw
--   the newest       it holds anything beyond Claritia's starting set, or an email or workflow the oldest doesn't have
--
-- Every row that goes is first copied to claritia_ops.deleted_workspaces, which no app role can read. Once it's surely
-- not needed: drop table claritia_ops.deleted_workspaces;
--
-- Everywhere else this does nothing. An error in here changes nothing and never stops a deploy.

do $$
declare
  v_user uuid;
  v_ids uuid[];
  v_names int;
  v_times int;
  v_span numeric;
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
  select array_agg(w.id order by w.created_at), count(distinct w.name), count(distinct w.created_at), round(extract(epoch from max(w.created_at) - min(w.created_at)), 1)
    into v_ids, v_names, v_times, v_span
  from public.workspaces w join public.workspace_members m on m.workspace_id = w.id
  where m.user_id = v_user and m.role = 'owner';
  if coalesce(cardinality(v_ids), 0) <> 3 or v_names <> 1 or v_times <> 3 then
    raise warning 'duplicate workspaces: none deleted. Expected 3 with one name; found %, % name(s), % time(s)', coalesce(cardinality(v_ids), 0), v_names, v_times;
    return;
  end if;
  raise warning 'duplicate workspaces: the 3 were made within % seconds', v_span;

  create schema if not exists claritia_ops;
  revoke all on schema claritia_ops from public;
  create table if not exists claritia_ops.deleted_workspaces (
    workspace_id uuid not null, table_name text not null, rows jsonb not null, deleted_at timestamptz not null default now(),
    primary key (workspace_id, table_name)
  );
  alter table claritia_ops.deleted_workspaces enable row level security;
  revoke all on claritia_ops.deleted_workspaces from public;

  for i in 2 .. 3 loop
    v_id := v_ids[i];
    v_label := case i when 2 then 'middle' else 'newest' end;
    v_why := '';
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
        when t.relname = 'api_keys' and i = 2 then $f$revoked_at is null and last_used_at > now() - interval '30 days'$f$
        when t.relname = 'visitor_sites' and i = 2 then $f$seen_at > now() - interval '30 days'$f$
        when t.relname in ('emails', 'workflows') and i = 2 then 'false'
        when t.relname in ('emails', 'workflows') then format('not exists (select 1 from public.%I o where o.workspace_id = %L and o.name = x.name)', t.relname, v_ids[1])
        else 'true' end;
      execute format('select count(*) filter (where %s), count(*) from public.%I x where workspace_id = $1', v_filter, t.relname) into v_n, v_rows using v_id;
      -- The owner agreed to lose what 240 saw in the middle one, not anything added since.
      v_seen := case t.relname when 'emails' then 10 when 'workflows' then 7 when 'workflow_versions' then 7 when 'api_keys' then 1 when 'visitor_sites' then 1 when 'meeting_types' then 1 end;
      if i = 2 and v_rows > v_seen then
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
