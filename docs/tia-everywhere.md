# Tia everywhere

Two changes, learned from Arrowsterr (one chat list) and Omniscient (a box on every page).

## 1. One list of chats (Chat page)

- Laid out like Claude's since December 21, 2026 (`src/components/app/ChatRecents.tsx`): the Chat page is the open chat alone, `/chat/<id>` opens one, and the chats sit in the sidebar.
- The list holds every chat the person had with Tia in the workspace: from the Chat page, from the box on any page, from Social, and from each campaign.
- Since December 22, 2026 the chats sit in Chat's own sidebar (`src/components/app/ChatsBar.tsx`), beside the Chat and Skills pages under their header, laid out like Arrowsterr's Zippie Chats: New chat (⌘⇧O), Search (finds chats by title as you type; ⌘K still searches everything), Skills with its count, then every chat under Recents, the open one lit, each with a menu of Rename and Delete. The main sidebar keeps only Chat at the top, lit on Chat and Skills (`IN_CHATS` in `src/lib/nav.ts`). The page frame draws the column through `PageAside` (`src/components/app/ui.tsx`).
- The open chat's header also has Rename and Delete. Phones have no chats sidebar: New chat sits in the Chat header and Skills in the top row; older chats are found with Search (⌘K).
- The Chat page, the box's panel and Social share one open chat (`useTiaChat`'s shared store, like Arrowsterr's one provider). A reply keeps coming in while you move between pages. Campaign plan chats stay with their campaign and open in Chat with the campaign's context, which the server takes from the chat's `plan_id`.
- Not in the list yet: Form Studio's chats (`form_chats`), Email Design's chat and the Blog's Tia. They move in next.

## 2. Ask Tia on every page (the box)

- A box floats at the foot of every page (attach, words, mic, send), "Ask Tia about <page>". Asking opens the panel on the right with the answer and the shared chat. Its header has Open in Chat, New chat and Close.
- The box stays off where Tia is already on the page (Chat, Campaigns, Social) and in full-page editors (a form, a blog post, a landing page, the email canvas). `dockHere` in `src/lib/agent/chats.ts`.
- Page bodies leave room under their last row so the box never covers it (`main[data-dock]` in `globals.css`).
- ⌘K's Ask Tia and each page's own Ask Tia button open the same panel.

## Data

- `supabase/migrations/229_tia_chats.sql`: `agent_chats.place` (route, id and title of the page a chat started on, at most 500 characters).
- `/api/agent`: `GET ?list=1` lists chats (300 newest), `GET ?chatId=` opens one, `PATCH` renames, `DELETE` removes. Each checks the chat is the person's own. Everything works before 229 runs: without the column the list has no places and new chats are saved without one.

## Checks

- `tests/tiaChats.test.ts`: where the box shows, the day groups, newest first, search by every word.
- `npm run typecheck`, `npm run lint`, `npm test`.

## Running cost

No new servers or services; the list and the box read and write the existing `agent_chats` table. The cost is Claude for the extra questions the box brings in, at the Sonnet price in `docs/tia-chat-box.md` (about $0.05 a message, "check"). If the box adds 100 messages a team a month:

| Stage | Teams | Extra messages a month | Change |
|---|---|---|---|
| Beta | 50 | 5,000 | about $250 ("check") |
| Growth | 500 | 50,000 | about $2,500 ("check") |

Replies replayed from the step cache cost nothing.
