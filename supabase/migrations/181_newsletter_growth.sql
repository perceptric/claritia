-- Newsletters, part N4 (docs/newsletter-plan.md): growth numbers.
--   subscription_events logs every join and every leave on a topic, with where the join came from: the newsletter's
--   own signup (archive, embed, api: clr.sub_source, 180), a form's consent box (the consent row written in the same
--   transaction), or anything else (manual). Rows that existed before this migration count as joined, source earlier.
--   publication_growth reads it for the Newsletters page: subscribers by day (worked back from today's count, so it is
--   right even for joins from before the log), gains and losses per issue, sources, and each issue's opens and clicks.

create table if not exists public.subscription_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete set null,
  kind text not null check (kind in ('joined', 'left')),
  source text not null check (length(source) <= 40),
  at timestamptz not null default now()
);
create index if not exists subscription_events_topic on public.subscription_events (topic_id, at);
alter table public.subscription_events enable row level security;
create policy "members read" on public.subscription_events for select using (is_member(workspace_id));
revoke all on public.subscription_events from anon;
revoke insert, update, delete on public.subscription_events from authenticated;

create or replace function public.subscription_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  src text := nullif(current_setting('clr.sub_source', true), '');
  c text;
begin
  if new.status = 'subscribed' and (tg_op = 'INSERT' or old.status is distinct from 'subscribed') then
    if src is null then
      select source into c from consents where contact_id = new.contact_id and at = now() order by at desc limit 1;
      src := case when c = 'form' then 'form' when c like 'newsletter:%' then substr(c, 12) when c = 'import' then 'import' else 'manual' end;
    end if;
    insert into subscription_events (workspace_id, topic_id, contact_id, kind, source) values (new.workspace_id, new.topic_id, new.contact_id, 'joined', left(src, 40));
  elsif new.status <> 'subscribed' and tg_op = 'UPDATE' and old.status = 'subscribed' then
    insert into subscription_events (workspace_id, topic_id, contact_id, kind, source) values (new.workspace_id, new.topic_id, new.contact_id, 'left', 'unsubscribed');
  end if;
  return new;
end;
$$;

drop trigger if exists subscriptions_log on public.subscriptions;
create trigger subscriptions_log after insert or update of status on public.subscriptions
for each row execute function public.subscription_log();

insert into public.subscription_events (workspace_id, topic_id, contact_id, kind, source, at)
select s.workspace_id, s.topic_id, s.contact_id, 'joined', 'earlier', s.at
from public.subscriptions s
where s.status = 'subscribed'
  and not exists (select 1 from public.subscription_events e where e.topic_id = s.topic_id and e.contact_id = s.contact_id);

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
    -- The count at the end of each day: today's count, less what joined after that day, plus what left after it.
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
    -- Each sent issue, newest first: its numbers, and who joined or left from its send until the next issue's.
    'issues', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'subject', i.subject, 'at', i.at, 'hidden', i.archive_hidden,
               'sent', i.sent, 'opened', i.opened, 'clicked', i.clicked, 'unsubscribed', i.unsubscribed,
               'gained', (select count(*) from subscription_events e where e.topic_id = p_topic and e.kind = 'joined' and e.at >= i.at and (i.next_at is null or e.at < i.next_at)),
               'lost', (select count(*) from subscription_events e where e.topic_id = p_topic and e.kind = 'left' and e.at >= i.at and (i.next_at is null or e.at < i.next_at)))
             order by i.at desc)
      from (
        select x.*, lead(x.at) over (order by x.at) next_at
        from (
          select e.id, e.subject, e.archive_hidden, min(m.sent_at) at,
                 count(*) filter (where m.sent_at is not null) sent,
                 count(*) filter (where m.first_open_at is not null) opened,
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

revoke execute on function public.subscription_log() from public, anon, authenticated;
revoke execute on function public.publication_growth(uuid, int) from public, anon;
grant execute on function public.publication_growth(uuid, int) to authenticated, service_role;
