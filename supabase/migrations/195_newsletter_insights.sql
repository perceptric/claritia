-- Newsletters v3, part S1 (docs/newsletter-v3-plan.md): what the newsletter's Home, Subscribers and Stats pages read,
-- and the newsletter settings added in 191 and 192 (byline, the question after signup, recommendable).

create or replace function public.publication_more_save(p_topic uuid, p_values jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  v jsonb := coalesce(p_values, '{}');
  q jsonb := v->'signup_question';
  o text;
  opts jsonb := '[]'::jsonb;
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if not is_owner(ws) then raise exception 'Only the workspace owner can change newsletters'; end if;
  if v ? 'byline' and length(btrim(coalesce(v->>'byline', ''))) > 80 then raise exception 'Keep the byline under 80 characters'; end if;
  if v ? 'signup_question' and q is not null and jsonb_typeof(q) <> 'null' then
    if btrim(coalesce(q->>'q', '')) = '' or length(q->>'q') > 120 then raise exception 'Write the question, under 120 characters'; end if;
    if jsonb_typeof(q->'options') <> 'array' or jsonb_array_length(q->'options') not between 2 and 8 then raise exception 'Give 2 to 8 answers'; end if;
    for o in select btrim(x) from jsonb_array_elements_text(q->'options') x loop
      if o = '' or length(o) > 40 then raise exception 'Keep each answer under 40 characters'; end if;
      if opts ? o then raise exception 'Each answer once'; end if;
      opts := opts || to_jsonb(o);
    end loop;
    q := jsonb_build_object('q', btrim(q->>'q'), 'options', opts);
  else
    q := null;
  end if;
  update publications set
    byline = case when v ? 'byline' then btrim(coalesce(v->>'byline', '')) else byline end,
    signup_question = case when v ? 'signup_question' then q else signup_question end,
    recommendable = coalesce((v->>'recommendable')::boolean, recommendable)
  where topic_id = p_topic;
end;
$$;

-- Home: the four numbers and the Grow checklist. Members.
create or replace function public.publication_home(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  posts_sent uuid[];
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  select coalesce(array_agg(e.id), '{}') into posts_sent from emails e
  where e.topic_id = p_topic and e.kind = 'broadcast' and e.status in ('sending', 'sent') and issue_sent_at(e.id) > now() - interval '90 days';
  return jsonb_build_object(
    'subscribers', (select count(*) from subscriptions where topic_id = p_topic and status = 'subscribed'),
    'gained_30', (select count(*) from subscription_events where topic_id = p_topic and kind = 'joined' and at > now() - interval '30 days'),
    'lost_30', (select count(*) from subscription_events where topic_id = p_topic and kind = 'left' and at > now() - interval '30 days'),
    'views_30', coalesce((select sum(v.n) from post_views v join emails e on e.id = v.email_id where e.topic_id = p_topic and v.day > current_date - 30), 0),
    'views_prev', coalesce((select sum(v.n) from post_views v join emails e on e.id = v.email_id where e.topic_id = p_topic and v.day > current_date - 60 and v.day <= current_date - 30), 0),
    'sent_90', (select count(*) from email_messages m where m.email_id = any (posts_sent) and m.sent_at is not null),
    'opened_90', (select count(*) from email_messages m where m.email_id = any (posts_sent) and m.first_open_at is not null and not coalesce(m.bot_open, false)),
    'paid', (select count(*) from paid_subscriptions s where s.topic_id = p_topic and paid_now(s) and s.plan <> 'gift'),
    'monthly_cents', coalesce((
      select sum(case s.plan when 'monthly' then s.amount_cents when 'gift' then 0 else s.amount_cents / 12 end)
      from paid_subscriptions s where s.topic_id = p_topic and paid_now(s)), 0),
    'currency', coalesce((select currency from publication_plans where topic_id = p_topic), 'usd'),
    'steps', jsonb_build_object(
      'domain', exists (select 1 from sending_domains d where d.workspace_id = p.workspace_id and d.status = 'verified'),
      'signup', exists (select 1 from subscription_events e where e.topic_id = p_topic and e.kind = 'joined' and e.source in ('archive', 'embed', 'api', 'post', 'referral', 'recommendation', 'form')),
      'welcome', exists (select 1 from workflows w where w.id = p.welcome_workflow and w.status = 'live'),
      'recommend', exists (select 1 from publication_recommendations r where r.from_topic = p_topic),
      'paid', coalesce((select paid_on from publication_plans where topic_id = p_topic), false)
    )
  );
end;
$$;

-- How engaged a reader is: of the last 5 posts sent to them, how many they opened (null when fewer than 2 went out).
create or replace function public.reader_engagement(p_topic uuid, p_contact uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when count(*) < 2 then null else round(5.0 * count(*) filter (where opened) / count(*))::int end
  from (
    select m.first_open_at is not null and not coalesce(m.bot_open, false) opened
    from email_messages m join emails e on e.id = m.email_id
    where m.contact_id = p_contact and e.topic_id = p_topic and e.kind = 'broadcast' and m.sent_at is not null
    order by m.sent_at desc limit 5
  ) x;
$$;

-- Where a reader came from, in words the page shows: the latest join's source, and for a post, referral or
-- recommendation, which one.
create or replace function public.reader_came_from(p_topic uuid, p_contact uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('source', e.source, 'at', e.at,
           'post', (select subject from emails where id = e.email_id),
           'referrer', (select coalesce(nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''), c.email) from contacts c where c.id = e.referrer),
           'via', (select t.name from topics t where t.id = e.via_topic))
  from subscription_events e where e.topic_id = p_topic and e.contact_id = p_contact and e.kind = 'joined'
  order by e.at desc limit 1;
$$;

-- Subscribers: p_filter all | paid | engaged | quiet; p_q matches email or name. Members.
create or replace function public.publication_subscribers(p_topic uuid, p_q text, p_filter text, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  lim int := least(greatest(coalesce(p_limit, 50), 1), 5000);
  q text := nullif(btrim(coalesce(p_q, '')), '');
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  return (
    with base as (
      select c.id, c.email, c.first_name, c.last_name, s.at,
             reader_engagement(p_topic, c.id) eng,
             exists (select 1 from paid_subscriptions ps where ps.topic_id = p_topic and ps.contact_id = c.id and paid_now(ps)) paid,
             (select plan from paid_subscriptions ps where ps.topic_id = p_topic and ps.contact_id = c.id and paid_now(ps)) plan
      from subscriptions s join contacts c on c.id = s.contact_id and c.deleted_at is null
      where s.topic_id = p_topic and s.status = 'subscribed'
        and (q is null or c.email ilike '%' || q || '%' or concat_ws(' ', c.first_name, c.last_name) ilike '%' || q || '%')
    ), f as (
      select * from base
      where coalesce(p_filter, 'all') = 'all'
         or (p_filter = 'paid' and paid)
         or (p_filter = 'engaged' and eng >= 4)
         or (p_filter = 'quiet' and eng is not null and eng <= 1)
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object('contact_id', x.id, 'email', x.email, 'name', nullif(btrim(concat_ws(' ', x.first_name, x.last_name)), ''),
                 'joined', x.at, 'engagement', x.eng, 'paid', x.paid, 'plan', x.plan, 'came_from', reader_came_from(p_topic, x.id)) order by x.at desc)
        from (select * from f order by at desc limit lim offset greatest(coalesce(p_offset, 0), 0)) x
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- One reader: numbers, answer, plan and what they did, newest first (40 at most). Members.
create or replace function public.publication_subscriber(p_topic uuid, p_contact uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  c contacts;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  select * into c from contacts where id = p_contact and workspace_id = p.workspace_id;
  if c.id is null then raise exception 'Reader not found'; end if;
  return jsonb_build_object(
    'contact_id', c.id, 'email', c.email, 'name', nullif(btrim(concat_ws(' ', c.first_name, c.last_name)), ''),
    'place', nullif(concat_ws(', ', nullif(c.region, ''), nullif(c.country, '')), ''),
    'status', (select status from subscriptions where topic_id = p_topic and contact_id = c.id),
    'engagement', reader_engagement(p_topic, c.id),
    'came_from', reader_came_from(p_topic, c.id),
    'answer', (select answer from newsletter_answers where topic_id = p_topic and contact_id = c.id),
    'paid', (select jsonb_build_object('plan', s.plan, 'status', s.status, 'now', paid_now(s), 'amount_cents', s.amount_cents, 'until', s.current_period_end, 'since', s.started_at)
             from paid_subscriptions s where s.topic_id = p_topic and s.contact_id = c.id),
    'sent', (select count(*) from email_messages m join emails e on e.id = m.email_id where m.contact_id = c.id and e.topic_id = p_topic and m.sent_at is not null),
    'opened', (select count(*) from email_messages m join emails e on e.id = m.email_id where m.contact_id = c.id and e.topic_id = p_topic and m.first_open_at is not null and not coalesce(m.bot_open, false)),
    'clicked', (select count(*) from email_messages m join emails e on e.id = m.email_id where m.contact_id = c.id and e.topic_id = p_topic and m.first_click_at is not null),
    'referred', (select count(distinct contact_id) from subscription_events where topic_id = p_topic and referrer = c.id and kind = 'joined'),
    'events', coalesce((
      select jsonb_agg(x order by (x->>'at')::timestamptz desc) from (
        select x from (
          select jsonb_build_object('kind', e.kind, 'at', e.at, 'source', e.source, 'post', (select subject from emails where id = e.email_id)) x
          from subscription_events e where e.topic_id = p_topic and e.contact_id = c.id
          union all
          select jsonb_build_object('kind', 'opened', 'at', m.first_open_at, 'post', e.subject)
          from email_messages m join emails e on e.id = m.email_id
          where m.contact_id = c.id and e.topic_id = p_topic and m.first_open_at is not null and not coalesce(m.bot_open, false)
          union all
          select jsonb_build_object('kind', 'clicked', 'at', m.first_click_at, 'post', e.subject)
          from email_messages m join emails e on e.id = m.email_id where m.contact_id = c.id and e.topic_id = p_topic and m.first_click_at is not null
          union all
          select jsonb_build_object('kind', 'liked', 'at', l.at, 'post', e.subject)
          from post_likes l join emails e on e.id = l.email_id where l.contact_id = c.id and e.topic_id = p_topic
          union all
          select jsonb_build_object('kind', 'commented', 'at', k.at, 'post', e.subject, 'body', left(k.body, 200))
          from post_comments k join emails e on e.id = k.email_id where k.contact_id = c.id and k.topic_id = p_topic
          union all
          select jsonb_build_object('kind', 'referred', 'at', e.at, 'who', coalesce(nullif(btrim(concat_ws(' ', f.first_name, f.last_name)), ''), f.email))
          from subscription_events e join contacts f on f.id = e.contact_id where e.topic_id = p_topic and e.referrer = c.id and e.kind = 'joined'
          union all
          select jsonb_build_object('kind', case when s.plan = 'gift' then 'gift' else 'paid' end, 'at', s.started_at, 'plan', s.plan)
          from paid_subscriptions s where s.topic_id = p_topic and s.contact_id = c.id
          union all
          select jsonb_build_object('kind', 'canceled', 'at', s.canceled_at)
          from paid_subscriptions s where s.topic_id = p_topic and s.contact_id = c.id and s.canceled_at is not null
        ) y order by (x->>'at')::timestamptz desc limit 40
      ) z
    ), '[]'::jsonb)
  );
end;
$$;

-- Stats for the last p_days (7, 30 or 90) and the same span before, for the changes. Members.
create or replace function public.publication_stats(p_topic uuid, p_days int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  days int := case when p_days in (7, 30, 90) then p_days else 30 end;
  since timestamptz := date_trunc('day', now()) - make_interval(days => days - 1);
  before timestamptz := since - make_interval(days => days);
  step int := case when days = 90 then 3 else 1 end;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'days', days,
    'subscribers', (select count(*) from subscriptions where topic_id = p_topic and status = 'subscribed'),
    'joined', (select count(*) from subscription_events where topic_id = p_topic and kind = 'joined' and at >= since),
    'joined_prev', (select count(*) from subscription_events where topic_id = p_topic and kind = 'joined' and at >= before and at < since),
    'left', (select count(*) from subscription_events where topic_id = p_topic and kind = 'left' and at >= since),
    'views', coalesce((select sum(v.n) from post_views v join emails e on e.id = v.email_id where e.topic_id = p_topic and v.day >= since::date), 0),
    'views_prev', coalesce((select sum(v.n) from post_views v join emails e on e.id = v.email_id where e.topic_id = p_topic and v.day >= before::date and v.day < since::date), 0),
    'sent', (select count(*) from email_messages m join emails e on e.id = m.email_id where e.topic_id = p_topic and e.kind = 'broadcast' and m.sent_at >= since),
    'opened', (select count(*) from email_messages m join emails e on e.id = m.email_id where e.topic_id = p_topic and e.kind = 'broadcast' and m.sent_at >= since and m.first_open_at is not null and not coalesce(m.bot_open, false)),
    'sent_prev', (select count(*) from email_messages m join emails e on e.id = m.email_id where e.topic_id = p_topic and e.kind = 'broadcast' and m.sent_at >= before and m.sent_at < since),
    'opened_prev', (select count(*) from email_messages m join emails e on e.id = m.email_id where e.topic_id = p_topic and e.kind = 'broadcast' and m.sent_at >= before and m.sent_at < since and m.first_open_at is not null and not coalesce(m.bot_open, false)),
    'revenue_cents', coalesce((select sum(amount_cents) from paid_events where topic_id = p_topic and at >= since), 0),
    'revenue_prev', coalesce((select sum(amount_cents) from paid_events where topic_id = p_topic and at >= before and at < since), 0),
    'currency', coalesce((select currency from publication_plans where topic_id = p_topic), 'usd'),
    -- New subscribers by day (by 3 days over 90): free joins and readers who started paying.
    'series', (
      select jsonb_agg(jsonb_build_object('d', g.d::date,
               'free', (select count(*) from subscription_events e where e.topic_id = p_topic and e.kind = 'joined' and e.at >= g.d and e.at < g.d + make_interval(days => step)),
               'paid', (select count(*) from paid_subscriptions s where s.topic_id = p_topic and s.plan <> 'gift' and s.started_at >= g.d and s.started_at < g.d + make_interval(days => step))) order by g.d)
      from generate_series(since, date_trunc('day', now()), make_interval(days => step)) g(d)
    ),
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'subject', x.subject, 'at', x.at, 'views', x.views, 'sent', x.sent, 'opened', x.opened, 'likes', x.likes, 'joined', x.joined) order by x.at desc)
      from (
        select e.id, e.subject, post_at(e.id) at,
               coalesce((select sum(n) from post_views v where v.email_id = e.id), 0)::int views,
               (select count(*) from email_messages m where m.email_id = e.id and m.sent_at is not null)::int sent,
               (select count(*) from email_messages m where m.email_id = e.id and m.first_open_at is not null and not coalesce(m.bot_open, false))::int opened,
               (select count(*) from post_likes l where l.email_id = e.id)::int likes,
               (select count(*) from subscription_events s where s.email_id = e.id and s.kind = 'joined')::int joined
        from emails e
        where e.topic_id = p_topic and e.kind = 'broadcast' and e.status <> 'draft' and e.status <> 'archived' and e.resend_of is null
          and post_at(e.id) >= since and post_at(e.id) <= now()
        limit 50
      ) x
    ), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('source', source, 'n', n) order by n desc)
      from (select source, count(*) n from subscription_events where topic_id = p_topic and kind = 'joined' and at >= since group by source) s
    ), '[]'::jsonb)
  );
end;
$$;

-- What Tia reads for post ideas and the stats note: the last 10 posts with their numbers. Service only.
create or replace function public.publication_ai_input(p_topic uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', (select name from topics where id = p_topic),
    'description', (select description from publications where topic_id = p_topic),
    'posts', coalesce((
      select jsonb_agg(jsonb_build_object('title', x.subject, 'subtitle', x.preheader, 'at', x.at, 'sent', x.sent, 'opened', x.opened, 'views', x.views, 'likes', x.likes, 'joined', x.joined) order by x.at desc)
      from (
        select e.subject, coalesce(e.preheader, '') preheader, post_at(e.id) at,
               (select count(*) from email_messages m where m.email_id = e.id and m.sent_at is not null) sent,
               (select count(*) from email_messages m where m.email_id = e.id and m.first_open_at is not null and not coalesce(m.bot_open, false)) opened,
               coalesce((select sum(n) from post_views v where v.email_id = e.id), 0) views,
               (select count(*) from post_likes l where l.email_id = e.id) likes,
               (select count(*) from subscription_events s where s.email_id = e.id and s.kind = 'joined') joined
        from emails e where e.topic_id = p_topic and e.kind = 'broadcast' and e.status in ('sending', 'sent') and e.resend_of is null
          and post_at(e.id) <= now()
        order by post_at(e.id) desc nulls last limit 10
      ) x
    ), '[]'::jsonb)
  );
$$;

-- People added to a newsletter by the team (Subscribers › Add, an import): each contact of the workspace joins, with
-- the source 'manual' or 'import'. Returns how many joined now. Service only: the web app checks the member and
-- that they agreed to get email.
create or replace function public.publication_join_many(p_topic uuid, p_contacts uuid[], p_source text) returns int
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null then raise exception 'Newsletter not found'; end if;
  if p_source not in ('manual', 'import') then raise exception 'Unknown source'; end if;
  return (select count(*) from contacts c where c.id = any(coalesce(p_contacts, '{}')) and c.workspace_id = ws and c.deleted_at is null
          and newsletter_join(p_topic, c.id, p_source));
end;
$$;

-- The team takes a reader off a newsletter (the reader's drawer). Members.
create or replace function public.publication_remove(p_topic uuid, p_contact uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  update subscriptions set status = 'unsubscribed', at = now() where topic_id = p_topic and contact_id = p_contact and status = 'subscribed';
end;
$$;

revoke execute on function public.publication_more_save(uuid, jsonb) from public, anon;
revoke execute on function public.publication_join_many(uuid, uuid[], text) from public, anon, authenticated;
revoke execute on function public.publication_remove(uuid, uuid) from public, anon;
grant execute on function public.publication_join_many(uuid, uuid[], text) to service_role;
grant execute on function public.publication_remove(uuid, uuid) to authenticated, service_role;
revoke execute on function public.publication_home(uuid) from public, anon;
revoke execute on function public.reader_engagement(uuid, uuid) from public, anon;
revoke execute on function public.reader_came_from(uuid, uuid) from public, anon;
revoke execute on function public.publication_subscribers(uuid, text, text, int, int) from public, anon;
revoke execute on function public.publication_subscriber(uuid, uuid) from public, anon;
revoke execute on function public.publication_stats(uuid, int) from public, anon;
revoke execute on function public.publication_ai_input(uuid) from public, anon, authenticated;
grant execute on function public.publication_more_save(uuid, jsonb) to authenticated, service_role;
grant execute on function public.publication_home(uuid) to authenticated, service_role;
grant execute on function public.reader_engagement(uuid, uuid) to service_role;
grant execute on function public.reader_came_from(uuid, uuid) to service_role;
grant execute on function public.publication_subscribers(uuid, text, text, int, int) to authenticated, service_role;
grant execute on function public.publication_subscriber(uuid, uuid) to authenticated, service_role;
grant execute on function public.publication_stats(uuid, int) to authenticated, service_role;
grant execute on function public.publication_ai_input(uuid) to service_role;
