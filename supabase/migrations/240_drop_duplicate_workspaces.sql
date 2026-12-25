-- One time: one account's two older duplicate workspaces go, and its newest stays, as its owner asked.
--
-- Before 239, several tabs signing in together each made a workspace. This account got three on 15 October 2026, all with
-- one name. The account is matched by the start of a hash, because this file is public. Everywhere else this does nothing.
--
-- It deletes both or neither. Both stay, and the deploy log says why, when the account doesn't own exactly three
-- workspaces with one name from that day, or when an older one has another member, a paid plan, or anything Claritia
-- didn't add by itself. An error in here changes nothing and never stops a deploy.

do $$
declare
  v_user uuid;
  v_ids uuid[];
  v_names int;
  v_times int;
  v_days int;
  v_id uuid;
  v_made timestamptz;
  v_holds text := '';
  v_filter text;
  v_n bigint;
  i int;
  t record;
begin
  select u.id into v_user from auth.users u where left(encode(sha256(convert_to(lower(u.email), 'UTF8')), 'hex'), 12) = '31a2578450a8';
  if v_user is null then return; end if;

  -- Locked until this finishes, so nothing can be added to them in between.
  perform 1 from public.workspaces w join public.workspace_members m on m.workspace_id = w.id
  where m.user_id = v_user and m.role = 'owner' order by w.id for update of w;
  select array_agg(w.id order by w.created_at desc), count(distinct w.name), count(distinct w.created_at),
         count(*) filter (where w.created_at >= '2026-10-14 12:00+00' and w.created_at < '2026-10-16 12:00+00')
    into v_ids, v_names, v_times, v_days
  from public.workspaces w join public.workspace_members m on m.workspace_id = w.id
  where m.user_id = v_user and m.role = 'owner';
  if coalesce(cardinality(v_ids), 0) <> 3 or v_names <> 1 or v_times <> 3 or v_days <> 3 then
    raise warning 'duplicate workspaces: none deleted. Expected 3 with one name from one day; found %, % name(s), % time(s), % from that day', coalesce(cardinality(v_ids), 0), v_names, v_times, v_days;
    return;
  end if;

  for i in 2 .. 3 loop
    v_id := v_ids[i];
    select coalesce(workflow_defaults_at, '-infinity') into v_made from public.workspaces where id = v_id;
    for t in
      select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'workspace_id' and not a.attisdropped
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition order by c.relname
    loop
      -- What Claritia adds by itself doesn't count.
      v_filter := case t.relname
        when 'workspace_members' then format('user_id <> %L', v_user)
        when 'fields' then 'not system'
        when 'objects' then 'not system'
        when 'campaign_views' then 'ready is null'
        -- The starting workflows (234) are made in one go; one that was edited or went live counts.
        when 'workflows' then format('created_at <> %L or updated_at <> created_at or live_version is not null', v_made)
        when 'workflow_folders' then format($f$name <> 'Meetings' and created_at <> %L$f$, v_made)
        when 'workspace_billing' then 'stripe_customer_id is not null or stripe_subscription_id is not null'
        when 'audit_log' then 'false'
        when 'api_requests' then 'false'
        when 'plan_usage' then 'false'
        else 'true' end;
      execute format('select count(*) from public.%I where workspace_id = $1 and (%s)', t.relname, v_filter) into v_n using v_id;
      if v_n > 0 then v_holds := v_holds || format(' [%s of 3 by age] %s: %s', 4 - i, t.relname, v_n); end if;
    end loop;
  end loop;
  if v_holds <> '' then
    raise warning 'duplicate workspaces: none deleted. The older ones hold:%', v_holds;
    return;
  end if;

  delete from public.workspaces where id = any (v_ids[2:]);
  get diagnostics v_n = row_count;
  if v_n <> 2 then raise exception 'would have deleted %', v_n; end if;
  raise warning 'duplicate workspaces: 2 empty older ones deleted, the newest kept';
exception when others then
  raise warning 'duplicate workspaces: none deleted. %', sqlerrm;
end;
$$;
