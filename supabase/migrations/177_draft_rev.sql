-- Live editing together (docs/optimize-plan.md O4): each draft has a revision. email_draft_save takes the one the
-- editor last saw (p_rev) and refuses a save when someone else saved since, so two people never write over each other.
-- Callers that send no revision save as before. The relay's edit claims keep this rare; the database stays the judge.

alter table public.emails add column if not exists draft_rev int not null default 0;

drop function if exists public.email_draft_save(uuid, uuid, text, text, text, jsonb);
create or replace function public.email_draft_save(p_ws uuid, p_id uuid, p_name text, p_subject text, p_preheader text, p_doc jsonb, p_rev int default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  eid uuid;
  e emails;
  n text := left(coalesce(nullif(btrim(p_name), ''), 'Untitled email'), 200);
begin
  if not is_member(p_ws) then raise exception 'Workspace not found'; end if;
  if p_doc is not null and jsonb_typeof(p_doc) <> 'object' then raise exception 'The email is not valid'; end if;
  if p_id is null then
    if (select count(*) from emails where workspace_id = p_ws and kind = 'broadcast' and status = 'draft') >= 500 then raise exception 'Up to 500 drafts'; end if;
    insert into emails (workspace_id, name, kind, subject, preheader, html, text, doc, status, created_by, updated_by)
    values (p_ws, n, 'broadcast', left(coalesce(btrim(p_subject), ''), 300), left(coalesce(p_preheader, ''), 300), '', '', p_doc, 'draft', auth.uid(), auth.uid())
    returning id into eid;
  else
    select * into e from emails
    where id = p_id and workspace_id = p_ws and status = 'draft' and (kind in ('broadcast', 'system') or (kind = 'journey' and workflow_id is not null))
    for update;
    if e.id is null then raise exception 'This email is not a draft anymore'; end if;
    -- Someone else saved since this editor last read it (177): refused, and the editor takes their copy. A save of the
    -- same person's (another tab, Tia, a paste) is never a conflict.
    if p_rev is not null and p_rev <> e.draft_rev and e.updated_by is distinct from auth.uid() then
      raise exception 'Changed elsewhere';
    end if;
    update emails set name = n, subject = left(coalesce(btrim(p_subject), ''), 300), preheader = left(coalesce(p_preheader, ''), 300), doc = p_doc,
      updated_at = now(), updated_by = auth.uid(), draft_rev = draft_rev + 1
    where id = e.id
    returning id into eid;
  end if;
  return eid;
end;
$$;
revoke execute on function public.email_draft_save(uuid, uuid, text, text, text, jsonb, int) from public, anon;
grant execute on function public.email_draft_save(uuid, uuid, text, text, text, jsonb, int) to authenticated, service_role;

notify pgrst, 'reload schema';
