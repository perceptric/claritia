-- App intake (docs/audienceful-gaps-plan.md G3 to G5): people from ecommerce, sign-in and website tools (Shopify, Stripe
-- customers, Clerk, Auth0, Supabase Auth, Framer, Wix, Ghost), sent by their webhooks (src/lib/sources/apps.ts).
--   app_intake: each row becomes a contact, joins the list picked on the connection (settings.list_id), and writes
--     the App event a workflow starts on ('product.used' with data.name, read by workflow_scan's 'product' trigger).
--     Consent comes only from the tool's marketing field (row.marketing = true), never from an order or a signup
--     alone; an opt-out (row.unsubscribed) is a suppression, and a suppression is never lifted here, so a late or
--     repeated delivery can't email someone who left. Repeats are dropped before this, by the hook's dedupe key.
--   Backfill rows (the first pull of existing customers) join the list but start nothing: no App event, and the
--     list's 'list.joined' event is skipped for them.
--   A checkout (row.checkout) is checked an hour later (app_checkout job → app_checkout_due): with no order from
--     that person since, it's an Abandoned checkout event.

insert into public.source_kinds (kind, class) select k, 'product' from unnest(array['clerk', 'auth0', 'supabase_auth', 'ghost']) k on conflict do nothing;
insert into public.source_kinds (kind, class) select k, 'form' from unnest(array['squarespace']) k on conflict do nothing;

-- A connection's list must look like an id.
create or replace function public.source_settings_ok(p jsonb) returns boolean
language sql immutable set search_path = public as $$
  select jsonb_typeof(p) = 'object'
    and coalesce(p->'objects'->>'contacts', 'in') in ('both', 'in', 'off')
    and coalesce(p->'objects'->>'companies', 'in') in ('both', 'in', 'off')
    and coalesce(p->'objects'->>'opportunities', 'in') in ('in', 'off')
    and coalesce(p->'objects'->>'lists', 'in') in ('in', 'off')
    and coalesce(p->'objects'->>'suppressions', 'in') in ('in', 'off')
    and coalesce(p->>'push_new', 'lifecycle') in ('all', 'lifecycle', 'none')
    and coalesce(p->>'basis', 'none') in ('opt_in', 'soft_opt_in', 'legitimate_interest', 'none')
    and coalesce(jsonb_typeof(p->'activity'), 'boolean') = 'boolean'
    and coalesce((p->>'every_min')::int, 60) between 2 and 1440
    and (p->>'list_id' is null or p->>'list_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
$$;

-- The list trigger (153), skipped for a backfill's rows.
create or replace function public.list_joined_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('claritia.quiet_join', true), '') = 'on' then return new; end if;
  if to_regclass('partitions.contact_events_' || to_char(now(), 'YYYY_MM')) is null then
    perform contact_events_roll();
  end if;
  insert into contact_events (workspace_id, contact_id, kind, data, source)
  values (new.workspace_id, new.contact_id, 'list.joined', jsonb_build_object('list_id', new.list_id), 'list');
  return new;
end;
$$;

create or replace function public.app_intake(p_source uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s record;
  lid uuid;
  r jsonb;
  em text;
  basis text;
  res jsonb;
  cid uuid;
  quiet boolean;
  saved int := 0;
  joined int := 0;
  events int := 0;
  k int;
begin
  select id, workspace_id, kind, settings into s from sources where id = p_source and status <> 'disconnected';
  if s.id is null then return jsonb_build_object('saved', 0); end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1000 then raise exception 'Send up to 1,000 people at a time'; end if;
  -- The list picked, when it's still this workspace's and isn't a newsletter's (those follow their subscribers).
  select l.id into lid from lists l
  where l.id = case when s.settings->>'list_id' ~ '^[0-9a-f-]{36}$' then (s.settings->>'list_id')::uuid end
    and l.workspace_id = s.workspace_id
    and not exists (select 1 from publications p where p.list_id = l.id);
  if to_regclass('partitions.contact_events_' || to_char(now(), 'YYYY_MM')) is null then
    perform contact_events_roll();
  end if;

  for r in select x from jsonb_array_elements(p_rows) x loop
    em := lower(btrim(coalesce(r->>'email', '')));
    continue when em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(em) > 254;
    if coalesce((r->>'unsubscribed')::boolean, false) then
      insert into suppressions (workspace_id, email_clean, reason, source) values (s.workspace_id, em, 'unsubscribed', s.kind)
      on conflict (workspace_id, email_clean) do nothing;
    end if;
    basis := case when coalesce((r->>'marketing')::boolean, false) and not coalesce((r->>'unsubscribed')::boolean, false) then 'opt_in' end;
    res := contacts_upsert(s.workspace_id, s.kind, jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'email', btrim(r->>'email'), 'email_clean', em, 'first_name', r->>'first_name', 'last_name', r->>'last_name',
      'phone', r->>'phone', 'country', r->>'country', 'basis', basis))));
    cid := (res->'ids'->>0)::uuid;
    continue when cid is null;
    saved := saved + 1;
    quiet := coalesce((r->>'backfill')::boolean, false);
    if lid is not null then
      perform set_config('claritia.quiet_join', case when quiet then 'on' else '' end, true);
      insert into list_members (list_id, contact_id, workspace_id) values (lid, cid, s.workspace_id) on conflict do nothing;
      get diagnostics k = row_count;
      joined := joined + k;
      perform set_config('claritia.quiet_join', '', true);
    end if;
    if not quiet and coalesce(r->>'event', '') ~ '^[a-z][a-z0-9_.]{1,60}$' then
      insert into contact_events (workspace_id, contact_id, kind, data, source)
      values (s.workspace_id, cid, 'product.used', coalesce(r->'data', '{}') || jsonb_build_object('name', r->>'event'), s.kind);
      events := events + 1;
    end if;
    if not quiet and coalesce(r->>'checkout', '') <> '' then
      perform enqueue_job(s.workspace_id, 'app_checkout', 'checkout:' || s.id || ':' || left(r->>'checkout', 120),
        jsonb_build_object('source_id', s.id, 'contact_id', cid, 'token', left(r->>'checkout', 120), 'data', coalesce(r->'data', '{}')), 3600, 3);
    end if;
  end loop;
  return jsonb_build_object('saved', saved, 'joined', joined, 'events', events);
end;
$$;
revoke execute on function public.app_intake(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.app_intake(uuid, jsonb) to service_role;

-- An hour after a checkout: an Abandoned checkout event unless that person ordered since, or it was already counted.
create or replace function public.app_checkout_due(p_source uuid, p_contact uuid, p_token text, p_data jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  s record;
begin
  select id, workspace_id, kind into s from sources where id = p_source and status <> 'disconnected';
  if s.id is null or not exists (select 1 from contacts where id = p_contact and workspace_id = s.workspace_id and deleted_at is null) then return false; end if;
  if exists (select 1 from contact_events e where e.contact_id = p_contact and e.kind = 'product.used' and e.at > now() - interval '1 day'
             and ((e.data->>'name' = 'shopify.order' and (e.data->>'checkout' = p_token or e.at > now() - interval '2 hours'))
                  or (e.data->>'name' = 'shopify.checkout_abandoned' and e.data->>'checkout' = p_token))) then
    return false;
  end if;
  insert into contact_events (workspace_id, contact_id, kind, data, source)
  values (s.workspace_id, p_contact, 'product.used', coalesce(p_data, '{}') || jsonb_build_object('name', 'shopify.checkout_abandoned', 'checkout', p_token), s.kind);
  return true;
end;
$$;
revoke execute on function public.app_checkout_due(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.app_checkout_due(uuid, uuid, text, jsonb) to service_role;

notify pgrst, 'reload schema';
