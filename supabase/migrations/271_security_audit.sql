-- 271: what the security audit (docs/security-audit.md) needs in the database.
--   install_accounts   the sign-in (GitHub, Webflow, Tag Manager) a member finished for Identity's setup. Composio lists
--                      every sign-in made for a workspace, one started from a link sent to somebody else included, so
--                      only the one that came back to the browser that started it is used. People who signed in before
--                      this connect once more.
--   form_public        a form wears its own workspace's brand only.
-- Safe to run twice.

create table if not exists public.install_accounts (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  tool text not null check (tool in ('github', 'webflow', 'gtm')),
  account text not null check (account ~ '^[A-Za-z0-9_-]{4,100}$'),
  connected_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, tool)
);
alter table public.install_accounts enable row level security;
revoke all on public.install_accounts from public, anon, authenticated;
grant all on public.install_accounts to service_role;

create or replace function public.form_public(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', f.id, 'workspace_id', f.workspace_id, 'version', f.version, 'status', f.status, 'body', v.body,
           'logo_url', k.logo_url, 'studio_css', k.studio_css, 'kit_notes', coalesce(to_jsonb(k.notes), '[]'::jsonb))
  from forms f
  join form_versions v on v.form_id = f.id and v.version = f.version
  left join brand_kits k on k.id = coalesce(f.live_kit_id, f.brand_kit_id) and k.workspace_id = f.workspace_id
  where f.id = p_id and f.status in ('live', 'paused');
$$;
revoke execute on function public.form_public(uuid) from public, anon, authenticated;
grant execute on function public.form_public(uuid) to service_role;

notify pgrst, 'reload schema';
