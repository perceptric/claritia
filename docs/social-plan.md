# Social, its own section (and Campaigns beside it)

The demo: https://claude.ai/artifact/EBxZ9jEcza98xdABXAC98S (9 screens). Social moves out of Campaigns into its own
sidebar row, open like Email and Scheduling, with five pages: Calendar, Posts, Inbox, Analytics and Accounts. Tia is
docked on the right of every Social page and of Campaigns. Ideas taken from GetQuotient's docs: post as the company
page or a person's own account, a "Before Tia writes" checklist, threads and per-network text, everything starts as a
draft. Their gaps we fill: an inbox, free slots, approvals.

**Built.** Screens in `src/components/app/social` (SocialView, CalendarPage, PostEditor, PostsPage, InboxPage,
AnalyticsPage, AccountsPage, parts), routes `/api/social/posts`, `/api/social/insights` and `/api/social/inbox`, and
the Campaigns list rebuilt (`CampaignsView.tsx`: Tia on the right, Needs you across campaigns with social drafts
approved in Social, pieces by kind, the way toward the goal). A campaign's social post opens in Social's editor
(`pieceTarget`). Checked by `scripts/campaigns-check.ts` against stand-ins for the partner and v1 APIs. The Inbox
needs Capybaroar's `claude/v1-inbox` branch deployed; until then it says the inbox isn't on yet. Per-post views and
clicks aren't in v1, so Posts shows status, time, who made it and the campaign.

**Redesigned (December 2026).** The design: https://claude.ai/artifact/HTYXN3j684mLGo2V1epKSd. What each page does now:

- **Calendar** opens on the whole month with each post's picture, time, networks and status; Week by the hour and List
  are beside it, and a phone gets a small month over the picked day. A post that hasn't gone out drags to another day
  (or hour) with Undo; its card has Approve, Edit, Move and Delete. Accounts turn on and off, posts filter by campaign,
  status and author, and Show holds pictures, key dates (`keyDates.ts`) and best times. The next free slot is on its
  day. Fill with Tia hands her the empty days in view. Keys: arrows, T, M, W, L, N.
- **Approve posts** (`/social/review`) shows drafts one at a time as they'll look, with Approve (A), Edit (E) and Skip (S).
- **Posts** has Needs you on top, a grid or a list, search, filters, and Approve and Delete for several at once.
- **Post editor** says what would stop the post (a picture needed, an account signed out, text over the limit,
  `issues.ts`), holds pictures from the library or an upload, best times, and a preview per network.
- **Inbox** opens a conversation on its newest message, with a reply box that grows as you write; Ask Tia is in the header, so nothing sits over it (`docs/tia-everywhere.md`, Room for Tia). It shows the post a comment is under, Write with Tia, Add form (a live form's link with the network's
  `utm_source`), and J, K, E and R.
- **Analytics** opens on one line of what the numbers say (`takeaway.ts`), sign-ups over the posts that went out each
  day, top posts with their pictures, results per account, and best times that start a post.
- **Accounts** shows each account's latest pictures and next post.

Moving a draft, or a post waiting for review, never schedules it; Undo after Approve puts it back to a draft. Checked by
`tests/socialCalendar.test.ts` and `scripts/social-check.ts` (about a minute, against `scripts/social/standin.ts`).
Left out because the social service has no data for it: reach by day or by post, posting-time lists, drafts with no date,
and assigning conversations.

## Where the data lives

Everything social stays in Capybaroar, reached with the workspace's brand key (made in Part 6 of
`docs/tia-campaigns-plan.md`) on Capybaroar's v1 API, server side only (`src/lib/social/brandApi.ts`):

| Page | v1 calls |
| --- | --- |
| Calendar | `GET /posts?from&to`, `GET /channels`, `GET /queue` (next free slot), `GET /media` (pictures, latest 200), `GET /analytics` (best times), `PATCH /posts/<id>` (Approve, move, back to draft) |
| Post editor | `GET/POST/PATCH/DELETE /posts`, `POST /posts/<id>/retry`, `GET /media`, `POST /media` (a picture uploaded to Claritia, by its link) |
| Posts | `GET /posts` for the last 30 and next 30 days, retry on a failed post |
| Inbox | `GET /inbox`, `GET /inbox/thread`, `POST /inbox/items/<id>/reply`, `/suggest`, `/like`, `POST /inbox/status` (new in Capybaroar, branch `claude/v1-inbox`) |
| Analytics | `GET /analytics?days` (reach, engagements, rate, best times, top posts), once more for each account (up to 10), `GET /posts` for the period, plus sign-ups from social in Claritia: form fills whose `utm_source` is a social network |
| Accounts | the partner API, as before (moved from Campaigns › Social accounts) |

Which posts Tia wrote and which campaign they belong to comes from Claritia's own `campaign_items` (app
`capybaroar`, `ref` = the post's id, `made_by`). No new tables and no migration.

The Inbox needs the new v1 endpoints in Capybaroar. Until Capybaroar is deployed with them, the Inbox page says the
inbox isn't on yet; nothing else depends on it.

## Campaigns

- The list: Needs you across every campaign on top (drafts and pieces waiting), then the table with each campaign's
  pieces by kind (emails, pages, posts) and a bar toward its goal. "What are we launching?" moves into Tia's panel on
  the right. Social accounts leave the header (they're under Social now; `/campaigns/accounts` opens
  `/social/accounts`).
- A campaign: its social pieces open in Social's post editor, and Needs you has Open in Social.

### One calendar for both

A campaign's Calendar and Social's are the same calendar (`CalendarGrid.tsx`, `CalendarBar.tsx`), so they can't disagree:

- A campaign's social post is the post in Social. Dragging it in the campaign, or changing its date in Pieces, moves the post; moving it in Social shows in the campaign. Both have Undo.
- A post nobody has written yet (an idea) shows on Social's Calendar with a dashed outline. Its card has Write with Tia, Move and Open campaign, and Show › Campaign ideas hides them. Emails, forms and workflows stay on the campaign's own Calendar.
- The campaign's Calendar opens on its own weeks (up to six), with Month, Week and List beside it. Other posts shows the rest of Social on those days. A post started from a day there is already on the campaign.
- Every tab of a campaign shows what the post or email behind a piece really did: its date, and Scheduled, Live, Done or Failed (`livePieces` in `src/lib/campaigns/pieces.ts`). When Social's posts are read, the piece's saved date and status catch up (`behind` in `src/lib/social/brandApi.ts`).

Checks: `tests/campaignPieces.test.ts`, `tests/socialPosts.test.ts`, `scripts/social-check.ts` (an idea dragged in Social, a post dragged in its campaign).

## Addresses

`/social` (Calendar, `?view=month|week|list&date=YYYY-MM-DD`; old `?week=` addresses open that week), `/social/review`, `/social/posts`, `/social/inbox`, `/social/analytics`, `/social/accounts`,
`/social/post/new`, `/social/post/<id>`.

## Running cost

No new servers or services. Capybaroar runs on the same OVH server, through the partner account Claritia already has.

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Servers | $0 more | $0 more |
| Capybaroar API calls | $0 (own service) | $0 (own service) |
| Tia on Social pages (about 150 chats a team a month, about $0.03 each) | about $225 (check) | about $2,250 (check) |
| Reply ideas in the Inbox (Capybaroar's own AI, about 100 a team a month, about $0.002 each) | about $10 (check) | about $100 (check) |
| The redesign (more calls to our own service, no new AI calls) | $0 more | $0 more |
| One calendar with Campaigns (one more read of our own service, no new AI calls) | $0 more | $0 more |
| Uploaded pictures (kept on the same server; about 30 a team a month at 1 MB is 1.5 GB a month at Beta, 15 GB at Growth) | $0 more | $0 more until the disk needs to grow (check) |
| Total added | about $235 a month (check) | about $2,350 a month (check) |

Token prices are Anthropic's list prices for the model Tia uses; the counts are guesses until we see real use.
