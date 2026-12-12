-- Link tracking (docs/optimize-plan.md O1): UTM tags on tracked links, added when the reader clicks (/c/<token>), and
-- clicks next to people for each link on a campaign's results.

alter table public.send_settings
  add column if not exists utm_on boolean not null default true,
  add column if not exists utm_source text not null default 'claritia' check (length(utm_source) between 1 and 80),
  add column if not exists utm_medium text not null default 'email' check (length(utm_medium) between 1 and 80),
  add column if not exists utm_scope text not null default 'all' check (utm_scope in ('all', 'own'));

-- The owner's save takes the tag settings too; anything left out keeps its value.
create or replace function public.send_settings_save(p_ws uuid, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  tz text := coalesce(nullif(trim(p_values->>'timezone'), ''), 'UTC');
  tag_source text := nullif(left(trim(regexp_replace(coalesce(p_values->>'utm_source', ''), '[\r\n\t]+', ' ', 'g')), 80), '');
  tag_medium text := nullif(left(trim(regexp_replace(coalesce(p_values->>'utm_medium', ''), '[\r\n\t]+', ' ', 'g')), 80), '');
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can change sending'; end if;
  if jsonb_typeof(p_values) <> 'object' then raise exception 'Send an object'; end if;
  if local_hour(now(), tz) is null then raise exception 'Unknown time zone: %', tz; end if;
  if p_values ? 'utm_scope' and p_values->>'utm_scope' not in ('all', 'own') then raise exception 'Pick which links get tags'; end if;
  perform send_settings_of(p_ws);
  update send_settings set
    from_name = nullif(trim(p_values->>'from_name'), ''),
    from_email = nullif(lower(trim(p_values->>'from_email')), ''),
    reply_to = nullif(lower(trim(p_values->>'reply_to')), ''),
    address = nullif(trim(p_values->>'address'), ''),
    cap_count = coalesce((p_values->>'cap_count')::int, cap_count),
    cap_days = coalesce((p_values->>'cap_days')::int, cap_days),
    quiet_start = coalesce((p_values->>'quiet_start')::int, quiet_start),
    quiet_end = coalesce((p_values->>'quiet_end')::int, quiet_end),
    timezone = tz,
    utm_on = coalesce((p_values->>'utm_on')::boolean, utm_on),
    utm_source = case when p_values ? 'utm_source' then coalesce(tag_source, 'claritia') else utm_source end,
    utm_medium = case when p_values ? 'utm_medium' then coalesce(tag_medium, 'email') else utm_medium end,
    utm_scope = coalesce(p_values->>'utm_scope', utm_scope),
    updated_at = now()
  where workspace_id = p_ws;
  insert into audit_log (workspace_id, actor, action, target, data) values (p_ws, auth.uid(), 'sending.settings', p_ws::text, p_values);
end;
$$;

-- The tags for one message's links (server, for /c/<token>): null when the workspace turned them off. The campaign is
-- the email's name; a workflow's email uses the workflow's name. With 'own', the route only
-- tags links to the workspace's own domains: its sending domains (and their subdomains) and its link domain.
create or replace function public.email_link_tags(p_message uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when coalesce(s.utm_on, true) then jsonb_build_object(
    'source', coalesce(s.utm_source, 'claritia'),
    'medium', coalesce(s.utm_medium, 'email'),
    'campaign', case
      when e.kind = 'journey' and w.name is not null then w.name
      else coalesce(nullif(e.name, ''), e.subject, 'email') end,
    'scope', coalesce(s.utm_scope, 'all'),
    'own', to_jsonb(array(
      select d from (
        select lower(domain) d from sending_domains where workspace_id = m.workspace_id
        union select lower(hostname) from link_domains where workspace_id = m.workspace_id and status = 'active') x
      where d is not null and d <> ''))) end
  from email_messages m
  join emails e on e.id = m.email_id
  left join send_settings s on s.workspace_id = m.workspace_id
  -- A live workflow's email is its own row, named by workflow_emails; an editing copy names its workflow itself.
  left join lateral (
    select x.name from workflows x
    where x.id = e.workflow_id or x.id = (select we.workflow_id from workflow_emails we where we.email_id = e.id limit 1)
    limit 1) w on true
  where m.id = p_message;
$$;

revoke execute on function public.email_link_tags(uuid) from public, anon, authenticated;
grant execute on function public.email_link_tags(uuid) to service_role;

-- Results: each link's clicks (every human click) next to its people (each reader once).
create or replace function public.email_campaign_results(p_ws uuid, p_email uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails;
  out jsonb;
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into e from emails where id = p_email and workspace_id = p_ws and kind = 'broadcast';
  if e.id is null then return null; end if;
  select jsonb_build_object(
    'counts', (select to_jsonb(c) from email_campaigns(p_ws) c where c.id = e.id),
    'booked', coalesce((
      select jsonb_agg(x order by x->>'at' desc) from (
        select jsonb_build_object('contact', c.id, 'name', btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), 'email', c.email,
          'what', coalesce(t.name, 'A meeting'), 'at', x.created_at) x
        from email_messages m
        join contacts c on c.id = m.contact_id
        join meetings x on x.contact_id = m.contact_id and x.workspace_id = p_ws and x.created_at >= m.first_click_at and x.created_at < m.first_click_at + interval '7 days'
        left join meeting_types t on t.id = x.type_id
        where m.email_id = e.id and m.first_click_at is not null
        order by x.created_at desc limit 100) q), '[]'),
    'filled', coalesce((
      select jsonb_agg(x order by x->>'at' desc) from (
        select jsonb_build_object('contact', c.id, 'name', btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), 'email', c.email,
          'what', coalesce(f.name, 'A form'), 'at', s.created_at) x
        from email_messages m
        join contacts c on c.id = m.contact_id
        join submissions s on s.contact_id = m.contact_id and s.workspace_id = p_ws and not coalesce(s.spam, false) and s.created_at >= m.first_click_at and s.created_at < m.first_click_at + interval '7 days'
        left join forms f on f.id = s.form_id
        where m.email_id = e.id and m.first_click_at is not null
        order by s.created_at desc limit 100) q), '[]'),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('url', e.links[i], 'people', k.people, 'clicks', k.clicks) order by i)
      from generate_subscripts(e.links, 1) i
      cross join lateral (
        select count(distinct v.message_id) people, count(v.id) clicks
        from email_events v join email_messages m on m.id = v.message_id
        where m.email_id = e.id and v.kind = 'clicked' and (v.data->>'link')::int = i - 1 and coalesce((v.data->>'human')::boolean, true)) k), '[]'))
  into out;
  return out;
end;
$$;
