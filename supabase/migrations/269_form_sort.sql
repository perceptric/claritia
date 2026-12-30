-- 269: Describe your need (docs/smart-form-fields.md). A long answer can name up to three single choice contact fields;
-- once the fill has its contact, claritia-intel reads the answer with Haiku and fills the ones it's sure of.
--   form_sort_due   a fill that counts (never spam or a test) with such a question queues one form_sort job. A queue that
--                   fails never stops the fill.
--   form_sort_read  what the job reads: the answers, and the fields with their options as they are now.
--   form_sorted     saves the picks as source 'ai', which ranks last: it fills a blank or an older pick of its own and
--                   never replaces what a person, a CRM or a form set. A deleted contact stays deleted.
-- Safe to run twice.

create or replace function public.form_sort_due()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from form_versions v where v.form_id = new.form_id and v.version = new.form_version
             and jsonb_path_exists(v.body, '$.steps[*].fields[*].sort[0]')) then
    perform enqueue_job(new.workspace_id, 'form_sort', 'form_sort:' || new.id, jsonb_build_object('submission', new.id));
  end if;
  return null;
exception when others then
  raise warning 'form_sort not queued for %: %', new.id, sqlerrm;
  return null;
end;
$$;
drop trigger if exists form_sort_due on public.submissions;
-- A fill gets its contact just after it's saved, and one let out of Spam gets it before it stops being spam.
create trigger form_sort_due after update of contact_id, spam on public.submissions for each row
  when (new.contact_id is not null and not new.spam and not new.test and (old.contact_id is null or old.spam))
  execute function public.form_sort_due();

create or replace function public.form_sort_read(p_sid uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ws', s.workspace_id,
    'values', s."values",
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('key', q->'key', 'sort', q->'sort')), '[]')
                  from jsonb_path_query(v.body, '$.steps[*].fields[*]') q where jsonb_typeof(q->'sort') = 'array'),
    'fields', (select coalesce(jsonb_agg(jsonb_build_object('key', f.key, 'label', f.label, 'options', f.options)), '[]')
               from fields f where f.workspace_id = s.workspace_id and f.object = 'contact' and f.type = 'select'))
  from submissions s
  join contacts c on c.id = s.contact_id and c.deleted_at is null
  join form_versions v on v.form_id = s.form_id and v.version = s.form_version
  where s.id = p_sid and not s.spam and not s.test
$$;

create or replace function public.form_sorted(p_sid uuid, p_picks jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  c contacts%rowtype;
  picks jsonb;
begin
  select x.* into c from contacts x join submissions s on s.contact_id = x.id
  where s.id = p_sid and not s.spam and not s.test and x.deleted_at is null for update of x;
  if c.id is null or c.email_clean is null then return; end if;
  select jsonb_object_agg(e.key, e.value) into picks from jsonb_each(p_picks) e
  join fields f on f.workspace_id = c.workspace_id and f.object = 'contact' and f.type = 'select' and f.key = e.key;
  if picks is null then return; end if;
  perform contacts_upsert(c.workspace_id, 'ai', jsonb_build_array(jsonb_build_object('email_clean', c.email_clean, 'fields', picks)));
end;
$$;

revoke execute on function public.form_sort_due() from public, anon, authenticated;
revoke execute on function public.form_sort_read(uuid) from public, anon, authenticated;
revoke execute on function public.form_sorted(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.form_sort_read(uuid) to service_role;
grant execute on function public.form_sorted(uuid, jsonb) to service_role;

notify pgrst, 'reload schema';
