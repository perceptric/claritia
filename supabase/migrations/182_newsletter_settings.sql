-- Newsletters v2, W2.1 and W2.2 (docs/newsletter-v2-plan.md): archive and signup settings, and resending the confirm
-- email.
--   publications: noindex (the archive asks search engines to skip it and leaves the sitemap empty), rss_on,
--   after_signup ({ kind: message, text } or { kind: redirect, url }), the confirm email's subject and text, and
--   on_preferences (listed on the preference page, 184).
--   newsletter_pending.resent_at: the confirm email goes again at most once, to people waiting 1 to 7 days.

alter table public.publications
  add column if not exists noindex boolean not null default false,
  add column if not exists rss_on boolean not null default true,
  add column if not exists after_signup jsonb not null default '{"kind": "message"}'::jsonb,
  add column if not exists confirm_subject text check (confirm_subject is null or length(confirm_subject) <= 200),
  add column if not exists confirm_text text check (confirm_text is null or length(confirm_text) <= 1000),
  add column if not exists on_preferences boolean not null default true;
alter table public.newsletter_pending add column if not exists resent_at timestamptz;

-- after_signup as stored: a message (its text, up to 300 characters, or none for the default) or an https page.
create or replace function public.publication_after_signup(p jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' then return '{"kind": "message"}'::jsonb; end if;
  if p->>'kind' = 'redirect' then
    if coalesce(p->>'url', '') !~ '^https://[^\s<>"]+$' or length(p->>'url') > 1000 then raise exception 'Use a page address that starts with https://'; end if;
    return jsonb_build_object('kind', 'redirect', 'url', p->>'url');
  end if;
  if length(coalesce(p->>'text', '')) > 300 then raise exception 'Keep the message under 300 characters'; end if;
  return jsonb_strip_nulls(jsonb_build_object('kind', 'message', 'text', nullif(btrim(coalesce(p->>'text', '')), '')));
end;
$$;

-- Make or change a publication (178), now with the v2 settings. Anything left out keeps its value.
create or replace function public.publication_save(p_ws uuid, p_topic uuid, p_values jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v jsonb := coalesce(p_values, '{}');
  nm text := btrim(coalesce(v->>'name', ''));
  tid uuid := p_topic;
  p publications;
  s text;
  gid uuid;
  lid uuid;
  lname text;
  n int := 1;
  wf uuid := case when v->>'welcome_workflow' ~ '^[0-9a-f-]{36}$' then (v->>'welcome_workflow')::uuid end;
  after jsonb := case when v ? 'after_signup' then publication_after_signup(v->'after_signup') end;
begin
  if not is_owner(p_ws) then raise exception 'Only the workspace owner can change newsletters'; end if;
  if length(nm) > 80 then raise exception 'Keep the name under 80 characters'; end if;
  if v ? 'description' and length(coalesce(v->>'description', '')) > 500 then raise exception 'Keep the description under 500 characters'; end if;
  if nullif(v->>'logo_url', '') is not null and (v->>'logo_url' !~ '^https://' or length(v->>'logo_url') > 1000) then
    raise exception 'Use a logo address that starts with https://';
  end if;
  if length(coalesce(v->>'confirm_subject', '')) > 200 then raise exception 'Keep the confirm subject under 200 characters'; end if;
  if length(coalesce(v->>'confirm_text', '')) > 1000 then raise exception 'Keep the confirm text under 1,000 characters'; end if;
  if wf is not null and not exists (select 1 from workflows where id = wf and workspace_id = p_ws) then raise exception 'Workflow not found'; end if;

  if tid is not null then
    if not exists (select 1 from topics where id = tid and workspace_id = p_ws) then raise exception 'Newsletter not found'; end if;
    select * into p from publications where topic_id = tid;
  end if;

  if p.topic_id is null then
    if tid is null then
      if nm = '' then raise exception 'Name the newsletter'; end if;
      if (select count(*) from topics where workspace_id = p_ws) >= 50 then raise exception 'Up to 50 topics'; end if;
      if exists (select 1 from topics where workspace_id = p_ws and lower(name) = lower(nm)) then raise exception 'A topic has that name'; end if;
      insert into topics (workspace_id, name, default_on) values (p_ws, nm, false) returning id into tid;
    elsif nm <> '' then
      update topics set name = nm where id = tid;
    end if;
    select name into nm from topics where id = tid;
    s := case when nullif(v->>'slug', '') is null then publication_slug(nm) else lower(btrim(v->>'slug')) end;
    insert into email_groups (workspace_id, name, created_by) values (p_ws, nm, auth.uid()) returning id into gid;
    lname := left(nm, 68) || ' subscribers';
    while exists (select 1 from lists where workspace_id = p_ws and lower(name) = lower(lname)) loop
      n := n + 1;
      lname := left(nm, 64) || ' subscribers ' || n;
    end loop;
    insert into lists (workspace_id, name, created_by) values (p_ws, lname, auth.uid()) returning id into lid;
    begin
      insert into publications (topic_id, workspace_id, slug, description, logo_url, archive_on, double_opt_in, group_id, list_id, welcome_workflow,
                                noindex, rss_on, after_signup, confirm_subject, confirm_text, on_preferences)
      values (tid, p_ws, s, left(coalesce(v->>'description', ''), 500), nullif(v->>'logo_url', ''),
              coalesce((v->>'archive_on')::boolean, true), coalesce((v->>'double_opt_in')::boolean, false), gid, lid, wf,
              coalesce((v->>'noindex')::boolean, false), coalesce((v->>'rss_on')::boolean, true), coalesce(after, '{"kind": "message"}'::jsonb),
              nullif(btrim(coalesce(v->>'confirm_subject', '')), ''), nullif(btrim(coalesce(v->>'confirm_text', '')), ''),
              coalesce((v->>'on_preferences')::boolean, true));
    exception
      when unique_violation then raise exception 'That web address is taken';
      when check_violation then raise exception 'Use lowercase letters, numbers and hyphens for the web address';
    end;
    insert into list_members (list_id, contact_id, workspace_id)
    select lid, sub.contact_id, p_ws from subscriptions sub join contacts c on c.id = sub.contact_id and c.deleted_at is null
    where sub.topic_id = tid and sub.status = 'subscribed'
    on conflict (list_id, contact_id) do nothing;
    return tid;
  end if;

  if nm <> '' then
    if exists (select 1 from topics where workspace_id = p_ws and lower(name) = lower(nm) and id <> tid) then raise exception 'A topic has that name'; end if;
    update topics set name = nm where id = tid;
    update email_groups set name = nm where id = p.group_id;
  end if;
  begin
    update publications set
      slug = case when nullif(v->>'slug', '') is null then slug else lower(btrim(v->>'slug')) end,
      description = case when v ? 'description' then left(coalesce(v->>'description', ''), 500) else description end,
      logo_url = case when v ? 'logo_url' then nullif(v->>'logo_url', '') else logo_url end,
      archive_on = coalesce((v->>'archive_on')::boolean, archive_on),
      double_opt_in = coalesce((v->>'double_opt_in')::boolean, double_opt_in),
      welcome_workflow = case when v ? 'welcome_workflow' then wf else welcome_workflow end,
      noindex = coalesce((v->>'noindex')::boolean, noindex),
      rss_on = coalesce((v->>'rss_on')::boolean, rss_on),
      after_signup = coalesce(after, after_signup),
      confirm_subject = case when v ? 'confirm_subject' then nullif(btrim(coalesce(v->>'confirm_subject', '')), '') else confirm_subject end,
      confirm_text = case when v ? 'confirm_text' then nullif(btrim(coalesce(v->>'confirm_text', '')), '') else confirm_text end,
      on_preferences = coalesce((v->>'on_preferences')::boolean, on_preferences)
    where topic_id = tid;
  exception
    when unique_violation then raise exception 'That web address is taken';
    when check_violation then raise exception 'Use lowercase letters, numbers and hyphens for the web address';
  end;
  return tid;
end;
$$;

-- Waiting to confirm: signed up in the last 7 days, not confirmed, and not subscribed some other way since.
create or replace function public.newsletter_unconfirmed_rows(p_topic uuid) returns setof newsletter_pending
language sql stable security definer set search_path = public as $$
  select distinct on (n.contact_id) n.*
  from newsletter_pending n join contacts c on c.id = n.contact_id and c.deleted_at is null
  where n.topic_id = p_topic and n.confirmed_at is null and n.created_at > now() - interval '7 days'
    and not exists (select 1 from newsletter_pending y where y.topic_id = n.topic_id and y.contact_id = n.contact_id and y.confirmed_at is not null)
    and not exists (select 1 from subscriptions s where s.topic_id = n.topic_id and s.contact_id = n.contact_id and s.status = 'subscribed')
  order by n.contact_id, n.created_at desc;
$$;

-- The Newsletters page (178), with the v2 settings and who is waiting to confirm.
create or replace function public.publications_overview(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'created_at')
    from (
      select jsonb_build_object(
        'topic_id', p.topic_id, 'name', t.name, 'slug', p.slug, 'description', p.description, 'logo_url', p.logo_url,
        'archive_on', p.archive_on, 'double_opt_in', p.double_opt_in, 'group_id', p.group_id, 'list_id', p.list_id,
        'noindex', p.noindex, 'rss_on', p.rss_on, 'after_signup', p.after_signup, 'confirm_subject', p.confirm_subject,
        'confirm_text', p.confirm_text, 'on_preferences', p.on_preferences,
        'welcome_workflow', p.welcome_workflow, 'welcome_status', (select status from workflows where id = p.welcome_workflow),
        'created_at', p.created_at,
        'subscribers', (select count(*) from subscriptions s join contacts c on c.id = s.contact_id and c.deleted_at is null
                        where s.topic_id = p.topic_id and s.status = 'subscribed'),
        'unconfirmed', (select count(*) from newsletter_unconfirmed_rows(p.topic_id)),
        'can_resend', (select count(*) from newsletter_unconfirmed_rows(p.topic_id) n where n.resent_at is null and n.created_at < now() - interval '1 day'),
        'issues', (select count(*) from emails e where e.topic_id = p.topic_id and e.kind = 'broadcast'
                   and exists (select 1 from email_messages m where m.email_id = e.id and m.sent_at is not null)),
        'drafts', (select count(*) from emails e where e.group_id = p.group_id and e.kind = 'broadcast' and e.status = 'draft'),
        'last_issue_at', (select max(m.sent_at) from email_messages m join emails e on e.id = m.email_id
                          where e.topic_id = p.topic_id and e.kind = 'broadcast' and m.sent_at is not null)
      ) x
      from publications p join topics t on t.id = p.topic_id
      where p.workspace_id = p_ws
    ) q
  ), '[]'::jsonb);
end;
$$;

-- Resend the confirm email: the people waiting 1 to 7 days who haven't had a resend, each marked so it goes once.
-- Returns the tokens and the words for the email; the web app sends them with newsletter_confirm_send. Service only:
-- the route checks the caller is a member first (newsletter_can_resend).
create or replace function public.newsletter_resend(p_topic uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  toks text[];
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null then raise exception 'Newsletter not found'; end if;
  perform pg_advisory_xact_lock(hashtextextended('newsletter-resend:' || p_topic::text, 0));
  with due as (
    select n.token from newsletter_unconfirmed_rows(p_topic) n where n.resent_at is null and n.created_at < now() - interval '1 day'
  ), marked as (
    update newsletter_pending x set resent_at = now() from due where x.token = due.token returning x.token
  )
  select array_agg(token) into toks from marked;
  return jsonb_build_object('name', (select name from topics where id = p_topic), 'logo_url', p.logo_url, 'confirm_subject', p.confirm_subject,
                            'confirm_text', p.confirm_text, 'tokens', to_jsonb(coalesce(toks, '{}'::text[])));
end;
$$;

-- Whether the signed-in caller may resend for this newsletter (a member of its workspace).
create or replace function public.newsletter_can_resend(p_topic uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_member(workspace_id) from publications where topic_id = p_topic), false);
$$;

-- Public reads (179) carry the archive settings now: noindex and rss_on.
create or replace function public.newsletter_public(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  nm text;
begin
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  if p.topic_id is null or not p.archive_on then return null; end if;
  select name into nm from topics where id = p.topic_id;
  return jsonb_build_object(
    'slug', p.slug, 'name', nm, 'description', p.description, 'logo_url', p.logo_url, 'double_opt_in', p.double_opt_in,
    'noindex', p.noindex, 'rss_on', p.rss_on,
    'issues', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'subject', i.subject, 'preheader', i.preheader, 'at', i.at) order by i.at desc)
      from (
        select e.id, coalesce((select v.subject from email_variants v where v.email_id = e.id and v.key = e.ab->>'winner'), e.subject) subject,
               coalesce(e.preheader, '') preheader, issue_sent_at(e.id) at
        from emails e
        where e.topic_id = p.topic_id and e.kind = 'broadcast' and not e.archive_hidden and e.status <> 'archived'
        order by e.created_at desc
        limit 500
      ) i
      where i.at is not null
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.newsletter_issue_public(p_slug text, p_issue text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  e emails;
  at timestamptz;
begin
  if coalesce(p_issue, '') !~ '^[0-9a-f]{8}$' then return null; end if;
  select * into p from publications where slug = lower(btrim(coalesce(p_slug, '')));
  if p.topic_id is null or not p.archive_on then return null; end if;
  select * into e from emails x
  where x.topic_id = p.topic_id and x.kind = 'broadcast' and not x.archive_hidden and x.status <> 'archived'
    and x.id::text like p_issue || '%' and issue_sent_at(x.id) is not null
  order by x.created_at
  limit 1;
  if e.id is null then return null; end if;
  at := issue_sent_at(e.id);
  return jsonb_build_object(
    'publication', jsonb_build_object('slug', p.slug, 'name', (select name from topics where id = p.topic_id), 'description', p.description,
                                      'logo_url', p.logo_url, 'double_opt_in', p.double_opt_in, 'noindex', p.noindex, 'rss_on', p.rss_on),
    'issue', jsonb_build_object(
      'id', e.id, 'at', at,
      'subject', coalesce((select v.subject from email_variants v where v.email_id = e.id and v.key = e.ab->>'winner'), e.subject),
      'preheader', coalesce(e.preheader, ''),
      'html', coalesce((select v.html from email_variants v where v.email_id = e.id and v.key = e.ab->>'winner'), e.html),
      'address', (select address from send_settings where workspace_id = e.workspace_id)
    )
  );
end;
$$;

-- What a signup needs back for its answer (180): the publication's after-signup choice and its confirm email words.
create or replace function public.newsletter_signup_info(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('slug', p.slug, 'name', t.name, 'logo_url', p.logo_url, 'archive_on', p.archive_on, 'after_signup', p.after_signup,
                            'confirm_subject', p.confirm_subject, 'confirm_text', p.confirm_text)
  from publications p join topics t on t.id = p.topic_id where p.slug = lower(btrim(coalesce(p_slug, '')));
$$;

-- The confirm page shows the newsletter's logo too (180, with logo_url already in it).

revoke execute on function public.publication_after_signup(jsonb) from public, anon;
revoke execute on function public.newsletter_unconfirmed_rows(uuid) from public, anon, authenticated;
revoke execute on function public.newsletter_resend(uuid) from public, anon, authenticated;
revoke execute on function public.newsletter_can_resend(uuid) from public, anon;
revoke execute on function public.newsletter_signup_info(text) from public, anon, authenticated;
grant execute on function public.publication_after_signup(jsonb) to authenticated, service_role;
grant execute on function public.newsletter_unconfirmed_rows(uuid) to service_role;
grant execute on function public.newsletter_resend(uuid) to service_role;
grant execute on function public.newsletter_can_resend(uuid) to authenticated, service_role;
grant execute on function public.newsletter_signup_info(text) to service_role;
