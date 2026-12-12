-- Ask Tia (docs/audienceful-gaps-plan.md G10): the agent bar's chats, kept for each person in each workspace. The
-- app reads its own; /api/agent writes them. `pending` is the one action waiting for Confirm (a send, a schedule, a
-- publish), with the token the Confirm button sends back: only that token runs it.

create table if not exists public.agent_chats (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null,
  title text not null default '' check (length(title) <= 120),
  messages jsonb not null default '[]' check (jsonb_typeof(messages) = 'array'),
  pending jsonb check (pending is null or jsonb_typeof(pending) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agent_chats_user on public.agent_chats (workspace_id, user_id, updated_at desc);
alter table public.agent_chats enable row level security;
drop policy if exists "own read" on public.agent_chats;
create policy "own read" on public.agent_chats for select using (user_id = auth.uid() and is_member(workspace_id));
