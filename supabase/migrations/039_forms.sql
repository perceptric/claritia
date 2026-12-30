-- Forms (docs/form-fields.md): a form's questions, and what people sent. Questions point at contact fields, so an
-- answer lands on the contact like any other value, with 'form' as its source. A public submit comes through the
-- server only. Everything about one submit is saved together or not at all, and the same submission id counts once.

create table if not exists public.forms (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  status text not null default 'draft' check (status in ('draft', 'live')),
  -- [{ "key": "email" | "f.<custom key>", "label", "required", "tiles"?: true, "sort"?: ["<select field key>", …] }, …]
  fields jsonb not null check (jsonb_typeof(fields) = 'array' and length(fields::text) <= 40000),
  button text not null default 'Send' check (length(button) between 1 and 60),
  thanks text not null default 'Thanks. We''ll be in touch soon.' check (length(thanks) between 1 and 500),
  -- The email consent box's wording. Null shows no box.
  consent text check (length(consent) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists forms_ws on public.forms (workspace_id);
alter table public.forms enable row level security;
create policy "members read" on public.forms for select using (is_member(workspace_id));
revoke all on public.forms from anon;
revoke insert, update, delete on public.forms from authenticated;

-- The id is made in the visitor's browser, so a submit sent again after a dropped connection is the same row.
-- Erasing a contact removes what they sent.
create table if not exists public.form_submissions (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  contact_id uuid references public.contacts (id) on delete cascade,
  answers jsonb not null check (jsonb_typeof(answers) = 'array'),
  page text check (length(page) <= 2000),
  at timestamptz not null default now()
);
create index if not exists form_submissions_form on public.form_submissions (form_id, at desc);
create index if not exists form_submissions_contact on public.form_submissions (contact_id);
alter table public.form_submissions enable row level security;
create policy "members read" on public.form_submissions for select using (is_member(workspace_id));
revoke all on public.form_submissions from anon;
revoke insert, update, delete on public.form_submissions from authenticated;

-- What AI answered for the same text and the same options, so it's never asked twice. Holds a hash, never the text.
create table if not exists public.form_sort_cache (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  picks jsonb not null check (jsonb_typeof(picks) = 'object'),
  at timestamptz not null default now(),
  primary key (workspace_id, hash)
);
alter table public.form_sort_cache enable row level security;
revoke all on public.form_sort_cache from anon, authenticated;

create or replace function public.form_save(p_ws uuid, p_id uuid, p_name text, p_status text, p_fields jsonb, p_button text, p_thanks text, p_consent text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  fid uuid;
begin
  if not is_member(p_ws) then
    raise exception 'Workspace not found';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'Give the form a name';
  end if;
  if jsonb_typeof(p_fields) is distinct from 'array' or jsonb_array_length(p_fields) > 40 then
    raise exception 'A form takes up to 40 questions';
  end if;
  if exists (select 1 from jsonb_array_elements(p_fields) f where coalesce(f->>'key', '') !~ '^(f\.)?[a-z][a-z0-9_]{0,39}$'
             or length(trim(coalesce(f->>'label', ''))) not between 1 and 200) then
    raise exception 'Every question needs a label';
  end if;
  if (select count(*) <> count(distinct f->>'key') from jsonb_array_elements(p_fields) f) then
    raise exception 'A field can be asked once';
  end if;
  if not exists (select 1 from jsonb_array_elements(p_fields) f where f->>'key' = 'email') then
    raise exception 'A form needs an email question';
  end if;
  if p_id is null then
    insert into forms (workspace_id, name, status, fields, button, thanks, consent)
    values (p_ws, trim(p_name), p_status, p_fields, trim(p_button), trim(p_thanks), nullif(trim(p_consent), ''))
    returning id into fid;
  else
    update forms set name = trim(p_name), status = p_status, fields = p_fields, button = trim(p_button), thanks = trim(p_thanks),
      consent = nullif(trim(p_consent), ''), updated_at = now()
    where id = p_id and workspace_id = p_ws returning id into fid;
    if fid is null then
      raise exception 'Form not found';
    end if;
  end if;
  return fid;
end;
$$;

create or replace function public.form_delete(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from forms where id = p_id and is_member(workspace_id);
  if not found then
    raise exception 'Form not found';
  end if;
end;
$$;

-- One submit, already cleaned by the server: the contact, consent with its exact wording, the event, and the AI sort
-- when the form has one. Returns { contact_id, fresh }. No company lookup starts from here.
create or replace function public.form_submit(p_form uuid, p_id uuid, p_contact jsonb, p_answers jsonb, p_page text, p_consented boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f forms%rowtype;
  s form_submissions%rowtype;
  cid uuid;
begin
  select * into f from forms where id = p_form and status = 'live';
  if f.id is null then
    raise exception 'Form not found';
  end if;
  -- A second copy of the same submit waits here until the first one is saved, then finds it.
  insert into form_submissions (id, workspace_id, form_id, answers, page)
  values (p_id, f.workspace_id, f.id, p_answers, p_page) on conflict (id) do nothing;
  if not found then
    select * into s from form_submissions where id = p_id and form_id = f.id;
    if s.id is null then
      raise exception 'Submission not found';
    end if;
    return jsonb_build_object('contact_id', s.contact_id, 'fresh', false);
  end if;

  -- Without the basis: an unticked box must not take back a consent given before.
  cid := (contacts_upsert(f.workspace_id, 'form', jsonb_build_array(p_contact - 'basis'))->'ids'->>0)::uuid;
  if cid is null then
    raise exception 'The contact was not saved';
  end if;
  update form_submissions set contact_id = cid where id = p_id;
  if p_consented and f.consent is not null then
    insert into consents (workspace_id, contact_id, channel, basis, status, source, wording)
    values (f.workspace_id, cid, 'email', 'opt_in', 'granted', 'form', f.consent);
  end if;
  insert into contact_events (workspace_id, contact_id, kind, data, source)
  values (f.workspace_id, cid, 'form.submitted', jsonb_strip_nulls(jsonb_build_object('form_id', f.id, 'form', f.name, 'page', p_page)), 'form');
  if exists (select 1 from jsonb_array_elements(f.fields) x where jsonb_typeof(x->'sort') = 'array' and x->'sort' <> '[]') then
    perform enqueue_job(f.workspace_id, 'form_sort', p_id::text, jsonb_build_object('submission_id', p_id));
  end if;
  return jsonb_build_object('contact_id', cid, 'fresh', true);
end;
$$;

-- AI's picks onto the contact, as source 'ai', which ranks last: it fills blanks and never replaces a person's, a
-- CRM's or a form's value. A contact removed meanwhile stays removed.
create or replace function public.form_sorted(p_submission uuid, p_fields jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  c contacts%rowtype;
begin
  select x.* into c from contacts x join form_submissions s on s.contact_id = x.id where s.id = p_submission and x.deleted_at is null for update of x;
  if c.id is null then
    return false;
  end if;
  perform contacts_upsert(c.workspace_id, 'ai', jsonb_build_array(jsonb_build_object('email_clean', c.email_clean, 'fields', p_fields)));
  return true;
end;
$$;

do $$
declare
  fn text;
begin
  foreach fn in array array['form_save(uuid, uuid, text, text, jsonb, text, text, text)', 'form_delete(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
  foreach fn in array array['form_submit(uuid, uuid, jsonb, jsonb, text, boolean)', 'form_sorted(uuid, jsonb)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', fn);
    execute format('grant execute on function public.%s to service_role', fn);
  end loop;
end $$;
