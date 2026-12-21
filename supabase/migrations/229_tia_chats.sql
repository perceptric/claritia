-- Tia everywhere (docs/tia-everywhere.md): every chat with Tia is listed on the Chat page, whichever screen it
-- started on (the box at the foot of each page, Social's panel, a campaign's panel), and opens there to carry on.
--   agent_chats.place  where the chat started: { route, id, title }, as the app names the page (for "Workflows",
--                      a campaign's name). Null for chats from before this.
-- People read only their own chats (190); /api/agent writes them. Safe to run twice.

alter table public.agent_chats add column if not exists place jsonb
  check (place is null or (jsonb_typeof(place) = 'object' and length(place::text) <= 500));
