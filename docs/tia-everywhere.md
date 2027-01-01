# Tia everywhere

Two changes, learned from Arrowsterr (one chat list) and Omniscient (a box on every page).

## 1. One list of chats (Chat page)

- Laid out like Claude's since December 21, 2026 (`src/components/app/ChatRecents.tsx`): the Chat page is the open chat alone, `/chat/<id>` opens one, and the chats sit in the sidebar beside it.
- The list holds every chat the person had with Tia in the workspace: from the Chat page, from the box on any page, from Social, and from each campaign.
- Since December 25, 2026 the chats have a sidebar of their own (`ChatsSidebar` in `src/components/app/ChatsNav.tsx`), beside the main one on Chat and Skills and opened by Chats there: New chat (⌘⇧O) with a search at the end of its row, Skills with its count, then every chat. The top stays put while the chats scroll. ⌘K still searches everything.
- Chats are grouped by what they're about (`groupChats` in `src/lib/agent/chats.ts`): Pinned first, then Campaign planning, Email writing, Form building, Social posts, Blog writing and Audience lists by their newest chat, Recents last with the rest. A group shows five, then Show more. A chat not sorted yet goes by the page it started on. An amber dot marks a chat with an approval waiting.
- Tia names a chat for its goal, not its first message (`src/lib/agent/chatName.ts`): Haiku reads the start and the latest messages after the 1st and the 3rd question and answers a name and a topic, through the step cache. Chats from before are named ten at a time when the chats' sidebar first shows them. A name a person typed is never changed.
- Each chat's menu has Pin, Rename and Delete; the open chat's header has Rename and Delete. On phones a Chats button in that header opens the same list.
- The Chat page, the box's panel and Social share one open chat (`useTiaChat`'s shared store, like Arrowsterr's one provider). A reply keeps coming in while you move between pages. Campaign plan chats stay with their campaign and open in Chat with the campaign's context, which the server takes from the chat's `plan_id`.
- Not in the list yet: Form Studio's chats (`form_chats`), Email Design's chat and the Blog's Tia. They move in next.

## 2. Ask Tia on every page (the box)

- A box floats at the foot of every page (attach, words, mic, send), "Ask Tia about <page>". Asking opens the panel on the right with the answer and the shared chat. Its header has Open in Chat, New chat and Close.
- The box stays off where Tia is already on the page (Chat, Campaigns, Social) and in full-page editors (a form, a blog post, a landing page, the email canvas). `dockHere` in `src/lib/agent/chats.ts`.
- ⌘K's Ask Tia and each page's own Ask Tia button open the same panel. On Campaigns and Social they open the page's own Tia, and on Chat they put the cursor in its box, so there are never two of her.

### Room for Tia

Since December 26, 2026 she never covers what's on the page (`src/components/app/tiaRoom.tsx`, used by the box on every page and by Campaigns' and Social's `TiaPanel`).

- **Folded** (`TiaFoot`): the page ends where her box starts. The room is the box's own height, measured as it grows with a long question, a file or a skill (`--tia-foot`), not a fixed number. The words scroll past a quarter of the window's height.
- **Open** (`TiaSide`): a 380px column beside the page while the page area keeps 560px (`besidePage` in `sheetDock.ts`). On narrower windows and phones her chat takes the page's place until it closes, and the keyboard skips what's behind it.
- **With a side sheet**: opening a sheet that takes her room folds her; asking her again opens her beside the sheet.
- **Social's Inbox**: a conversation has a reply box at its foot, so hers gives way and Ask Tia sits in the page's header. A reply half written stays when she opens.
- **Notes at the bottom** ("Marked done", Undo) sit above whatever is at the foot: anything marked `data-foot` (her box, a reply box, a sticky toolbar). Mark any new one.

### People, records and forms

In a chat Tia reads and changes the workspace's own data as the signed-in person, and asks for details with a form drawn under her reply (`ChatForm.tsx`, `submit` on `/api/agent`). The tools, their rules and their cost are in `docs/tia-data-plan.md`.

## 3. What Tia made

Asked for a form, Tia used to answer with a raw address: only the campaign tools said what they had made. Since December 25, 2026 every form and email she makes, changes, publishes or schedules comes back with the reply (`made`, `src/lib/agent/made.ts`), and the chat shows it.

- **Beside the chat** (`src/components/app/ChatWork.tsx`): on the Chat page the form or email opens by itself on the left, drawn the way people will see it, with the chat on its right. It shows its name, its status, Edit (the form's editor, or the email's Design) and Close. A change Tia makes shows at once. With several in one chat, the name is a menu of them.
- **A card under each reply**: its name, its kind and what happened. On the Chat page a click shows it beside the chat; in the panel on other pages it opens the editor. Everything else she makes (campaigns, tasks, posts) keeps its link.
- **What's open is what "it" means**: the open form or email is the page Tia is told about, with the chip in the box to leave it out.
- **Narrow windows and phones**: nothing covers the reply by itself; a tap on the card opens it over the chat, and Close goes back.
- **Addresses in a reply** are links. One of the app's own opens in place and reads "Open form" or "Open email", so older chats work too: their form is found in the reply's words. Tia is told not to write addresses for what she made.

The preview reads the form or email as the person signed in, with what they may already read; there is no new address on the server. Not drawn yet: campaigns, workflows, landing pages, social and blog posts.

## Data

- `supabase/migrations/229_tia_chats.sql`: `agent_chats.place` (route, id and title of the page a chat started on, at most 500 characters).
- `supabase/migrations/236_chat_names.sql`: `topic`, `named_at` (questions it had when last named), `renamed` (a person's name stays) and `pinned_at`.
- `/api/agent`: `GET ?list=1` lists chats (300 newest), `GET ?chatId=` opens one, `PATCH` renames or pins, `POST` with `name` (up to 10 ids) has Tia name them, `DELETE` removes. Each checks the chat is the person's own. Everything works before 229 runs: without the column the list has no places and new chats are saved without one.

## Checks

- `tests/tiaChats.test.ts`: where the box shows, the groups, newest first, search by every word. `tests/chatName.test.ts`: when a chat is named, what a name may hold, and that a person's name stays. `tests/pg/chatNames.pg.ts`: 236 on a real database.
- `scripts/sidebar-check.ts` (browser): where the chats' sidebar shows, the groups, naming, search, pin, rename, delete, Emails' and Social's menus and the account menu, the collapse button, light and dark, folded and on a phone.
- `tests/tiaMade.test.ts`: what can be drawn, one card for each thing, older chats, only the app's own address opening in place, and the form tools and Confirm saying what they did. `scripts/chat-work-check.ts` (browser): the form opening by itself, a change, an email, the menu, Confirm, Close, Edit, an older chat, a deleted form, a phone and a narrow window, light and dark.
- `tests/tiaRoom.test.ts`: when she's a column, where notes sit, and that only `tiaRoom.tsx` places her. `scripts/tia-room-check.ts` (browser): 22 pages at five window sizes with her box folded, full of words and open, measured for anything under her; the Inbox's reply, notes, a docked sheet and ⌘K.
- `npm run typecheck`, `npm run lint`, `npm test`.

## Running cost

Room for Tia is layout only: $0 at Beta and $0 at Growth.

No new servers or services; the list and the box read and write the existing `agent_chats` table. The cost is Claude for the extra questions the box brings in, at the Sonnet price in `docs/tia-chat-box.md` (about $0.05 a message, "check"). If the box adds 100 messages a team a month:

| Stage | Teams | Extra messages a month | Change |
|---|---|---|---|
| Beta | 50 | 5,000 | about $250 ("check") |
| Growth | 500 | 50,000 | about $2,500 ("check") |

Replies replayed from the step cache cost nothing.

What Tia made adds no servers, services or model calls: the preview is two or three small reads of our own database. Her instructions grew by one line, about 60 tokens a step: at 50,000 messages of three steps and $3 per million tokens in ("check"), about $27 a month at Growth and $3 at Beta.

Naming chats: about 1,000 tokens in and 40 out on Haiku, twice a chat, so about $0.0002 a chat. At 100 chats a team a month that is about $1 at Beta and about $12 at Growth ("check").

## Tia and workflows

Tia lists workflows, says what one does and what's missing, and publishes, pauses or resumes one, several, a folder or all
of them (`src/lib/workflows/tiaTools.ts`). She can't change what's inside one. Only an owner can, through a Confirm card
that says how many, what will happen and each name. The card is pinned to those workflows (`confirm` on the tool): one
that changed since is left alone, and one with something missing stays a draft with its reason. These are Tia's tools
only; the MCP server doesn't have them. No new running cost: $0 at Beta and Growth beyond the chat itself.
Checked by `tests/agent.test.ts` and `scripts/workflows-publish-check.ts`.
