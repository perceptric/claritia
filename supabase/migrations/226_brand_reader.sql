-- The brand reader (docs/brand-reader.md, docs/ai-build-plan.md Part 1). Run after 225. Safe to run more than once.
--
-- One reader for forms, emails and posts, run by the runner's brand_scan job. Each step's state is saved on the kit
-- as it goes (read_steps), so the brand card and sign-up show it live. The code-measured facts (colors by role, fonts,
-- part styles, logos, photos) are kept as data in read_facts; the two guides every build reads are kept as text. A
-- person's own edits to a guide win: a later read leaves an edited guide alone unless they choose Start over.

alter table public.brand_kits
  add column if not exists design_guide text check (length(design_guide) <= 18000),
  add column if not exists image_guide text check (length(image_guide) <= 4000),
  add column if not exists voice_line text check (length(voice_line) <= 200),
  add column if not exists read_steps jsonb not null default '{}' check (jsonb_typeof(read_steps) = 'object' and length(read_steps::text) <= 4000),
  add column if not exists read_facts jsonb not null default '{}' check (jsonb_typeof(read_facts) = 'object' and length(read_facts::text) <= 200000),
  add column if not exists read_photos jsonb not null default '[]' check (jsonb_typeof(read_photos) = 'array' and jsonb_array_length(read_photos) <= 12),
  add column if not exists guides_edited text[] not null default '{}' check (guides_edited <@ array['design', 'image', 'voice']),
  add column if not exists guides_at timestamptz,
  add column if not exists card_ok_at timestamptz;

-- One step's state (the runner). The first step starting clears the last read's steps.
create or replace function public.brand_read_step(p_kit uuid, p_step text, p_state text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  s jsonb;
begin
  if p_step not in ('site', 'colors', 'parts', 'assets', 'voice') or p_state not in ('waiting', 'running', 'done', 'failed') then
    raise exception 'Unknown step';
  end if;
  s := jsonb_build_object('state', p_state, 'at', now()) || case when p_note is null then '{}'::jsonb else jsonb_build_object('note', left(p_note, 200)) end;
  update brand_kits set
    read_steps = case when p_step = 'site' and p_state = 'running' then jsonb_build_object(p_step, s) else read_steps || jsonb_build_object(p_step, s) end,
    updated_at = now()
  where id = p_kit;
end;
$$;

-- The measured facts and the photos saved to Assets (the runner).
create or replace function public.brand_read_facts(p_kit uuid, p_facts jsonb, p_photos jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_facts) <> 'object' or length(p_facts::text) > 200000 then raise exception 'Facts too large'; end if;
  if jsonb_typeof(p_photos) <> 'array' or jsonb_array_length(p_photos) > 12 then raise exception 'Too many photos'; end if;
  update brand_kits set read_facts = p_facts, read_photos = p_photos, updated_at = now() where id = p_kit;
end;
$$;

-- A site photo or logo into the workspace's Assets (the runner; no person made it).
create or replace function public.brand_read_asset(p_kit uuid, p_path text, p_url text, p_name text, p_kind text, p_type text, p_width int, p_height int, p_bytes int) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  aid uuid;
begin
  select workspace_id into ws from brand_kits where id = p_kit;
  if ws is null then raise exception 'Brand kit not found'; end if;
  if p_kind not in ('image', 'logo') then raise exception 'Unknown kind'; end if;
  if (select count(*) from design_assets where workspace_id = ws) >= 2000 then return null; end if;
  select id into aid from design_assets where workspace_id = ws and path = p_path;
  if aid is not null then return aid; end if;
  insert into design_assets (workspace_id, path, url, name, kind, type, width, height, bytes, created_by)
  values (ws, p_path, p_url, left(coalesce(p_name, ''), 200), p_kind, p_type, p_width, p_height, p_bytes, null) returning id into aid;
  return aid;
end;
$$;

-- The guides the reader wrote (the runner). A guide a person edited stays as they left it.
create or replace function public.brand_read_guides(p_kit uuid, p_design text, p_image text, p_voice text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update brand_kits set
    design_guide = case when 'design' = any(guides_edited) then design_guide else left(p_design, 18000) end,
    image_guide = case when 'image' = any(guides_edited) then image_guide else left(p_image, 4000) end,
    voice_line = case when 'voice' = any(guides_edited) then voice_line else left(p_voice, 200) end,
    guides_at = now(),
    updated_at = now()
  where id = p_kit;
end;
$$;

-- A person edits a guide or the voice line on the brand card or Settings › Brand.
create or replace function public.brand_guide_save(p_kit uuid, p_part text, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare
  k brand_kits%rowtype;
  t text := btrim(coalesce(p_text, ''));
begin
  select * into k from brand_kits where id = p_kit for update;
  if k.id is null or not is_member(k.workspace_id) then raise exception 'Brand not found'; end if;
  if p_part = 'design' and length(t) > 18000 then raise exception 'The design guide can be up to 18,000 characters'; end if;
  if p_part = 'image' and length(t) > 4000 then raise exception 'The image style guide can be up to 4,000 characters'; end if;
  if p_part = 'voice' and length(t) > 200 then raise exception 'The voice line can be up to 200 characters'; end if;
  if p_part not in ('design', 'image', 'voice') then raise exception 'Unknown part'; end if;
  update brand_kits set
    design_guide = case when p_part = 'design' then nullif(t, '') else design_guide end,
    image_guide = case when p_part = 'image' then nullif(t, '') else image_guide end,
    voice_line = case when p_part = 'voice' then nullif(t, '') else voice_line end,
    guides_edited = case when p_part = any(guides_edited) then guides_edited else guides_edited || p_part end,
    updated_at = now()
  where id = p_kit;
end;
$$;

-- "Looks right" on the brand card.
create or replace function public.brand_card_ok(p_kit uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update brand_kits set card_ok_at = now(), updated_at = now() where id = p_kit and is_member(workspace_id);
  if not found then raise exception 'Brand not found'; end if;
end;
$$;

-- Before reading again: Start over forgets a person's edits, so the next read writes every guide fresh.
create or replace function public.brand_read_reset(p_kit uuid, p_start_over boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update brand_kits set
    guides_edited = case when p_start_over then '{}' else guides_edited end,
    card_ok_at = case when p_start_over then null else card_ok_at end,
    read_steps = '{}',
    updated_at = now()
  where id = p_kit and is_member(workspace_id);
  if not found then raise exception 'Brand not found'; end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'brand_read_step(uuid, text, text, text)',
    'brand_read_facts(uuid, jsonb, jsonb)',
    'brand_read_asset(uuid, text, text, text, text, text, int, int, int)',
    'brand_read_guides(uuid, text, text, text)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['brand_guide_save(uuid, text, text)', 'brand_card_ok(uuid)', 'brand_read_reset(uuid, boolean)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end;
$$;
