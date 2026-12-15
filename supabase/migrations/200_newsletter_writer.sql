-- The newsletter writer, snippets and post templates (docs/transactional-newsletter-v4-plan.md K1 to K3, docs/v4-kb.md).
--   snippets: the workspace's reusable parts. A block snippet is a list of email blocks (doc), put in a post as a
--     linked block; an inline snippet is a short text with values and conditions (text, src/lib/emails/snippets.ts),
--     put in a sentence. Both are filled in when a post is built for sending, and the send stores the built HTML, so
--     a sent post keeps a snippet as it was. Members read them and write them through snippet_save, _archive and
--     _duplicate; snippet_list adds how many unsent emails use each one.
--   post_poll_votes: one answer per reader and poll (a Poll block in a post), from a click in the email or the post's
--     page. A vote tags the reader poll:<post>:<answer>. Two different answers from one reader within 10 seconds are a
--     mail filter opening every link: both go. post_poll_results counts a poll's answers.
--   emails.kind gains 'template': a post template, for the whole workspace (topic_id null) or one newsletter.
--   emails.vars_needed: the built HTML asks for a reader's tags, plan, email or custom fields (Show to, inline
--     snippets). It's set from the HTML's <!--clr-vars--> mark; then each message of the email gets those values in
--     its vars when it's queued (email_messages_reader_vars), so the send fills them per reader.
-- Tags are read from contacts.fields->'tags' by reader_tag_names and written by reader_tag_set; a later migration
-- that moves tags to their own table replaces these two functions and nothing else changes.

-- Post templates -----------------------------------------------------------------------------------------------------

alter table public.emails drop constraint if exists emails_kind_check;
alter table public.emails add constraint emails_kind_check check (kind in ('broadcast', 'journey', 'one_to_one', 'test', 'system', 'transactional', 'template'));
create index if not exists emails_templates on public.emails (workspace_id, updated_at desc) where kind = 'template' and status <> 'archived';

-- Save a post (or anything) as a template (member). p_topic null: every newsletter of the workspace sees it.
create or replace function public.post_template_save(p_ws uuid, p_topic uuid, p_name text, p_subject text, p_preheader text, p_doc jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  nm text := left(btrim(coalesce(p_name, '')), 120);
  tid uuid;
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if nm = '' then raise exception 'Name the template.'; end if;
  if p_doc is null or jsonb_typeof(p_doc) <> 'object' or length(p_doc::text) > 400000 then raise exception 'This template can''t be saved.'; end if;
  if p_topic is not null and not exists (select 1 from publications where topic_id = p_topic and workspace_id = p_ws) then raise exception 'Newsletter not found'; end if;
  if (select count(*) from emails where workspace_id = p_ws and kind = 'template' and status <> 'archived') >= 200 then
    raise exception 'A workspace holds up to 200 templates. Delete one first.';
  end if;
  insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, created_by, updated_by, topic_id)
  values (p_ws, nm, 'template', left(btrim(coalesce(p_subject, '')), 300), left(btrim(coalesce(p_preheader, '')), 300), '', '', p_doc, 'draft', auth.uid(), auth.uid(), p_topic)
  returning id into tid;
  return tid;
end;
$$;

-- Delete a template (member). A post made from it has its own copy and stays as it is.
create or replace function public.post_template_delete(p_ws uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  delete from emails where id = p_id and workspace_id = p_ws and kind = 'template';
  if not found then raise exception 'Template not found'; end if;
end;
$$;

-- A new post from a template (member): the template's title, subtitle and blocks, as a draft in the newsletter.
create or replace function public.publication_issue_from(p_topic uuid, p_template uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  t emails;
  ws uuid := (select workspace_id from publications where topic_id = p_topic);
  eid uuid;
begin
  if ws is null or not is_member(ws) then raise exception 'Newsletter not found'; end if;
  select * into t from emails where id = p_template and workspace_id = ws and kind = 'template' and status <> 'archived'
    and (topic_id is null or topic_id = p_topic);
  if t.id is null then raise exception 'Template not found'; end if;
  eid := publication_issue_new(p_topic, coalesce(t.doc, '{}'::jsonb));
  update emails set subject = coalesce(t.subject, ''), preheader = coalesce(t.preheader, '') where id = eid;
  return eid;
end;
$$;

-- Snippets -----------------------------------------------------------------------------------------------------------

create table if not exists public.snippets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  kind text not null check (kind in ('block', 'inline')),
  -- A block snippet's blocks: { "blocks": [...] }, read through readEmailDoc's block rules when used.
  doc jsonb check (doc is null or (jsonb_typeof(doc) = 'object' and length(doc::text) <= 100000)),
  -- An inline snippet's text, in the snippet language.
  text text check (text is null or length(text) <= 5000),
  archived_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'block' and doc is not null) or (kind = 'inline' and text is not null))
);
create index if not exists snippets_ws on public.snippets (workspace_id, updated_at desc);
create unique index if not exists snippets_name on public.snippets (workspace_id, lower(name)) where archived_at is null;
alter table public.snippets enable row level security;
drop policy if exists "members read" on public.snippets;
create policy "members read" on public.snippets for select using (is_member(workspace_id));
revoke all on public.snippets from anon;
revoke insert, update, delete on public.snippets from authenticated;
grant select on public.snippets to authenticated;

-- Save a snippet (member): new when p_id is null. Its kind can't change. Returns { id, updated_at }.
create or replace function public.snippet_save(p_ws uuid, p_id uuid, p_name text, p_kind text, p_doc jsonb, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  nm text := left(btrim(coalesce(p_name, '')), 80);
  sid uuid;
  at timestamptz;
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if nm = '' then raise exception 'Name the snippet.'; end if;
  if p_kind not in ('block', 'inline') then raise exception 'Pick block or inline.'; end if;
  if p_kind = 'block' and (p_doc is null or jsonb_typeof(p_doc) <> 'object' or jsonb_typeof(p_doc->'blocks') is distinct from 'array') then
    raise exception 'This snippet can''t be saved. Reload and try again.';
  end if;
  if p_kind = 'block' and jsonb_array_length(p_doc->'blocks') > 40 then raise exception 'A snippet holds up to 40 blocks.'; end if;
  if p_kind = 'inline' and length(coalesce(p_text, '')) > 5000 then raise exception 'Keep a snippet under 5,000 characters.'; end if;
  if exists (select 1 from snippets where workspace_id = p_ws and lower(name) = lower(nm) and archived_at is null and id is distinct from p_id) then
    raise exception 'A snippet with that name is already here.';
  end if;
  if p_id is null then
    if (select count(*) from snippets where workspace_id = p_ws) >= 500 then raise exception 'A workspace holds up to 500 snippets.'; end if;
    insert into snippets (workspace_id, name, kind, doc, text, created_by, updated_by)
    values (p_ws, nm, p_kind, case when p_kind = 'block' then p_doc end, case when p_kind = 'inline' then coalesce(p_text, '') end, auth.uid(), auth.uid())
    returning id, updated_at into sid, at;
  else
    update snippets set name = nm, doc = case when kind = 'block' then p_doc else doc end, text = case when kind = 'inline' then coalesce(p_text, '') else text end,
      updated_by = auth.uid(), updated_at = now()
    where id = p_id and workspace_id = p_ws and kind = p_kind
    returning id, updated_at into sid, at;
    if sid is null then raise exception 'Snippet not found'; end if;
  end if;
  return jsonb_build_object('id', sid, 'updated_at', at);
end;
$$;

-- Archive or restore a snippet (member). A restored snippet whose name was taken meanwhile gets " (2)".
create or replace function public.snippet_archive(p_ws uuid, p_id uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  s snippets;
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into s from snippets where id = p_id and workspace_id = p_ws for update;
  if s.id is null then raise exception 'Snippet not found'; end if;
  if p_on then
    update snippets set archived_at = coalesce(archived_at, now()), updated_by = auth.uid(), updated_at = now() where id = p_id;
  else
    if exists (select 1 from snippets where workspace_id = p_ws and lower(name) = lower(s.name) and archived_at is null and id <> p_id) then
      s.name := left(s.name, 75) || ' (2)';
    end if;
    update snippets set archived_at = null, name = s.name, updated_by = auth.uid(), updated_at = now() where id = p_id;
  end if;
end;
$$;

-- A copy of a snippet (member), named "<name> copy" (then copy 2, 3 and on).
create or replace function public.snippet_duplicate(p_ws uuid, p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  s snippets;
  nm text;
  i int := 1;
  sid uuid;
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  select * into s from snippets where id = p_id and workspace_id = p_ws;
  if s.id is null then raise exception 'Snippet not found'; end if;
  nm := left(s.name, 72) || ' copy';
  while exists (select 1 from snippets where workspace_id = p_ws and lower(name) = lower(nm) and archived_at is null) loop
    i := i + 1;
    nm := left(s.name, 70) || ' copy ' || i;
  end loop;
  insert into snippets (workspace_id, name, kind, doc, text, created_by, updated_by)
  values (p_ws, nm, s.kind, s.doc, s.text, auth.uid(), auth.uid()) returning id into sid;
  return sid;
end;
$$;

-- The workspace's snippets with the number of unsent emails using each (member).
create or replace function public.snippet_list(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_ws is null or not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'kind', s.kind, 'doc', s.doc, 'text', s.text, 'archived_at', s.archived_at, 'updated_at', s.updated_at,
      'used', (select count(*) from emails e where e.workspace_id = p_ws and e.status = 'draft' and e.kind in ('broadcast', 'journey', 'template')
                 and e.doc is not null and position(s.id::text in e.doc::text) > 0)
    ) order by s.archived_at is not null, s.updated_at desc)
    from snippets s where s.workspace_id = p_ws), '[]'::jsonb);
end;
$$;

-- The snippets an email uses, for its build (server only).
create or replace function public.snippets_for(p_ws uuid, p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'kind', kind, 'doc', doc, 'text', text)), '[]'::jsonb)
  from snippets where workspace_id = p_ws and id = any (coalesce(p_ids, '{}')) and archived_at is null;
$$;

-- Tags --------------------------------------------------------------------------------------------------------------

-- A contact's tags, one string, comma between (the form Show to and inline snippets test).
create or replace function public.reader_tag_names(p_contact uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(string_agg(t, ',' order by t), '')
  from contacts c, jsonb_array_elements_text(case when jsonb_typeof(c.fields->'tags') = 'array' then c.fields->'tags' else '[]'::jsonb end) t
  where c.id = p_contact;
$$;

-- Add or take off one tag (lowercase, up to 60 characters; 100 tags at most).
create or replace function public.reader_tag_set(p_contact uuid, p_tag text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  tg text := left(lower(btrim(coalesce(p_tag, ''))), 60);
begin
  if tg = '' then return; end if;
  update contacts c set fields = jsonb_set(coalesce(c.fields, '{}'::jsonb), '{tags}', coalesce((
      select jsonb_agg(x order by x) from (
        select distinct x from jsonb_array_elements_text(case when jsonb_typeof(c.fields->'tags') = 'array' then c.fields->'tags' else '[]'::jsonb end) x
        where x <> tg
        union select tg where p_on
        limit 100) l), '[]'::jsonb))
  where c.id = p_contact;
end;
$$;

-- Polls -------------------------------------------------------------------------------------------------------------

create table if not exists public.post_poll_votes (
  email_id uuid not null references public.emails (id) on delete cascade,
  block_id text not null check (block_id ~ '^[a-z0-9]{1,24}$'),
  contact_id uuid not null references public.contacts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  answer int not null check (answer between 0 and 4),
  at timestamptz not null default now(),
  primary key (email_id, block_id, contact_id)
);
create index if not exists post_poll_votes_ws on public.post_poll_votes (workspace_id, at desc);
alter table public.post_poll_votes enable row level security;
drop policy if exists "members read" on public.post_poll_votes;
create policy "members read" on public.post_poll_votes for select using (is_member(workspace_id));
revoke all on public.post_poll_votes from anon;
revoke insert, update, delete on public.post_poll_votes from authenticated;
grant select on public.post_poll_votes to authenticated;

-- A poll's answers, from the email's blocks (the Poll widget with this id); null when there's none.
create or replace function public.post_poll_answers(p_email uuid, p_block text) returns jsonb
language sql stable security definer set search_path = public as $$
  select b->'props'->'answers'
  from emails e, jsonb_path_query(coalesce(e.doc, '{}'::jsonb), '$.sections[*].columns[*].blocks[*]') b
  where e.id = p_email and b->>'id' = p_block and b->>'type' = 'widget' and b->>'kind' = 'poll' and jsonb_typeof(b->'props'->'answers') = 'array'
  limit 1;
$$;

-- An answer's tag: poll:<first 8 of the post's id>:<the answer's words, as a slug>, or its number when it has none.
create or replace function public.post_poll_tag(p_email uuid, p_answers jsonb, p_answer int) returns text
language sql immutable set search_path = public as $$
  select 'poll:' || left(p_email::text, 8) || ':' || coalesce(nullif(left(trim(both '-' from regexp_replace(lower(coalesce(p_answers->>p_answer, '')), '[^a-z0-9]+', '-', 'g')), 30), ''), (p_answer + 1)::text);
$$;

-- Record one reader's answer (server only). A second, different answer from them inside 10 seconds is a mail filter
-- opening every link: the vote and its tag go and { machine: true } comes back. Otherwise the answer is kept (a
-- later answer replaces it) and the reader is tagged. Returns { ok, answer, machine }.
create or replace function public.post_poll_vote(p_email uuid, p_block text, p_contact uuid, p_answer int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails;
  answers jsonb := post_poll_answers(p_email, p_block);
  was post_poll_votes;
begin
  select * into e from emails where id = p_email;
  if e.id is null or answers is null or p_contact is null then return jsonb_build_object('ok', false); end if;
  if p_answer is null or p_answer < 0 or p_answer >= least(jsonb_array_length(answers), 5) then return jsonb_build_object('ok', false); end if;
  if not exists (select 1 from contacts where id = p_contact and workspace_id = e.workspace_id) then return jsonb_build_object('ok', false); end if;
  perform pg_advisory_xact_lock(hashtextextended('poll:' || p_email || ':' || p_block || ':' || p_contact, 0));
  select * into was from post_poll_votes where email_id = p_email and block_id = p_block and contact_id = p_contact;
  if was.email_id is not null and was.answer <> p_answer and was.at > now() - interval '10 seconds' then
    delete from post_poll_votes where email_id = p_email and block_id = p_block and contact_id = p_contact;
    perform reader_tag_set(p_contact, post_poll_tag(p_email, answers, was.answer), false);
    return jsonb_build_object('ok', false, 'machine', true);
  end if;
  if was.email_id is not null and was.answer <> p_answer then perform reader_tag_set(p_contact, post_poll_tag(p_email, answers, was.answer), false); end if;
  insert into post_poll_votes (email_id, block_id, contact_id, workspace_id, answer) values (p_email, p_block, p_contact, e.workspace_id, p_answer)
  on conflict (email_id, block_id, contact_id) do update set answer = excluded.answer, at = case when post_poll_votes.answer = excluded.answer then post_poll_votes.at else now() end;
  perform reader_tag_set(p_contact, post_poll_tag(p_email, answers, p_answer), true);
  return jsonb_build_object('ok', true, 'answer', p_answer);
end;
$$;

-- A vote from a reader signed in to the post's page (server only, with the reader's session).
create or replace function public.post_poll_vote_reader(p_slug text, p_issue text, p_session text, p_block text, p_answer int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e emails := post_find(p_slug, p_issue);
  cid uuid := (reader_read(p_slug, p_session)->>'contact_id')::uuid;
begin
  if e.id is null then raise exception 'Post not found'; end if;
  if cid is null then raise exception 'Sign in to vote'; end if;
  -- The page's form can't be a mail filter: an earlier answer is simply replaced.
  update post_poll_votes set at = now() - interval '1 minute' where email_id = e.id and block_id = p_block and contact_id = cid and at > now() - interval '10 seconds';
  return post_poll_vote(e.id, p_block, cid, p_answer);
end;
$$;

-- A poll's counts per answer, and the reader's own answer when given. Members, or the server.
create or replace function public.post_poll_results(p_email uuid, p_block text, p_contact uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e emails;
  answers jsonb := post_poll_answers(p_email, p_block);
begin
  select * into e from emails where id = p_email;
  if e.id is null or answers is null then return null; end if;
  if auth.uid() is not null and not is_member(e.workspace_id) then return null; end if;
  return jsonb_build_object(
    'answers', answers,
    'counts', (select jsonb_agg((select count(*) from post_poll_votes v where v.email_id = p_email and v.block_id = p_block and v.answer = i) order by i) from generate_series(0, jsonb_array_length(answers) - 1) i),
    'total', (select count(*) from post_poll_votes v where v.email_id = p_email and v.block_id = p_block),
    'mine', (select answer from post_poll_votes v where v.email_id = p_email and v.block_id = p_block and v.contact_id = p_contact));
end;
$$;

-- A reader's values at send time --------------------------------------------------------------------------------------

alter table public.emails add column if not exists vars_needed boolean not null default false;

create or replace function public.emails_vars_needed() returns trigger
language plpgsql set search_path = public as $$
begin
  new.vars_needed := position('<!--clr-vars-->' in coalesce(new.html, '')) > 0;
  return new;
end;
$$;
drop trigger if exists emails_vars_needed on public.emails;
create trigger emails_vars_needed before insert or update of html on public.emails for each row execute function public.emails_vars_needed();

-- What Show to and inline snippets know about one reader: email, name, title, tags, plan (paid or free on the email's
-- newsletter) and each custom field as field.<key>. A message's own vars win over these.
create or replace function public.reader_vars(p_contact uuid, p_topic uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('email', c.email, 'first_name', c.first_name, 'last_name', c.last_name, 'title', c.title, 'tags', reader_tag_names(c.id),
           'plan', case when p_topic is not null and reader_paid(p_topic, c.id) then 'paid' else 'free' end)
         || coalesce((select jsonb_object_agg('field.' || k, left(v, 500)) from (
              select k, v from jsonb_each_text(case when jsonb_typeof(c.fields) = 'object' then c.fields else '{}'::jsonb end) f(k, v)
              where k ~ '^[a-z0-9_]{1,40}$' and k <> 'tags' limit 50) x), '{}'::jsonb)
  from contacts c where c.id = p_contact;
$$;

create or replace function public.email_messages_reader_vars() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  e record;
begin
  if new.contact_id is null then return new; end if;
  select vars_needed, topic_id into e from emails where id = new.email_id;
  if not coalesce(e.vars_needed, false) then return new; end if;
  new.vars := coalesce(reader_vars(new.contact_id, e.topic_id), '{}'::jsonb) || coalesce(new.vars, '{}'::jsonb);
  return new;
end;
$$;
drop trigger if exists email_messages_reader_vars on public.email_messages;
create trigger email_messages_reader_vars before insert on public.email_messages for each row execute function public.email_messages_reader_vars();

-- Grants ------------------------------------------------------------------------------------------------------------

revoke execute on function public.post_template_save(uuid, uuid, text, text, text, jsonb) from public, anon;
revoke execute on function public.post_template_delete(uuid, uuid) from public, anon;
revoke execute on function public.publication_issue_from(uuid, uuid) from public, anon;
revoke execute on function public.snippet_save(uuid, uuid, text, text, jsonb, text) from public, anon;
revoke execute on function public.snippet_archive(uuid, uuid, boolean) from public, anon;
revoke execute on function public.snippet_duplicate(uuid, uuid) from public, anon;
revoke execute on function public.snippet_list(uuid) from public, anon;
revoke execute on function public.snippets_for(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.reader_tag_names(uuid) from public, anon, authenticated;
revoke execute on function public.reader_tag_set(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.post_poll_answers(uuid, text) from public, anon, authenticated;
revoke execute on function public.post_poll_tag(uuid, jsonb, int) from public, anon, authenticated;
revoke execute on function public.post_poll_vote(uuid, text, uuid, int) from public, anon, authenticated;
revoke execute on function public.post_poll_vote_reader(text, text, text, text, int) from public, anon, authenticated;
revoke execute on function public.post_poll_results(uuid, text, uuid) from public, anon;
revoke execute on function public.reader_vars(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.emails_vars_needed() from public, anon, authenticated;
revoke execute on function public.email_messages_reader_vars() from public, anon, authenticated;
grant execute on function public.post_template_save(uuid, uuid, text, text, text, jsonb) to authenticated, service_role;
grant execute on function public.post_template_delete(uuid, uuid) to authenticated, service_role;
grant execute on function public.publication_issue_from(uuid, uuid) to authenticated, service_role;
grant execute on function public.snippet_save(uuid, uuid, text, text, jsonb, text) to authenticated, service_role;
grant execute on function public.snippet_archive(uuid, uuid, boolean) to authenticated, service_role;
grant execute on function public.snippet_duplicate(uuid, uuid) to authenticated, service_role;
grant execute on function public.snippet_list(uuid) to authenticated, service_role;
grant execute on function public.snippets_for(uuid, uuid[]) to service_role;
grant execute on function public.reader_tag_names(uuid) to service_role;
grant execute on function public.reader_tag_set(uuid, text, boolean) to service_role;
grant execute on function public.post_poll_answers(uuid, text) to service_role;
grant execute on function public.post_poll_vote(uuid, text, uuid, int) to service_role;
grant execute on function public.post_poll_vote_reader(text, text, text, text, int) to service_role;
grant execute on function public.post_poll_results(uuid, text, uuid) to authenticated, service_role;
grant execute on function public.reader_vars(uuid, uuid) to service_role;
