-- Newsletters, part N2 (docs/newsletter-plan.md): the public archive.
--   Every issue sent on a publication's topic shows at /n/<slug>/<issue> once its first message went out, unless the
--   archive is off or the issue is hidden. The web app reads these with the service key; nobody signed out can call
--   them. They hand back the issue as it was sent (emails.html, with its merge fields and unsubscribe placeholder),
--   never anyone's values: src/lib/newsletters/archive.ts fills merge fields with their fallbacks before showing it.

-- The archive's home: the publication and its issues, newest first.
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

-- One issue, found by the first 8 characters of its id (the end of its address).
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
                                      'logo_url', p.logo_url, 'double_opt_in', p.double_opt_in),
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

-- Hide an issue from the archive, or show it again. Any member.
create or replace function public.newsletter_issue_hide(p_email uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from emails where id = p_email and kind = 'broadcast');
begin
  if ws is null or not is_member(ws) then raise exception 'Email not found'; end if;
  update emails set archive_hidden = coalesce(p_hidden, true) where id = p_email;
end;
$$;

-- The web address an issue will have, for its "View in browser" link at send: the publication's slug when the topic
-- is a publication with its archive on, else null.
create or replace function public.newsletter_slug_for(p_ws uuid, p_topic uuid) returns text
language sql stable security definer set search_path = public as $$
  select slug from publications where topic_id = p_topic and workspace_id = p_ws and archive_on;
$$;

revoke execute on function public.newsletter_public(text) from public, anon, authenticated;
revoke execute on function public.newsletter_issue_public(text, text) from public, anon, authenticated;
revoke execute on function public.newsletter_issue_hide(uuid, boolean) from public, anon;
revoke execute on function public.newsletter_slug_for(uuid, uuid) from public, anon, authenticated;
grant execute on function public.newsletter_public(text) to service_role;
grant execute on function public.newsletter_issue_public(text, text) to service_role;
grant execute on function public.newsletter_issue_hide(uuid, boolean) to authenticated, service_role;
grant execute on function public.newsletter_slug_for(uuid, uuid) to service_role;
