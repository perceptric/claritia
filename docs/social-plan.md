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

## Where the data lives

Everything social stays in Capybaroar, reached with the workspace's brand key (made in Part 6 of
`docs/tia-campaigns-plan.md`) on Capybaroar's v1 API, server side only (`src/lib/social/brandApi.ts`):

| Page | v1 calls |
| --- | --- |
| Calendar | `GET /posts?from&to`, `GET /channels`, `GET /queue` (next free slot), `PATCH /posts/<id>` (Approve = schedule) |
| Post editor | `GET/POST/PATCH/DELETE /posts`, `POST /posts/<id>/retry` |
| Posts | `GET /posts` for the last 30 and next 30 days, retry on a failed post |
| Inbox | `GET /inbox`, `GET /inbox/thread`, `POST /inbox/items/<id>/reply`, `/suggest`, `/like`, `POST /inbox/status` (new in Capybaroar, branch `claude/v1-inbox`) |
| Analytics | `GET /analytics?days` (reach, engagements, rate, best times, top posts), plus sign-ups from social in Claritia: form fills whose `utm_source` is a social network |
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

## Addresses

`/social` (Calendar, `?week=YYYY-MM-DD`), `/social/posts`, `/social/inbox`, `/social/analytics`, `/social/accounts`,
`/social/post/new`, `/social/post/<id>`.

## Running cost

No new servers or services. Capybaroar runs on the same OVH server, through the partner account Claritia already has.

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Servers | $0 more | $0 more |
| Capybaroar API calls | $0 (own service) | $0 (own service) |
| Tia on Social pages (about 150 chats a team a month, about $0.03 each) | about $225 (check) | about $2,250 (check) |
| Reply ideas in the Inbox (Capybaroar's own AI, about 100 a team a month, about $0.002 each) | about $10 (check) | about $100 (check) |
| Total added | about $235 a month (check) | about $2,350 a month (check) |

Token prices are Anthropic's list prices for the model Tia uses; the counts are guesses until we see real use.
