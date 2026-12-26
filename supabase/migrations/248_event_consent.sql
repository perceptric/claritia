-- An app's event can say the person agreed to emails (docs/transactional-workflows.md). Without it, a contact an app adds
-- outside the US has no basis on record, and email_guard skips every workflow email to them.

create or replace function public.api_event_consented(p_ws uuid, p_name text, p_email text, p_props jsonb, p_fields jsonb, p_add boolean, p_key text, p_opts jsonb, p_files jsonb, p_consent text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ans jsonb;
  cid uuid;
  last_one consents;
begin
  if p_consent not in ('opt_in', 'soft_opt_in') then raise exception 'bad_consent'; end if;
  ans := api_event_send(p_ws, p_name, p_email, p_props, p_fields, p_add, p_key, p_opts, p_files);
  cid := (ans->>'contact_id')::uuid;
  if cid is null or (ans->>'repeat')::boolean or coalesce((p_opts->>'test_key')::boolean, false) then return ans; end if;
  perform 1 from contacts where id = cid for update;
  select * into last_one from consents where contact_id = cid and channel = 'email' order by at desc, id desc limit 1;
  -- Someone who took it back stays out: only they can change that. What's on record already isn't written again.
  if last_one.status = 'withdrawn' or last_one.basis in ('opt_in', p_consent) then return ans; end if;
  insert into consents (workspace_id, contact_id, channel, basis, status, source) values (p_ws, cid, 'email', p_consent, 'granted', 'api');
  return ans;
end;
$$;
revoke execute on function public.api_event_consented(uuid, text, text, jsonb, jsonb, boolean, text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.api_event_consented(uuid, text, text, jsonb, jsonb, boolean, text, jsonb, jsonb, text) to service_role;
