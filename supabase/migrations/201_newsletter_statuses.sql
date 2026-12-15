-- 201: Newsletter reader statuses, cold readers and engagement stars (docs/transactional-newsletter-v4-plan.md K7, K8;
-- docs/v4-ka.md).
--   subscriptions.status gains bounced, complained and blocked. A trigger on suppressions (034) sets them, and the
--     publication's list trigger (178) then takes the reader off the list, so they get no post and don't count.
--   Cold is a mark on a subscribed reader (cold_at), so cold readers stay on the list and keep getting posts.
--   last_engaged_at: the last open (machine opens left out, 183) or click on one of the newsletter's emails or its
--     win-back emails, set by a trigger on email_messages. An open or click clears cold.
--   newsletter_cold_mark (the newsletter_cold job, queued daily by newsletter_cold_due): marks readers cold who
--     joined over the window ago and haven't opened or clicked in it, and unsubscribes readers whose win-back ran
--     21 days (2 emails 7 days apart, then 14 days) without an open or click.
--   Stars (K8): reader_stars from last_engaged_at, when they joined and whether they pay, in the reader_star_rows
--     view. publication_readers lists readers by status and stars; publication_star_counts counts them for Stats.
--   Win them back: a list per newsletter and a workflow (made by /api/newsletters/winback with Tia's 2 emails).
--     newsletter_winback_start puts every cold reader on the list, which starts the workflow.

alter table public.subscriptions drop constraint if exists subscriptions_status_check;
alter table public.subscriptions add constraint subscriptions_status_check
  check (status in ('subscribed', 'unsubscribed', 'bounced', 'complained', 'blocked'));
alter table public.subscriptions add column if not exists last_engaged_at timestamptz;
alter table public.subscriptions add column if not exists cold_at timestamptz;
alter table public.subscriptions add column if not exists winback_at timestamptz;
create index if not exists subscriptions_engaged on public.subscriptions (topic_id, status, last_engaged_at);

alter table public.publications add column if not exists cold_days int not null default 90 check (cold_days between 30 and 365);
alter table public.publications add column if not exists skip_cold boolean not null default false;
alter table public.publications add column if not exists cold_checked_at timestamptz;
alter table public.publications add column if not exists winback_list uuid references public.lists (id) on delete set null;
alter table public.publications add column if not exists winback_workflow uuid references public.workflows (id) on delete set null;

-- What each reader last did, from what was sent before this migration.
update subscriptions s set last_engaged_at = x.at
from (
  select m.contact_id, e.topic_id,
         max(greatest(case when not coalesce(m.bot_open, false) then m.first_open_at end, m.first_click_at)) at
  from email_messages m join emails e on e.id = m.email_id
  where e.topic_id is not null and m.contact_id is not null and (m.first_open_at is not null or m.first_click_at is not null)
  group by m.contact_id, e.topic_id
) x
where x.contact_id = s.contact_id and x.topic_id = s.topic_id and x.at is not null and s.last_engaged_at is null;

-- An open or a click on a newsletter's email (or its win-back email) marks the reader engaged and not cold.
create or replace function public.subscription_engaged() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t uuid;
  wl uuid;
begin
  select e.topic_id into t from emails e where e.id = new.email_id;
  if t is null then
    select p.topic_id into t from workflow_emails we join publications p on p.winback_workflow = we.workflow_id
    where we.email_id = new.email_id limit 1;
  end if;
  if t is null then return new; end if;
  update subscriptions set last_engaged_at = greatest(coalesce(last_engaged_at, '-infinity'::timestamptz), now()), cold_at = null, winback_at = null
  where contact_id = new.contact_id and topic_id = t;
  -- Back from cold: off the win-back list, so a later round can take them again.
  select winback_list into wl from publications where topic_id = t;
  if wl is not null then delete from list_members where list_id = wl and contact_id = new.contact_id; end if;
  return new;
end;
$$;
drop trigger if exists email_messages_engaged on public.email_messages;
create trigger email_messages_engaged after update of first_open_at, first_click_at, bot_open on public.email_messages
for each row when (new.contact_id is not null and (
  (new.first_click_at is not null and old.first_click_at is null)
  or (new.first_open_at is not null and not new.bot_open and (old.first_open_at is null or old.bot_open))))
execute function public.subscription_engaged();

-- A bounce, complaint or block on an address takes its reader off every newsletter of the workspace.
create or replace function public.subscription_suppressed() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  st text := case when new.reason in ('bounced', 'cleaned') then 'bounced' when new.reason = 'complained' then 'complained'
                  when new.reason in ('manual', 'blocked') then 'blocked' end;
begin
  if st is null then return new; end if;
  update subscriptions s set status = st, at = now(), cold_at = null, winback_at = null
  from contacts c
  where c.workspace_id = new.workspace_id and c.email_clean = new.email_clean and s.contact_id = c.id and s.status = 'subscribed';
  return new;
end;
$$;
drop trigger if exists suppressions_subscriptions on public.suppressions;
create trigger suppressions_subscriptions after insert or update of reason on public.suppressions
for each row execute function public.subscription_suppressed();

-- Readers already bounced, complained or blocked.
update subscriptions s set status = case when x.reason in ('bounced', 'cleaned') then 'bounced' when x.reason = 'complained' then 'complained' else 'blocked' end,
  at = now()
from contacts c join suppressions x on x.workspace_id = c.workspace_id and x.email_clean = c.email_clean
where s.contact_id = c.id and s.status = 'subscribed' and x.reason in ('bounced', 'cleaned', 'complained', 'manual');

-- Stars (K8). Paid readers, and anyone who opened or clicked in 30 days, get 5. A reader who joined under 60 days
-- ago and hasn't opened yet gets 3, so new readers aren't counted as gone.
create or replace function public.reader_stars(p_last timestamptz, p_joined timestamptz, p_paid boolean, p_now timestamptz default now())
returns int
language sql immutable as $$
  select case
    when coalesce(p_paid, false) then 5
    when p_last >= p_now - interval '30 days' then 5
    when p_last >= p_now - interval '90 days' then 4
    when p_last >= p_now - interval '182 days' then 3
    when p_last >= p_now - interval '273 days' then 2
    when p_last is null and p_joined > p_now - interval '60 days' then 3
    else 1 end;
$$;

create or replace function public.reader_paid_now(p_topic uuid, p_contact uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from paid_subscriptions ps where ps.topic_id = p_topic and ps.contact_id = p_contact and paid_now(ps));
$$;

-- Each subscribed reader with their stars. Read inside the functions below; nobody reads it straight.
create or replace view public.reader_star_rows as
  select s.topic_id, s.contact_id, s.workspace_id, s.at joined, s.last_engaged_at, s.cold_at,
         reader_stars(s.last_engaged_at, s.at, reader_paid_now(s.topic_id, s.contact_id)) stars
  from subscriptions s where s.status = 'subscribed';
revoke all on public.reader_star_rows from public, anon, authenticated;
grant select on public.reader_star_rows to service_role;

-- A reader's status in words the page uses: subscribed, cold, pending, unsubscribed, bounced, complained, blocked.
create or replace function public.reader_status(p_status text, p_cold timestamptz) returns text
language sql immutable as $$
  select case when p_status = 'subscribed' and p_cold is not null then 'cold' else p_status end;
$$;

-- Readers: p_status active (subscribed and cold) | subscribed | cold | pending | unsubscribed | bounced | complained |
-- blocked | paid | all; stars at least / at most; p_sort joined | stars_desc | stars_asc; p_q matches email or name.
-- Members.
create or replace function public.publication_readers(p_topic uuid, p_q text, p_status text, p_stars_min int, p_stars_max int,
  p_sort text, p_limit int, p_offset int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  lim int := least(greatest(coalesce(p_limit, 50), 1), 5000);
  q text := nullif(btrim(coalesce(p_q, '')), '');
  st text := coalesce(nullif(p_status, ''), 'active');
  lo int := greatest(coalesce(p_stars_min, 1), 1);
  hi int := least(coalesce(p_stars_max, 5), 5);
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  if st not in ('active', 'subscribed', 'cold', 'pending', 'unsubscribed', 'bounced', 'complained', 'blocked', 'paid', 'all') then
    raise exception 'Unknown status';
  end if;
  return (
    with pend as (
      select n.contact_id, n.created_at from newsletter_unconfirmed_rows(p_topic) n
    ), subs as (
      select s.contact_id, s.at joined, reader_status(s.status, s.cold_at) status,
             case when s.status = 'subscribed' then reader_stars(s.last_engaged_at, s.at, reader_paid_now(p_topic, s.contact_id)) end stars
      from subscriptions s
      where s.topic_id = p_topic and not exists (select 1 from pend where pend.contact_id = s.contact_id)
      union all
      select contact_id, created_at, 'pending', null from pend
    ), base as (
      select c.id, c.email, c.first_name, c.last_name, x.joined, x.status, x.stars,
             (select plan from paid_subscriptions ps where ps.topic_id = p_topic and ps.contact_id = c.id and paid_now(ps) limit 1) plan
      from subs x join contacts c on c.id = x.contact_id and c.deleted_at is null
      where (q is null or c.email ilike '%' || q || '%' or concat_ws(' ', c.first_name, c.last_name) ilike '%' || q || '%')
    ), f as (
      select * from base
      where (st = 'all'
         or (st = 'active' and status in ('subscribed', 'cold'))
         or (st = 'paid' and plan is not null)
         or status = st)
        and (lo <= 1 and hi >= 5 or (stars between lo and hi))
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'rows', coalesce((
        select jsonb_agg(jsonb_build_object('contact_id', x.id, 'email', x.email, 'name', nullif(btrim(concat_ws(' ', x.first_name, x.last_name)), ''),
                 'joined', x.joined, 'status', x.status, 'stars', x.stars, 'paid', x.plan is not null, 'plan', x.plan,
                 'came_from', reader_came_from(p_topic, x.id)) order by x.o)
        from (
          select f.*, row_number() over (order by
                   case when p_sort = 'stars_desc' then -coalesce(stars, 0) when p_sort = 'stars_asc' then coalesce(stars, 6) end nulls last,
                   joined desc, id) o
          from f order by o limit lim offset greatest(coalesce(p_offset, 0), 0)
        ) x
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- One reader: 195's panel, with their status, stars, tags (202) and fields. Members.
create or replace function public.publication_reader(p_topic uuid, p_contact uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  s subscriptions;
  pending boolean;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  select * into s from subscriptions where topic_id = p_topic and contact_id = p_contact;
  pending := exists (select 1 from newsletter_unconfirmed_rows(p_topic) n where n.contact_id = p_contact);
  return publication_subscriber(p_topic, p_contact) || jsonb_build_object(
    'status', case when pending then 'pending' else reader_status(s.status, s.cold_at) end,
    'stars', case when s.status = 'subscribed' then reader_stars(s.last_engaged_at, s.at, reader_paid_now(p_topic, p_contact)) end,
    'last_engaged_at', s.last_engaged_at,
    'fields', (select fields - 'tags' from contacts where id = p_contact));
end;
$$;

-- How many readers have each star count, now and 30 days ago (worked out from the opens and clicks before then).
-- Members.
create or replace function public.publication_star_counts(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
  cut timestamptz := now() - interval '30 days';
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  return (
    with now_rows as (
      select stars from reader_star_rows where topic_id = p_topic
    ), then_rows as (
      select reader_stars(
               (select max(greatest(case when m.first_open_at < cut and not coalesce(m.bot_open, false) then m.first_open_at end,
                                    case when m.first_click_at < cut then m.first_click_at end))
                from email_messages m join emails e on e.id = m.email_id
                where m.contact_id = s.contact_id and e.topic_id = p_topic),
               s.at, reader_paid_now(p_topic, s.contact_id), cut) stars
      from subscriptions s where s.topic_id = p_topic and s.status = 'subscribed' and s.at < cut
    )
    select jsonb_build_object(
      'now', (select jsonb_agg((select count(*) from now_rows r where r.stars = g) order by g) from generate_series(1, 5) g),
      'before', (select jsonb_agg((select count(*) from then_rows r where r.stars = g) order by g) from generate_series(1, 5) g))
  );
end;
$$;

-- The cold readers card and the settings it reads. Members.
create or replace function public.publication_cold(p_topic uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  p publications;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  return jsonb_build_object(
    'cold_days', p.cold_days,
    'skip_cold', p.skip_cold,
    'cold', (select count(*) from subscriptions where topic_id = p_topic and status = 'subscribed' and cold_at is not null),
    'waiting', (select count(*) from subscriptions where topic_id = p_topic and status = 'subscribed' and cold_at is not null and winback_at is null),
    'winning_back', (select count(*) from subscriptions where topic_id = p_topic and status = 'subscribed' and winback_at is not null),
    'workflow', p.winback_workflow,
    'workflow_status', (select status from workflows where id = p.winback_workflow));
end;
$$;

-- Settings › Sending: the cold window (30 to 365 days) and Skip cold readers on every send. Owners, like
-- publication_save.
create or replace function public.publication_cold_save(p_topic uuid, p_cold_days int, p_skip_cold boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_owner(ws) then raise exception 'Only the workspace owner can change newsletters'; end if;
  if p_cold_days is null or p_cold_days not between 30 and 365 then raise exception 'Pick 30 to 365 days'; end if;
  update publications set cold_days = p_cold_days, skip_cold = coalesce(p_skip_cold, false) where topic_id = p_topic;
end;
$$;

-- Unsubscribe them now: every cold reader leaves. Returns how many. Members, like Remove in the reader's panel.
create or replace function public.newsletter_cold_unsubscribe(p_topic uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  n int;
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  update subscriptions set status = 'unsubscribed', at = now(), cold_at = null, winback_at = null
  where topic_id = p_topic and status = 'subscribed' and cold_at is not null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- The win-back list, made once per newsletter. Members (the winback route calls it as the person).
create or replace function public.newsletter_winback_list(p_topic uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  nm text;
  lname text;
  n int := 1;
  lid uuid;
begin
  select * into p from publications where topic_id = p_topic for update;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  if p.winback_list is not null and exists (select 1 from lists where id = p.winback_list) then return p.winback_list; end if;
  select name into nm from topics where id = p_topic;
  lname := left(nm, 62) || ' win back';
  while exists (select 1 from lists where workspace_id = p.workspace_id and lower(name) = lower(lname)) loop
    n := n + 1;
    lname := left(nm, 58) || ' win back ' || n;
  end loop;
  insert into lists (workspace_id, name, created_by) values (p.workspace_id, lname, auth.uid()) returning id into lid;
  update publications set winback_list = lid where topic_id = p_topic;
  return lid;
end;
$$;

-- Keep the win-back workflow made for this newsletter. Members.
create or replace function public.newsletter_winback_save(p_topic uuid, p_workflow uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  if not exists (select 1 from workflows where id = p_workflow and workspace_id = ws) then raise exception 'Workflow not found'; end if;
  update publications set winback_workflow = p_workflow where topic_id = p_topic;
end;
$$;

-- Win them back: every cold reader not already in a round goes on the list (which starts the live workflow) and
-- gets winback_at. Returns how many. Members.
create or replace function public.newsletter_winback_start(p_topic uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  n int;
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null or not is_member(p.workspace_id) then raise exception 'Newsletter not found'; end if;
  if p.winback_list is null or not exists (select 1 from workflows where id = p.winback_workflow and status = 'live') then
    raise exception 'Turn on the win-back workflow first';
  end if;
  with picked as (
    update subscriptions set winback_at = now()
    where topic_id = p_topic and status = 'subscribed' and cold_at is not null and winback_at is null
    returning contact_id, workspace_id
  ), added as (
    insert into list_members (list_id, contact_id, workspace_id)
    select p.winback_list, contact_id, workspace_id from picked
    on conflict (list_id, contact_id) do nothing
    returning 1
  )
  select count(*) into n from picked;
  return n;
end;
$$;

-- The daily check for one newsletter (the newsletter_cold job). Returns what it did.
create or replace function public.newsletter_cold_mark(p_topic uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  win interval;
  marked int;
  gone int;
begin
  select * into p from publications where topic_id = p_topic for update;
  if p.topic_id is null then return jsonb_build_object('marked', 0, 'unsubscribed', 0); end if;
  win := make_interval(days => p.cold_days);
  update subscriptions s set cold_at = now()
  where s.topic_id = p_topic and s.status = 'subscribed' and s.cold_at is null
    and s.at < now() - win and coalesce(s.last_engaged_at, '-infinity'::timestamptz) < now() - win
    and not reader_paid_now(p_topic, s.contact_id);
  get diagnostics marked = row_count;
  -- A win-back that ran its course: 2 emails 7 days apart, then 14 days. Still cold, so they leave.
  with done as (
    update subscriptions set status = 'unsubscribed', at = now(), cold_at = null, winback_at = null
    where topic_id = p_topic and status = 'subscribed' and cold_at is not null and winback_at < now() - interval '21 days'
    returning contact_id
  ), off as (
    delete from list_members where list_id = p.winback_list and contact_id in (select contact_id from done) returning 1
  )
  select count(*) into gone from done;
  update publications set cold_checked_at = now() where topic_id = p_topic;
  return jsonb_build_object('marked', marked, 'unsubscribed', gone);
end;
$$;

-- Queue the daily check for each newsletter not checked in 23 hours. Run hourly (pg_cron, or the worker's timer).
create or replace function public.newsletter_cold_due() returns int
language plpgsql security definer set search_path = public as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select topic_id, workspace_id from publications
    where cold_checked_at is null or cold_checked_at < now() - interval '23 hours'
    order by cold_checked_at nulls first limit 5000
  loop
    perform enqueue_job(r.workspace_id, 'newsletter_cold', r.topic_id::text, jsonb_build_object('topic', r.topic_id, 'lane', 'bulk'), 0, 3);
    n := n + 1;
  end loop;
  return n;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('claritia-newsletter-cold', '41 * * * *', 'select public.newsletter_cold_due()');
  end if;
end $$;

-- Resend the confirm email to some readers waiting to confirm (the panel and the bulk action): each at most once a
-- day. Returns what the route needs to build the emails. Service only; the route checks membership first.
create or replace function public.newsletter_resend_some(p_topic uuid, p_contacts uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p publications;
  toks text[];
begin
  select * into p from publications where topic_id = p_topic;
  if p.topic_id is null then raise exception 'Newsletter not found'; end if;
  perform pg_advisory_xact_lock(hashtextextended('newsletter-resend:' || p_topic::text, 0));
  with due as (
    select n.token from newsletter_unconfirmed_rows(p_topic) n
    where n.contact_id = any(coalesce(p_contacts, '{}'))
      and (n.resent_at is null or n.resent_at < now() - interval '1 day') and n.created_at < now() - interval '10 minutes'
    limit 1000
  ), marked as (
    update newsletter_pending x set resent_at = now() from due where x.token = due.token returning x.token
  )
  select array_agg(token) into toks from marked;
  return jsonb_build_object('name', (select name from topics where id = p_topic), 'logo_url', p.logo_url, 'confirm_subject', p.confirm_subject,
                            'confirm_text', p.confirm_text, 'tokens', to_jsonb(coalesce(toks, '{}'::text[])));
end;
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array['subscription_engaged()', 'subscription_suppressed()', 'reader_paid_now(uuid, uuid)', 'newsletter_cold_mark(uuid)',
    'newsletter_cold_due()', 'newsletter_resend_some(uuid, uuid[])'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', fn);
  end loop;
  foreach fn in array array['reader_paid_now(uuid, uuid)', 'newsletter_cold_mark(uuid)', 'newsletter_cold_due()', 'newsletter_resend_some(uuid, uuid[])'] loop
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
  foreach fn in array array['publication_readers(uuid, text, text, int, int, text, int, int)', 'publication_reader(uuid, uuid)',
    'publication_star_counts(uuid)', 'publication_cold(uuid)', 'publication_cold_save(uuid, int, boolean)', 'newsletter_cold_unsubscribe(uuid)',
    'newsletter_winback_list(uuid)', 'newsletter_winback_save(uuid, uuid)', 'newsletter_winback_start(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated, service_role', fn);
  end loop;
end $$;
grant execute on function public.reader_stars(timestamptz, timestamptz, boolean, timestamptz) to authenticated, service_role;
grant execute on function public.reader_status(text, timestamptz) to authenticated, service_role;

notify pgrst, 'reload schema';
