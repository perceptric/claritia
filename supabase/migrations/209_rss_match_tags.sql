-- RSS category match reads the tags table (202) in place of contacts.fields.tags (docs/transactional-newsletter-v4-plan.md
-- K9, K18). Both were built side by side; tags added, renamed or merged in Audiences › Tags now count for the match.

create or replace function public.rss_match_list(p_email uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  f rss_feeds;
  p publications;
  cats text[];
  lid uuid;
  lname text;
begin
  select fe.* into f from rss_items i join rss_feeds fe on fe.id = i.feed_id where i.used_in_email_id = p_email limit 1;
  if f.id is null or not f.match_tags then return null; end if;
  select * into p from publications where topic_id = f.topic_id;
  select coalesce(array_agg(distinct lower(c)), '{}') into cats from rss_items i, unnest(i.categories) c where i.used_in_email_id = p_email;
  lname := left('RSS match ' || coalesce(nullif(f.name, ''), regexp_replace(f.url, '^https?://([^/]+).*$', '\1')), 70) || ' ' || left(f.id::text, 6);
  perform pg_advisory_xact_lock(hashtextextended('rss-match:' || f.id::text, 0));
  select id into lid from lists where workspace_id = f.workspace_id and lower(name) = lower(lname);
  if lid is null then
    insert into lists (workspace_id, name, created_by) values (f.workspace_id, lname, f.created_by) returning id into lid;
  end if;
  delete from list_members where list_id = lid;
  insert into list_members (list_id, contact_id, workspace_id)
  select lid, s.contact_id, f.workspace_id
  from subscriptions s join contacts c on c.id = s.contact_id and c.deleted_at is null
  where s.topic_id = f.topic_id and s.status = 'subscribed'
    and exists (select 1 from contact_tags ct join tags g on g.id = ct.tag_id where ct.contact_id = c.id and lower(g.name) = any (cats))
  on conflict do nothing;
  return lid;
end;
$$;

notify pgrst, 'reload schema';
