-- The look of the emails a form sends to the people who fill it (docs/claritia-emails.md).
--   mail_look(ws, form)   the team's name, logo and colors, and the form as it's published, for the email's picture.
--   invite_info           now with the inviter's own photo from their Google sign-in, when they have one.
-- Workers on the version before never call mail_look and ignore the new key.

create or replace function public.mail_look(p_ws uuid, p_form uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', w.name, 'logo', k.logo_url, 'tokens', coalesce(k.tokens, '{}'::jsonb),
    'form', case when f.id is null then null else jsonb_build_object('name', f.name, 'body', coalesce(v.body, f.draft)) end)
  from workspaces w
  left join forms f on f.id = p_form and f.workspace_id = w.id
  left join lateral (select x.body from form_versions x where x.form_id = f.id order by x.version desc limit 1) v on true
  -- The form's own brand, then the workspace's, then the oldest with a look (src/lib/brand/workspaceKit.ts).
  left join lateral (
    select b.logo_url, b.tokens from brand_kits b where b.workspace_id = w.id
    order by b.id is not distinct from f.brand_kit_id and f.brand_kit_id is not null desc, b.id is not distinct from w.brand_kit_id desc, coalesce(b.tokens, '{}') <> '{}' desc, b.created_at limit 1) k on true
  where w.id = p_ws;
$$;
revoke execute on function public.mail_look(uuid, uuid) from public, anon, authenticated;
grant execute on function public.mail_look(uuid, uuid) to service_role;

create or replace function public.invite_info(p_id uuid, p_sent_for timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'email', i.email,
    'workspace', w.name,
    'inviter', coalesce(nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), nullif(btrim(u.raw_user_meta_data->>'name'), ''), u.email),
    'inviter_email', lower(u.email),
    'inviter_photo', coalesce(nullif(u.raw_user_meta_data->>'avatar_url', ''), nullif(u.raw_user_meta_data->>'picture', '')))
  from invites i
  join workspaces w on w.id = i.workspace_id
  left join auth.users u on u.id = i.invited_by
  where i.id = p_id and i.accepted_at is null and i.expires_at > now()
    and (p_sent_for is null or i.created_at = p_sent_for);
$$;

notify pgrst, 'reload schema';
