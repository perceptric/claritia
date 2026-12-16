-- 214: Forms, redesigned (docs/forms-redesign-plan.md Part A): the list's numbers, one form's Results numbers and the
-- places a form lives, each in one call.
--   forms_overview        the Forms list for a range of days (1 to 365, the workspace's days): the strip (views, fills,
--                         meetings booked, for the range and the one before) and every form with its views, starts,
--                         fills, booked, fills per day and where it lives (the page of its latest fill, its own link, a
--                         landing page, or nowhere for a draft), with the old list's columns, so the page needs one call.
--   form_results_summary  one form's Results for a range: views, starts, fills and booked (and the range before), the
--                         median time to fill, how many visits reached each page (with the live version's page names)
--                         and the fills from each channel.
--   form_share_places     where one form is: the landing pages that hold it, and the pages it was filled on lately.
-- Members only; anyone else gets "Workspace not found" or "Form not found". forms_list (086) stays as it was.

-- Fills that count (not spam, not tests), by form and time: the range counts and the latest fill read only these.
create index if not exists submissions_form_leads on public.submissions (form_id, created_at desc) where not spam and not test;

-- A page address, short: no scheme, no "www.", no query or fragment, no slash at the end.
-- '^https?://(www\.)?' matches "https://www.acme.com/demo" (takes "https://www."), rejects "acme.com/demo".
-- https://regex101.com/r/Kf3mQz/1
create or replace function public.page_short(p_url text) returns text
language sql immutable as $$
  select nullif(rtrim(split_part(split_part(regexp_replace(coalesce(p_url, ''), '^https?://(www\.)?', '', 'i'), '?', 1), '#', 1), '/'), '')
$$;

-- How a fill came: the form's own link (a link, QR code, email or personal link), over the page (a popup, slider,
-- popover, side tab or sticky bar), or in the page (everything else).
create or replace function public.fill_way(p_channel text) returns text
language sql immutable as $$
  select case when p_channel in ('link', 'qr', 'email', 'personal') then 'link'
              when p_channel in ('popup', 'slider', 'popover', 'sidetab', 'sticky') then 'popup'
              else 'embed' end
$$;

-- The range in the workspace's days: its first day, the first day of the range before, and both as timestamps.
create or replace function public.ws_range(p_ws uuid, p_days int)
returns table (days int, tz text, day0 date, from_day date, before_day date, from_at timestamptz, before_at timestamptz)
language sql stable security definer set search_path = public as $$
  with d as (select least(greatest(coalesce(p_days, 30), 1), 365) as n, ws_tz(p_ws) as tz),
  t as (select d.n, d.tz, (now() at time zone d.tz)::date as today from d)
  select t.n, t.tz, t.today, t.today - t.n + 1, t.today - 2 * t.n + 1,
         ((t.today - t.n + 1)::timestamp at time zone t.tz), ((t.today - 2 * t.n + 1)::timestamp at time zone t.tz)
  from t
$$;

-- A fill that booked a meeting: a booking from an outside scheduler, or a Claritia meeting that wasn't canceled.
create or replace function public.fill_booked(p_id uuid) returns boolean
language sql stable set search_path = public as $$
  select exists (select 1 from form_bookings b where b.submission_id = p_id)
      or exists (select 1 from meetings m where m.submission_id = p_id and m.status <> 'canceled')
$$;

create or replace function public.forms_overview(p_ws uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r record;
  out jsonb;
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into r from ws_range(p_ws, p_days);
  with f as (select * from forms where workspace_id = p_ws),
  -- The landing pages that hold each form on their published copy (a live page), by form id.
  lp as (
    select x->>'formId' as form_id, min(p.name) as name
    from landing_pages p, jsonb_array_elements(case when jsonb_typeof(p.published->'blocks') = 'array' then p.published->'blocks' else '[]'::jsonb end) x
    where p.workspace_id = p_ws and p.status = 'live' and x->>'type' = 'form'
    group by 1
  ),
  rows as (
    select f.*, v.views, v.views_before, v.starts, s.fills, s.fills_before, s.booked, s.booked_before, s.per_day,
           l.page, l.channel, l.at as last_fill, (select pg.name from landing_page_signups ls join landing_pages pg on pg.id = ls.page_id where ls.submission_id = l.id limit 1) as lp_name,
           lp.name as lp_holds, d.failed, k.status as check_status,
           f.version > 0 and f.draft is distinct from (select x.body from form_versions x where x.form_id = f.id and x.version = f.version) as edited
    from f
    left join lateral (
      select coalesce(sum(y.views) filter (where y.day >= r.from_day), 0)::int as views,
             coalesce(sum(y.views) filter (where y.day < r.from_day), 0)::int as views_before,
             coalesce(sum(y.starts) filter (where y.day >= r.from_day), 0)::int as starts
      from form_daily y where y.form_id = f.id and y.day between r.before_day and r.day0
    ) v on true
    left join lateral (
      select count(*) filter (where x.created_at >= r.from_at)::int as fills,
             count(*) filter (where x.created_at < r.from_at)::int as fills_before,
             count(*) filter (where x.created_at >= r.from_at and fill_booked(x.id))::int as booked,
             count(*) filter (where x.created_at < r.from_at and fill_booked(x.id))::int as booked_before,
             (select jsonb_agg(coalesce(c.n, 0) order by g)
                from generate_series(r.from_day, r.day0, interval '1 day') g
                left join (select (y.created_at at time zone r.tz)::date as day, count(*) as n
                           from submissions y where y.form_id = f.id and not y.spam and not y.test and y.created_at >= r.from_at
                           group by 1) c on c.day = g::date) as per_day
      from submissions x where x.form_id = f.id and not x.spam and not x.test and x.created_at >= r.before_at
    ) s on true
    left join lateral (
      select x.id, x.hidden->>'page' as page, x.hidden->>'channel' as channel, x.created_at as at
      from submissions x where x.form_id = f.id and not x.spam and not x.test order by x.created_at desc limit 1
    ) l on true
    left join lp on lp.form_id = f.id::text
    left join lateral (
      select count(*)::int as failed from deliveries y join form_destinations fd on fd.id = y.destination_id where fd.form_id = f.id and y.status = 'failed'
    ) d on true
    left join lateral (select c.status from form_checks c where c.form_id = f.id order by c.started_at desc limit 1) k on true
  )
  select jsonb_build_object(
    'days', r.days,
    'strip', jsonb_build_object(
      'views', coalesce(sum(rows.views), 0), 'views_before', coalesce(sum(rows.views_before), 0),
      'fills', coalesce(sum(rows.fills), 0), 'fills_before', coalesce(sum(rows.fills_before), 0),
      'booked', coalesce(sum(rows.booked), 0), 'booked_before', coalesce(sum(rows.booked_before), 0),
      'booked_forms', count(*) filter (where rows.booked > 0)),
    'forms', coalesce(jsonb_agg(jsonb_build_object(
      'id', rows.id, 'name', rows.name, 'status', rows.status, 'kind', rows.kind, 'version', rows.version,
      'updated_at', rows.updated_at, 'brand_kit_id', rows.brand_kit_id, 'failed', rows.failed, 'check', rows.check_status,
      'edited', rows.edited, 'last_fill', rows.last_fill,
      'views', rows.views, 'starts', rows.starts, 'fills', rows.fills, 'fills_before', rows.fills_before,
      'booked', rows.booked, 'per_day', coalesce(rows.per_day, '[]'::jsonb),
      'lives', case
        when rows.status = 'draft' or rows.version = 0 then jsonb_build_object('kind', 'none')
        when rows.lp_name is not null then jsonb_build_object('kind', 'landing', 'text', rows.lp_name)
        when rows.page is null and rows.lp_holds is not null then jsonb_build_object('kind', 'landing', 'text', rows.lp_holds)
        when rows.page is null then jsonb_build_object('kind', 'link')
        else jsonb_build_object('kind', fill_way(rows.channel), 'text', page_short(rows.page), 'url', rows.page) end
    ) order by rows.updated_at desc), '[]'::jsonb)
  ) into out
  from rows;
  return out;
end;
$$;

create or replace function public.form_results_summary(p_form uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid;
  r record;
  out jsonb;
begin
  select workspace_id into ws from forms where id = p_form;
  if ws is null or not is_member(ws) then raise exception 'Form not found'; end if;
  select * into r from ws_range(ws, p_days);
  with v as (
    select coalesce(sum(y.views) filter (where y.day >= r.from_day), 0)::int as views,
           coalesce(sum(y.views) filter (where y.day < r.from_day), 0)::int as views_before,
           coalesce(sum(y.starts) filter (where y.day >= r.from_day), 0)::int as starts,
           coalesce(sum(y.starts) filter (where y.day < r.from_day), 0)::int as starts_before
    from form_daily y where y.form_id = p_form and y.day between r.before_day and r.day0
  ),
  fills as (select x.id, x.created_at, x.hidden->>'channel' as channel from submissions x where x.form_id = p_form and not x.spam and not x.test and x.created_at >= r.before_at),
  s as (select * from form_field_sessions where form_id = p_form and day between r.from_day and r.day0),
  -- The live version's pages, named by their title or else their first question.
  body as (select x.body from forms f join form_versions x on x.form_id = f.id and x.version = f.version where f.id = p_form),
  names as (
    select i - 1 as step, coalesce(nullif(btrim(st->>'title'), ''),
      (select nullif(btrim(q->>'label'), '') from jsonb_array_elements(case when jsonb_typeof(st->'fields') = 'array' then st->'fields' else '[]'::jsonb end) q
       where coalesce(q->>'type', '') not in ('heading', 'paragraph', 'hidden', 'image', 'divider', 'html') and nullif(btrim(q->>'label'), '') is not null limit 1)) as name
    from body, jsonb_array_elements(case when jsonb_typeof(body.body->'steps') = 'array' then body.body->'steps' else '[]'::jsonb end) with ordinality t(st, i)
  )
  select jsonb_build_object(
    'days', r.days,
    'views', v.views, 'views_before', v.views_before, 'starts', v.starts, 'starts_before', v.starts_before,
    'fills', (select count(*) from fills where created_at >= r.from_at),
    'fills_before', (select count(*) from fills where created_at < r.from_at),
    'booked', (select count(*) from fills where created_at >= r.from_at and fill_booked(id)),
    'booked_before', (select count(*) from fills where created_at < r.from_at and fill_booked(id)),
    'median_ms', (select round(percentile_cont(0.5) within group (order by extract(epoch from (s.at - s.started_at)) * 1000)) from s where s.sent and s.at > s.started_at),
    'visits', (select count(*) from s),
    'steps', coalesce((select jsonb_agg(jsonb_build_object('step', g, 'reached', (select count(*) from s where s.step >= g)) order by g)
                       from generate_series(0, greatest((select coalesce(max(step), 0) from s), (select coalesce(max(step), 0) from names))) g), '[]'::jsonb),
    'pages', coalesce((select jsonb_agg(coalesce(name, '') order by step) from names), '[]'::jsonb),
    'channels', coalesce((select jsonb_agg(jsonb_build_object('channel', c.channel, 'fills', c.n) order by c.n desc, c.channel)
                          from (select coalesce(channel, 'none') as channel, count(*) as n from fills where created_at >= r.from_at group by 1) c), '[]'::jsonb)
  ) into out
  from v;
  return out;
end;
$$;

create or replace function public.form_share_places(p_form uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid;
begin
  select workspace_id into ws from forms where id = p_form;
  if ws is null or not is_member(ws) then raise exception 'Form not found'; end if;
  return jsonb_build_object(
    'pages', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'slug', p.slug, 'status', p.status, 'signups', p.signups) order by p.updated_at desc)
      from landing_pages p
      where p.workspace_id = ws
        and (p.doc @> jsonb_build_object('blocks', jsonb_build_array(jsonb_build_object('formId', p_form::text)))
          or coalesce(p.published, '{}'::jsonb) @> jsonb_build_object('blocks', jsonb_build_array(jsonb_build_object('formId', p_form::text))))), '[]'::jsonb),
    'live_on', coalesce((
      select jsonb_agg(jsonb_build_object('page', t.page, 'url', t.url, 'way', t.way, 'at', t.at, 'fills', t.n) order by t.at desc)
      from (
        select page_short(x.hidden->>'page') as page, max(x.hidden->>'page') as url, fill_way(max(x.hidden->>'channel')) as way, max(x.created_at) as at, count(*) as n
        from submissions x
        where x.form_id = p_form and not x.spam and not x.test and x.created_at > now() - interval '90 days' and x.hidden ? 'page'
        group by 1 order by max(x.created_at) desc limit 5
      ) t where t.page is not null), '[]'::jsonb)
  );
end;
$$;

do $$
begin
  revoke execute on function public.ws_range(uuid, int) from public, anon, authenticated;
  revoke execute on function public.forms_overview(uuid, int) from public, anon;
  revoke execute on function public.form_results_summary(uuid, int) from public, anon;
  revoke execute on function public.form_share_places(uuid) from public, anon;
  grant execute on function public.ws_range(uuid, int) to service_role;
  grant execute on function public.forms_overview(uuid, int) to authenticated, service_role;
  grant execute on function public.form_results_summary(uuid, int) to authenticated, service_role;
  grant execute on function public.form_share_places(uuid) to authenticated, service_role;
end;
$$;
