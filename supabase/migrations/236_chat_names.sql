-- Chats in groups, named for what they're about (docs/tia-everywhere.md):
--   agent_chats.topic      what the chat is about, for its group in the sidebar; null until Tia names it.
--   agent_chats.named_at   how many questions it had when Tia last named it; 0 is not yet.
--   agent_chats.renamed    a person named it, so Tia never does.
--   agent_chats.pinned_at  when it was pinned to the top; null is not pinned.
-- People read only their own chats (190); /api/agent writes them. Safe to run twice.

alter table public.agent_chats add column if not exists topic text
  check (topic is null or topic in ('campaigns', 'emails', 'forms', 'social', 'blog', 'audiences', 'other'));
alter table public.agent_chats add column if not exists named_at int not null default 0 check (named_at >= 0);
alter table public.agent_chats add column if not exists renamed boolean not null default false;
alter table public.agent_chats add column if not exists pinned_at timestamptz;

notify pgrst, 'reload schema';
