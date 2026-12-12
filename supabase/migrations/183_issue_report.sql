-- Newsletters v2, W2.4 (docs/newsletter-v2-plan.md): one report per sent issue, its activity, and sending it again to
-- the people who didn't open it.
--   Bot opens: Apple Mail's privacy proxy and mail scanners load the open pixel without a person. email_open takes
--   p_bot (the open route reads the user agent) and email_messages.bot_open stays true while every open so far was a
--   bot's. first_open_at keeps counting every open, so other screens' numbers don't move; the report and the resend
--   count only people.
--   Resend: a new draft in the newsletter with the same content and a new subject, going to a new list of the issue's
--   recipients who, 3 days on, haven't opened or clicked (bot opens don't count), are still subscribed and aren't
--   suppressed. One per issue (emails.resend_of is unique). The resend stays off the archive.

alter table public.email_messages add column if not exists bot_open boolean not null default false;
alter table public.emails
  add column if not exists resend_of uuid references public.emails (id) on delete set null,
  add column if not exists resend_list uuid references public.lists (id) on delete set null;
create unique index if not exists emails_resend_of on public.emails (resend_of) where resend_of is not null;

drop function if exists public.email_open(uuid);
-- The first open counts; a person's open after bot opens counts too, and turns bot_open off.
create or replace function public.email_open(p_message uuid, p_bot boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  m email_messages;
  bot boolean := coalesce(p_bot, false);
begin
  update email_messages set
    first_open_at = coalesce(first_open_at, now()),
    bot_open = case when first_open_at is null then bot else false end
  where id = p_message and sent_at is not null and (first_open_at is null or (bot_open and not bot))
  returning * into m;
  if m.id is null then return false; end if;
  insert into email_events (workspace_id, message_id, kind, data) values (m.workspace_id, m.id, 'opened', jsonb_build_object('bot', bot));
  return true;
end;
$$;
revoke execute on function public.email_open(uuid, boolean) from public, anon, authenticated;
grant execute on function public.email_open(uuid, boolean) to service_role;

-- A newsletter issue the caller can see: the email and its publication, or an error.
create or replace function public.newsletter_issue_of(p_email uuid) returns emails
language plpgsql stable security definer set search_path = public as $$
declare
  e emails;
begin
  select * into e from emails where id = p_email and kind = 'broadcast';
  if e.id is null or not is_member(e.workspace_id) or not exists (select 1 from publications where topic_id = e.topic_id) then
    raise exception 'Issue not found';
  end if;
  return e;
end;
$$;

-- Who the resend would go to.
create or replace function public.newsletter_nonopeners(p_email uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select m.contact_id
  from email_messages m
  join emails e on e.id = m.email_id
  join contacts c on c.id = m.contact_id and c.deleted_at is null
  where m.email_id = p_email and m.sent_at is not null
    and (m.first_open_at is null or m.bot_open) and m.first_click_at is null
    and m.unsubscribed_at is null and m.bounced is null and m.complained_at is null
    and exists (select 1 from subscriptions s where s.contact_id = m.contact_id and s.topic_id = e.topic_id and s.status = 'subscribed')
    and not exists (select 1 from suppressions x where x.workspace_id = m.workspace_id and x.email_clean = lower(coalesce(c.email_clean, m.to_email)));
$$;

-- The report: counts (rates by people), opens and clicks over the first 7 days in 6-hour steps, each link's clicks,
-- and the resend's state.
create or replace function public.newsletter_issue_report(p_email uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
  at timestamptz := issue_sent_at(p_email);
  steps constant int := 28;
begin
  if at is null then raise exception 'This issue hasn''t gone out yet'; end if;
  return jsonb_build_object(
    'id', e.id, 'topic_id', e.topic_id, 'at', at, 'hidden', e.archive_hidden,
    'subject', coalesce((select v.subject from email_variants v where v.email_id = e.id and v.key = e.ab->>'winner'), e.subject),
    'counts', (select jsonb_build_object(
        'sent', count(*) filter (where sent_at is not null),
        'delivered', count(*) filter (where delivered_at is not null),
        'opened', count(*) filter (where first_open_at is not null and not bot_open),
        'bot_opened', count(*) filter (where first_open_at is not null and bot_open),
        'clicked', count(*) filter (where first_click_at is not null),
        'unsubscribed', count(*) filter (where unsubscribed_at is not null),
        'complained', count(*) filter (where complained_at is not null),
        'bounced', count(*) filter (where bounced is not null))
      from email_messages where email_id = e.id),
    'series', (
      select jsonb_agg(jsonb_build_object('h', s * 6,
        'opens', (select count(*) from email_messages m where m.email_id = e.id and not m.bot_open and m.first_open_at >= at + make_interval(hours => s * 6) and m.first_open_at < at + make_interval(hours => (s + 1) * 6)),
        'clicks', (select count(*) from email_messages m where m.email_id = e.id and m.first_click_at >= at + make_interval(hours => s * 6) and m.first_click_at < at + make_interval(hours => (s + 1) * 6)))
        order by s)
      from generate_series(0, least(steps - 1, floor(extract(epoch from (now() - at)) / 21600)::int)) s),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('i', i - 1, 'url', e.links[i], 'people', k.people, 'clicks', k.clicks) order by k.people desc, i)
      from generate_subscripts(e.links, 1) i
      cross join lateral (
        select count(distinct v.message_id) people, count(v.id) clicks
        from email_events v join email_messages m on m.id = v.message_id
        where m.email_id = e.id and v.kind = 'clicked' and (v.data->>'link')::int = i - 1 and coalesce((v.data->>'human')::boolean, true)) k), '[]'),
    'nonopeners', (select count(*) from newsletter_nonopeners(e.id)),
    'resend_after', at + interval '3 days',
    'resend', (select jsonb_build_object('id', r.id, 'status', r.status, 'subject', r.subject, 'group_id', r.group_id) from emails r where r.resend_of = e.id),
    'resend_of', e.resend_of
  );
end;
$$;

-- The activity under the report: one row per event, newest first. p_kind: delivered, opened, clicked, unsubscribed,
-- complained, bounced (null for all). p_link: a link's place (clicks only). p_q: part of an email address.
-- p_limit up to 5,000 (the CSV export), p_offset for pages.
create or replace function public.newsletter_issue_activity(p_email uuid, p_kind text default null, p_link int default null, p_q text default null,
                                                          p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
  lim int := least(greatest(coalesce(p_limit, 50), 1), 5000);
  q text := nullif(lower(btrim(coalesce(p_q, ''))), '');
begin
  if p_kind is not null and p_kind not in ('delivered', 'opened', 'clicked', 'unsubscribed', 'complained', 'bounced') then raise exception 'Unknown event'; end if;
  return (
    with rows as (
      select v.id, v.at, v.kind,
             case when c.id is null or c.deleted_at is not null then null else c.email end email,
             case when c.id is null or c.deleted_at is not null then null else nullif(btrim(coalesce(c.first_name, '') || ' ' || coalesce(c.last_name, '')), '') end name,
             case when v.kind = 'clicked' then e.links[(v.data->>'link')::int + 1] end url,
             case when v.kind = 'clicked' then (v.data->>'link')::int end link,
             case when v.kind = 'opened' then coalesce((v.data->>'bot')::boolean, false)
                  when v.kind = 'clicked' then not coalesce((v.data->>'human')::boolean, true) else false end bot
      from email_events v
      join email_messages m on m.id = v.message_id
      left join contacts c on c.id = m.contact_id
      where m.email_id = e.id and v.kind in ('delivered', 'opened', 'clicked', 'unsubscribed', 'complained', 'bounced')
        and (p_kind is null or v.kind = p_kind)
        and (p_link is null or (v.kind = 'clicked' and (v.data->>'link')::int = p_link))
        and (q is null or (c.deleted_at is null and strpos(lower(coalesce(c.email, '')), q) > 0))
    )
    select jsonb_build_object(
      'total', (select count(*) from rows),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('at', r.at, 'kind', r.kind, 'email', r.email, 'name', r.name, 'url', r.url, 'link', r.link, 'bot', r.bot) order by r.at desc, r.id desc)
                        from (select * from rows order by at desc, id desc limit lim offset greatest(coalesce(p_offset, 0), 0)) r), '[]'))
  );
end;
$$;

-- Send to people who didn't open: a new draft with the same content and a new subject, to a new list of them.
create or replace function public.newsletter_issue_resend(p_email uuid, p_subject text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails := newsletter_issue_of(p_email);
  at timestamptz := issue_sent_at(p_email);
  subj text := btrim(coalesce(p_subject, ''));
  lid uuid;
  lname text;
  n int := 1;
  eid uuid;
  pos int;
  who int;
begin
  if e.resend_of is not null then raise exception 'This is already a resend'; end if;
  if at is null then raise exception 'This issue hasn''t gone out yet'; end if;
  if at > now() - interval '3 days' then raise exception 'Wait 3 days after the issue went out'; end if;
  if subj = '' then raise exception 'Add a subject'; end if;
  if length(subj) > 300 then raise exception 'Keep the subject under 300 characters'; end if;
  perform pg_advisory_xact_lock(hashtextextended('newsletter-resend-issue:' || e.id::text, 0));
  if exists (select 1 from emails where resend_of = e.id) then raise exception 'This issue was already resent'; end if;
  select count(*) into who from newsletter_nonopeners(e.id);
  if who = 0 then raise exception 'Everyone who can get it opened it'; end if;

  lname := left('Didn''t open: ' || coalesce(nullif(e.subject, ''), e.name), 66);
  while exists (select 1 from lists where workspace_id = e.workspace_id and lower(name) = lower(lname)) loop
    n := n + 1;
    lname := left('Didn''t open: ' || coalesce(nullif(e.subject, ''), e.name), 62) || ' ' || n;
  end loop;
  insert into lists (workspace_id, name, created_by) values (e.workspace_id, lname, auth.uid()) returning id into lid;
  insert into list_members (list_id, contact_id, workspace_id)
  select lid, x, e.workspace_id from newsletter_nonopeners(e.id) x
  on conflict (list_id, contact_id) do nothing;

  select coalesce(max(group_position) + 1, 0) into pos from emails where group_id = e.group_id;
  insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, created_by, group_id, group_position, topic_id,
                      archive_hidden, resend_of, resend_list)
  values (e.workspace_id, left(coalesce(nullif(e.name, ''), 'Issue') || ' (resend)', 200), 'broadcast', subj, coalesce(e.preheader, ''), '', '',
          e.doc, 'draft', auth.uid(), e.group_id, pos, e.topic_id, true, e.id, lid)
  returning id into eid;
  return jsonb_build_object('id', eid, 'group_id', e.group_id, 'list_id', lid, 'people', who);
end;
$$;

-- Growth (181), with each issue's resend_of so a resend shows as one.
create or replace function public.publication_growth(p_topic uuid, p_days int default 90) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  days int := least(greatest(coalesce(p_days, 90), 7), 730);
  since date := current_date - (days - 1);
  now_n int;
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  now_n := (select count(*) from subscriptions where topic_id = p_topic and status = 'subscribed');
  return jsonb_build_object(
    'subscribers', now_n,
    'gained', (select count(*) from subscription_events where topic_id = p_topic and kind = 'joined' and at >= since),
    'lost', (select count(*) from subscription_events where topic_id = p_topic and kind = 'left' and at >= since),
    'first_event', (select min(at) from subscription_events where topic_id = p_topic),
    'series', (
      select jsonb_agg(jsonb_build_object('d', d, 'n', now_n
               - (select count(*) from subscription_events e where e.topic_id = p_topic and e.kind = 'joined' and e.at >= d + 1)
               + (select count(*) from subscription_events e where e.topic_id = p_topic and e.kind = 'left' and e.at >= d + 1)) order by d)
      from generate_series(since, current_date, interval '1 day') g(d0), lateral (select g.d0::date d) x
    ),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('source', source, 'n', n) order by n desc)
      from (select source, count(*) n from subscription_events where topic_id = p_topic and kind = 'joined' and at >= since group by source) s
    ), '[]'::jsonb),
    'issues', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'subject', i.subject, 'at', i.at, 'hidden', i.archive_hidden, 'resend_of', i.resend_of,
               'sent', i.sent, 'opened', i.opened, 'clicked', i.clicked, 'unsubscribed', i.unsubscribed,
               'gained', (select count(*) from subscription_events e where e.topic_id = p_topic and e.kind = 'joined' and e.at >= i.at and (i.next_at is null or e.at < i.next_at)),
               'lost', (select count(*) from subscription_events e where e.topic_id = p_topic and e.kind = 'left' and e.at >= i.at and (i.next_at is null or e.at < i.next_at)))
             order by i.at desc)
      from (
        select x.*, lead(x.at) over (order by x.at) next_at
        from (
          select e.id, e.subject, e.archive_hidden, e.resend_of, min(m.sent_at) at,
                 count(*) filter (where m.sent_at is not null) sent,
                 count(*) filter (where m.first_open_at is not null and not m.bot_open) opened,
                 count(*) filter (where m.first_click_at is not null) clicked,
                 count(*) filter (where m.unsubscribed_at is not null) unsubscribed
          from emails e join email_messages m on m.email_id = e.id
          where e.topic_id = p_topic and e.kind = 'broadcast'
          group by e.id
        ) x
        where x.at is not null
      ) i
    ), '[]'::jsonb)
  );
end;
$$;

-- The Welcome workflow as the newsletter page shows it (W2.6): its status, its first email's subject, and how many got
-- and opened it (people's opens only).
create or replace function public.publication_welcome(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  w workflows;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  select * into w from workflows where id = p.welcome_workflow;
  if w.id is null then return null; end if;
  return jsonb_build_object(
    'id', w.id, 'status', w.status,
    'subject', (select nullif(subject, '') from emails where workflow_id = w.id and kind = 'journey' order by created_at limit 1),
    'sent', (select count(*) from email_messages m where m.sent_at is not null and m.email_id in (select email_id from workflow_emails where workflow_id = w.id)),
    'opened', (select count(*) from email_messages m where m.first_open_at is not null and not m.bot_open and m.email_id in (select email_id from workflow_emails where workflow_id = w.id)));
end;
$$;

-- A test of an issue to up to 5 addresses (W2.5): one test email, one message to each. Members only; at most 100
-- test messages an hour per workspace. Tests carry the footer and one-click unsubscribe like any marketing email, and
-- the send guard still skips suppressed addresses.
create or replace function public.email_test_send_to(p_ws uuid, p_user uuid, p_values jsonb, p_to text[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  eid uuid;
  addr text;
  k int := 0;
  max_to constant int := 5;
  per_hour constant int := 100;
begin
  if coalesce(p_values->>'kind', '') <> 'test' then raise exception 'Only tests'; end if;
  if not exists (select 1 from workspace_members where workspace_id = p_ws and user_id = p_user) then raise exception 'Only members send tests'; end if;
  if coalesce(array_length(p_to, 1), 0) = 0 or array_length(p_to, 1) > max_to then raise exception 'Send a test to 1 to 5 addresses'; end if;
  foreach addr in array p_to loop
    if lower(btrim(addr)) !~ '^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$' or length(addr) > 254 then raise exception 'Check the address %', left(addr, 60); end if;
  end loop;
  if (select count(*) from email_messages m join emails e on e.id = m.email_id
      where m.workspace_id = p_ws and e.kind = 'test' and m.created_at > now() - interval '1 hour') + array_length(p_to, 1) > per_hour then
    raise exception 'Too many tests this hour. Try again later';
  end if;
  eid := email_create(p_ws, p_user, p_values);
  foreach addr in array p_to loop
    addr := lower(btrim(addr));
    insert into email_messages (workspace_id, email_id, to_email, dedupe) values (p_ws, eid, addr, eid::text || ':' || addr)
    on conflict (workspace_id, dedupe) do nothing;
    k := k + 1;
  end loop;
  perform enqueue_job(p_ws, 'send', p_ws::text, '{}', 0, 3);
  return k;
end;
$$;
revoke execute on function public.email_test_send_to(uuid, uuid, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.email_test_send_to(uuid, uuid, jsonb, text[]) to service_role;

revoke execute on function public.publication_welcome(uuid) from public, anon;
grant execute on function public.publication_welcome(uuid) to authenticated, service_role;
revoke execute on function public.newsletter_issue_of(uuid) from public, anon, authenticated;
revoke execute on function public.newsletter_nonopeners(uuid) from public, anon, authenticated;
revoke execute on function public.newsletter_issue_report(uuid) from public, anon;
revoke execute on function public.newsletter_issue_activity(uuid, text, int, text, int, int) from public, anon;
revoke execute on function public.newsletter_issue_resend(uuid, text) from public, anon;
grant execute on function public.newsletter_issue_of(uuid) to service_role;
grant execute on function public.newsletter_nonopeners(uuid) to service_role;
grant execute on function public.newsletter_issue_report(uuid) to authenticated, service_role;
grant execute on function public.newsletter_issue_activity(uuid, text, int, text, int, int) to authenticated, service_role;
grant execute on function public.newsletter_issue_resend(uuid, text) to authenticated, service_role;
