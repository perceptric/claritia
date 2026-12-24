-- The business map (docs/tia-business-map-plan.md Part 2): what each workspace sells, to whom, the problems it solves, its
-- proof, competitors and goals, and how they connect. Tia reads the confirmed part in every chat.
--   business_items  one thing about the business, suggested (from the website or by Tia), confirmed by a person, or
--                   dismissed. A dismissed one stays, so reading the site again never brings it back.
--   business_links  how two items connect ("Wedding cakes" is for "Engaged couples"). Both ends are held by
--                   (workspace_id, id), so the database itself refuses a link between two workspaces.
-- People read their own workspace's rows. Every write goes through the functions below: a person saves and decides
-- (business_save, business_decide), and the server can only suggest (business_suggest). Safe to run twice.

create table if not exists public.business_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('offer', 'audience', 'problem', 'proof', 'competitor', 'goal')),
  name text not null check (name = btrim(name) and length(name) between 1 and 120),
  summary text not null default '' check (length(summary) <= 600),
  status text not null default 'suggested' check (status in ('suggested', 'confirmed', 'dismissed')),
  source text not null default 'person' check (source in ('website', 'person', 'tia')),
  source_url text check (length(source_url) <= 1000),
  quote text check (length(quote) <= 400),
  rev int not null default 0,
  created_by uuid,
  confirmed_by uuid,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create unique index if not exists business_items_name on public.business_items (workspace_id, kind, lower(name));

create table if not exists public.business_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  from_item uuid not null,
  to_item uuid not null,
  kind text not null check (kind in ('is_for', 'solves', 'has', 'backs_up', 'competes_with')),
  status text not null default 'suggested' check (status in ('suggested', 'confirmed', 'dismissed')),
  source text not null default 'person' check (source in ('website', 'person', 'tia')),
  created_at timestamptz not null default now(),
  unique (workspace_id, from_item, to_item, kind),
  foreign key (workspace_id, from_item) references public.business_items (workspace_id, id) on delete cascade,
  foreign key (workspace_id, to_item) references public.business_items (workspace_id, id) on delete cascade
);
create index if not exists business_links_to on public.business_links (workspace_id, to_item);

-- Which kinds of item each link joins (LINKS in src/lib/business/types.ts, checked by tests/business.test.ts).
create or replace function public.business_link_fits(p_kind text, p_from text, p_to text) returns boolean
language sql immutable set search_path = public as $$
  select (p_kind, p_from, p_to) in (
    ('is_for', 'offer', 'audience'),
    ('solves', 'offer', 'problem'),
    ('has', 'audience', 'problem'),
    ('backs_up', 'proof', 'offer'),
    ('competes_with', 'competitor', 'offer'));
$$;

-- An item keeps its workspace and kind for good, and only a signed-in person can make one confirmed.
create or replace function public.business_item_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.workspace_id <> old.workspace_id or new.kind <> old.kind then raise exception 'An item keeps its workspace and type'; end if;
    new.rev := old.rev + 1;
    new.updated_at := now();
  end if;
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') then
    if auth.uid() is null then raise exception 'Only a person can confirm an item'; end if;
    new.confirmed_by := auth.uid();
    new.confirmed_at := now();
  elsif new.status <> 'confirmed' then
    new.confirmed_by := null;
    new.confirmed_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists business_item_guard on public.business_items;
create trigger business_item_guard before insert or update on public.business_items for each row execute function public.business_item_guard();

create or replace function public.business_link_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  a text;
  b text;
begin
  select kind into a from business_items where workspace_id = new.workspace_id and id = new.from_item;
  select kind into b from business_items where workspace_id = new.workspace_id and id = new.to_item;
  if a is null or b is null then raise exception 'Item not found'; end if;
  if not business_link_fits(new.kind, a, b) then raise exception 'These items can''t be connected this way'; end if;
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed') and auth.uid() is null then
    raise exception 'Only a person can confirm an item';
  end if;
  return new;
end;
$$;
drop trigger if exists business_link_guard on public.business_links;
create trigger business_link_guard before insert or update on public.business_links for each row execute function public.business_link_guard();

-- Up to 200 items (dismissed ones don't count) and 600 links a workspace.
create or replace function public.business_room(p_ws uuid) returns int
language sql stable set search_path = public as $$
  select greatest(0, 200 - count(*)::int) from business_items where workspace_id = p_ws and status <> 'dismissed';
$$;

-- What the website or Tia found: new items come in as suggestions, and one the workspace already has (in any status) is
-- left exactly as it is. Links name their items by kind and name. With p_kit, only the workspace's own brand counts, so
-- reading another brand's site never mixes into the map. Answers how many items are new.
create or replace function public.business_suggest(p_ws uuid, p_source text, p_items jsonb, p_links jsonb default '[]', p_kit uuid default null) returns int
language plpgsql security definer set search_path = public as $$
declare
  room int;
  added int;
begin
  if p_source not in ('website', 'tia') then raise exception 'Unknown source'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 60 then raise exception 'Too many items'; end if;
  if jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 120 then raise exception 'Too many links'; end if;
  -- One at a time for a workspace, so two reads can't pass the limit together.
  perform 1 from workspaces w where w.id = p_ws for no key update;
  if not found then raise exception 'Workspace not found'; end if;
  if p_kit is not null and exists (select 1 from workspaces w where w.id = p_ws and w.brand_kit_id is not null and w.brand_kit_id <> p_kit) then return 0; end if;
  room := business_room(p_ws);
  with want as (
    select distinct on (x->>'kind', lower(btrim(x->>'name')))
      x->>'kind' as kind, btrim(x->>'name') as name, left(btrim(coalesce(x->>'summary', '')), 600) as summary,
      nullif(left(coalesce(x->>'url', ''), 1000), '') as url, nullif(left(coalesce(x->>'quote', ''), 400), '') as quote, n
    from jsonb_array_elements(p_items) with ordinality as t (x, n)
    where x->>'kind' in ('offer', 'audience', 'problem', 'proof', 'competitor', 'goal') and length(btrim(coalesce(x->>'name', ''))) between 1 and 120
    order by x->>'kind', lower(btrim(x->>'name')), n
  ), fresh as (
    select w.* from want w
    where not exists (select 1 from business_items i where i.workspace_id = p_ws and i.kind = w.kind and lower(i.name) = lower(w.name))
    order by w.n limit room
  ), put as (
    insert into business_items (workspace_id, kind, name, summary, status, source, source_url, quote)
    select p_ws, kind, name, summary, 'suggested', p_source, url, quote from fresh
    on conflict do nothing returning 1
  )
  select count(*) into added from put;
  insert into business_links (workspace_id, from_item, to_item, kind, status, source)
  select p_ws, a.id, b.id, x->>'kind', 'suggested', p_source
  from jsonb_array_elements(p_links) as x
  join business_items a on a.workspace_id = p_ws and a.kind = x->>'from_kind' and lower(a.name) = lower(btrim(x->>'from'))
  join business_items b on b.workspace_id = p_ws and b.kind = x->>'to_kind' and lower(b.name) = lower(btrim(x->>'to'))
  where business_link_fits(x->>'kind', a.kind, b.kind) and a.status <> 'dismissed' and b.status <> 'dismissed'
  limit greatest(0, 600 - (select count(*)::int from business_links l where l.workspace_id = p_ws))
  on conflict do nothing;
  return added;
end;
$$;

-- What a person has already settled, so the reader reuses its names and never repeats it. Suggestions still waiting are
-- left out: a read that runs again after a stop then asks the same thing, and replays from the step cache.
create or replace function public.business_known(p_ws uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'name', name) order by kind, lower(name)), '[]') from business_items where workspace_id = p_ws and status <> 'suggested';
$$;

-- A person confirms, dismisses or brings back items. Confirming one also confirms its suggested links to items that are
-- confirmed: the row shows them, so the person has seen them.
create or replace function public.business_decide(p_ws uuid, p_ids uuid[], p_status text) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_status not in ('suggested', 'confirmed', 'dismissed') then raise exception 'Unknown status'; end if;
  if coalesce(cardinality(p_ids), 0) not between 1 and 200 then raise exception 'Pick up to 200 items'; end if;
  perform 1 from workspaces w where w.id = p_ws for no key update;
  if p_status <> 'dismissed' and (select count(*) from business_items i where i.workspace_id = p_ws and i.id = any (p_ids) and i.status = 'dismissed') > business_room(p_ws) then
    raise exception 'Up to 200 items. Dismiss one first';
  end if;
  update business_items set status = p_status where workspace_id = p_ws and id = any (p_ids) and status <> p_status;
  get diagnostics n = row_count;
  if p_status = 'confirmed' then
    update business_links l set status = 'confirmed'
    where l.workspace_id = p_ws and l.status = 'suggested' and (l.from_item = any (p_ids) or l.to_item = any (p_ids))
      and not exists (select 1 from business_items i where i.workspace_id = p_ws and i.id in (l.from_item, l.to_item) and i.status <> 'confirmed');
  end if;
  return n;
end;
$$;

-- A person adds or edits an item: it's confirmed, since they wrote it. p_links is every item it connects to
-- ([{"kind": "is_for", "item": "<id>"}], from either end); one left out is dismissed, so a read never brings it back.
-- Null leaves the links alone. p_rev is the version they opened.
create or replace function public.business_save(p_ws uuid, p_id uuid, p_kind text, p_name text, p_summary text, p_links jsonb default null, p_rev int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  it business_items;
  nm text := btrim(coalesce(p_name, ''));
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if length(nm) not between 1 and 120 then raise exception 'Enter a name of up to 120 characters'; end if;
  if length(coalesce(p_summary, '')) > 600 then raise exception 'Use up to 600 characters'; end if;
  perform 1 from workspaces w where w.id = p_ws for no key update;
  if p_id is null then
    if business_room(p_ws) = 0 then raise exception 'Up to 200 items. Dismiss one first'; end if;
    -- Adding one that was suggested or dismissed before confirms it.
    select * into it from business_items where workspace_id = p_ws and kind = p_kind and lower(name) = lower(nm);
    if it.status = 'confirmed' then raise exception 'You already have this item'; end if;
    if it.id is null then
      insert into business_items (workspace_id, kind, name, summary, status, source, created_by)
      values (p_ws, p_kind, nm, btrim(coalesce(p_summary, '')), 'confirmed', 'person', auth.uid()) returning * into it;
    else
      update business_items set name = nm, summary = coalesce(nullif(btrim(coalesce(p_summary, '')), ''), summary), status = 'confirmed' where id = it.id returning * into it;
    end if;
  else
    select * into it from business_items where workspace_id = p_ws and id = p_id for update;
    if it.id is null then raise exception 'Item not found'; end if;
    if p_rev is not null and p_rev <> it.rev then raise exception 'Someone changed this item. Open it again'; end if;
    if exists (select 1 from business_items where workspace_id = p_ws and kind = it.kind and lower(name) = lower(nm) and id <> it.id) then raise exception 'You already have this item'; end if;
    update business_items set name = nm, summary = btrim(coalesce(p_summary, '')), status = 'confirmed' where id = it.id returning * into it;
  end if;
  if p_links is not null then
    if jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 200 then raise exception 'Too many links'; end if;
    if exists (select 1 from jsonb_array_elements(p_links) x where not exists (select 1 from business_items i where i.workspace_id = p_ws and i.id = (x->>'item')::uuid)) then raise exception 'Item not found'; end if;
    update business_links l set status = 'dismissed'
    where l.workspace_id = p_ws and it.id in (l.from_item, l.to_item) and l.status <> 'dismissed'
      and not exists (select 1 from jsonb_array_elements(p_links) x where x->>'kind' = l.kind and (x->>'item')::uuid = case when l.from_item = it.id then l.to_item else l.from_item end);
    insert into business_links (workspace_id, from_item, to_item, kind, status, source)
    select p_ws, case when business_link_fits(x->>'kind', it.kind, o.kind) then it.id else o.id end,
      case when business_link_fits(x->>'kind', it.kind, o.kind) then o.id else it.id end, x->>'kind', 'confirmed', 'person'
    from jsonb_array_elements(p_links) x join business_items o on o.workspace_id = p_ws and o.id = (x->>'item')::uuid
    on conflict (workspace_id, from_item, to_item, kind) do update set status = 'confirmed';
    if (select count(*) from business_links l where l.workspace_id = p_ws) > 600 then raise exception 'Up to 600 links'; end if;
  end if;
  return it.id;
end;
$$;

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['business_items', 'business_links'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "members read" on public.%I', t);
    execute format('create policy "members read" on public.%I for select using (is_member(workspace_id))', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach f in array array['business_suggest(uuid, text, jsonb, jsonb, uuid)', 'business_room(uuid)', 'business_known(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['business_decide(uuid, uuid[], text)', 'business_save(uuid, uuid, text, text, text, jsonb, int)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['business_item_guard()', 'business_link_guard()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end;
$$;
