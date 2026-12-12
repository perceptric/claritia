# Audienceful gaps: plan

On 12 December 2026 we went through Audienceful's setup, Forms & pages and Apps screens and compared them with
Claritia. Claritia already has embeds, popups (on click, after 10 or 30 seconds, on exit), form links on your own
domain, an API, a sending domain in Settings › Sending, about 66 tools in Settings › Integrations, and an MCP server
that Claude and ChatGPT sign in to. This plan builds the ten parts Claritia lacks, in the order below. `docs/brand.md`
sets the look and CLAUDE.md's rules apply to every step: no browser pop-ups or selects, nothing spills, minimal copy.

| Step | What | Size |
| --- | --- | --- |
| G1 | Two new setup steps: pick your tools, send from your own domain | 1.5 days |
| G2 | Apps page in the sidebar, with Installed apps and Request app | 1.5 days |
| G3 | Shopify, and Stripe customers into your lists | 3 days |
| G4 | Sign-in tools: Clerk, Auth0, Supabase Auth | 1.5 days |
| G5 | Website tools: WordPress, Framer, Squarespace, Wix, Ghost | 2 days |
| G6 | Send API for one-off emails (Transactional) | 3 days |
| G7 | 1-click move from Mailchimp, Kit and beehiiv | 3 days |
| G8 | Analytics page | 2 days |
| G9 | Home page | 1 day |
| G10 | Agent bar on every page | 3 days |

---

## G1. Two new setup steps

**What people see.** Setup (`src/components/app/Welcome.tsx`, steps in `SETUP_STEPS` in `src/lib/setup.ts`) gets
two steps after Connect your calendar:

1. **Connect your tools.** One card holds group chips (All, CRM, Email lists, Payments, Ecommerce, Sign-in, Website,
   Automation), a search box with the count ("Search 74 tools") and a list of rows. Each row shows the logo, the name
   and the group. A click marks it picked with a check. Continue saves the picks, and Skip for now moves on. At the
   bottom is "Don't see yours?", which opens Request app (G2).
2. **Send from your own domain.** One field for the domain, with a Connect domain button. It reuses the domain code
   from Settings › Sending (`SendingSettings.tsx`, `src/lib/domains`). Connect shows the DNS records with Copy
   buttons and a Check button. "I'll do this later" moves on.

**After setup.** Picked tools show at the top of the Apps page (G2) under "Finish connecting", each with its Connect
button, and as one line in Get started (`GetStarted.tsx`): "Connect HubSpot and 2 more".

**Data.** Migration 185: `workspaces.picked_tools text[]` (tool kinds from `src/lib/sources/catalog.ts`).

**Tests.** `tests/setup.test.ts`: step order, Skip keeps nothing, picks survive a reload. The browser check walks
both steps at 375 and 1440 wide, light and dark.

## G2. Apps page

**What people see.** A new sidebar item, Apps, above Settings. Settings › Integrations moves here, and its old
address opens Apps.

- Left: groups with counts (Recommended, CRM, Email lists, Payments, Ecommerce, Sign-in, Website, Automation, AI
  assistants, Move from another tool), like Audienceful's.
- Top: a search box with the count and a Request app button.
- **Installed apps:** the connected tools first. When none are connected, one short line and the Finish connecting
  list from G1.
- **Native apps:** API, Claude, ChatGPT, Stripe, Shopify, Zapier and Make as wide rows with a one-line purpose. The
  rest show as the cards the page already has (`ToolCard`, `ToolSheet`).
- **AI assistants:** Claude, ChatGPT, Cursor, Claude Code and Codex. Each opens a sheet with the MCP address
  (`/api/mcp`) and the steps for that assistant.

**Request app.** A dialog with the tool's name and what it should do. It saves a row and posts it to our Slack alert
channel (`src/lib/slack`). The person sees "Thanks, we'll let you know."

**Data.** Migration 185: `app_requests (id, workspace_id, user_id, name, note, created_at)`.

**Tests.** `tests/nav.test.ts`: Apps lights up, and `/settings/integrations` opens Apps. `tests/overflow.test.ts`
covers the new rows.

## G3. Shopify, and Stripe customers into your lists

**Shopify.** A Shopify app (Partner account, public app, OAuth). Webhooks `customers/create`, `customers/update`
and `orders/create` come into `src/lib/sources/shopify.ts` (spec in `docs/contact-sources.md`). Each customer
becomes a contact, `email_marketing_consent` maps to their consent, and orders add count and total spent. The first
connect pulls every customer once through the Admin API, page by page, through the jobs queue. Workflows get two
triggers, New customer and New order, plus Abandoned checkout from `checkouts/create` when no order follows within
an hour.

**Stripe customers.** The Stripe connection that takes meeting payments (`meetings/Payments`) gets a second switch:
"Add customers to a list". Webhooks `customer.created` and `checkout.session.completed` add the customer to the list
picked. Workflows get New customer and Payment made triggers.

**Reliability.** Each webhook is checked against its signature, kept in `inbound_events` by its event id so a repeat
does nothing, and retried through the jobs queue. Tests replay saved webhook bodies, sent twice and out of order,
and check that consent is never turned on by an order alone.

**Check before building.** Shopify's app review time, the scopes for customers and checkouts, and whether protected
customer data needs approval: check.

## G4. Sign-in tools: Clerk, Auth0, Supabase Auth

Each one sends a webhook when someone signs up for the customer's own app (Clerk `user.created` through Svix,
Auth0 log streams or an Action, Supabase Auth database webhooks). Each gets a catalog entry with `hook` and
`hookSecret`, and the user joins a list the person picks. A workflow trigger, New signup, starts a welcome series.
Tests replay a saved body for each tool and check the signature.

## G5. Website tools: WordPress, Framer, Squarespace, Wix, Ghost

Two kinds of entry:

- **Embed guides.** Each tool gets a card that opens Share's Website steps for that builder: where to paste the
  embed or popup code, with pictures. WordPress also gets a small plugin with one settings box for the form id
  (WordPress.org review: check).
- **Form webhooks.** Where the tool can post its own forms to a URL (Framer forms, Wix Automations, Ghost members
  webhooks), the card hands out a webhook address and each fill becomes a contact, the same as Typeform and Tally
  today. Squarespace has no form webhook (check), so it gets the embed guide only.

## G6. Send API for one-off emails (Transactional)

**What people see.** Email › Transactional: a list of transactional emails, each edited on the email canvas with
`{{data}}` fields, and a Logs tab with every send (to, status, opens, clicks, errors).

**API.** `POST /api/v1/emails/send` with an API key (`src/lib/apiKeys.ts`):

```json
{ "email": "welcome-receipt", "to": "ana@example.com", "data": { "order": "1042", "total": "$18" }, "idempotency_key": "order-1042" }
```

It answers `{ "id": "…", "status": "queued" }`. `GET /api/v1/emails/<id>` gives the status. The same call is an MCP
tool, `send_email`, so Claude can send one.

**Rules.**
- Transactional emails skip the newsletter unsubscribe but still respect bounces and spam complaints.
- The same `idempotency_key` within 24 hours returns the first send and sends nothing.
- 10 a second for each workspace to start; above that the API answers 429 with Retry-After.
- Sends go through the same pipeline and sending domain as every other email.

**Reliability.** The send pipeline is on the reliability list. Tests cover a repeated key under load (two calls at
once send one email), a missing `{{data}}` field (refused before sending), a suppressed address (refused, logged),
and a provider error (retried, then logged as failed once).

**Data.** Migration 187: `emails.kind` gains `transactional`; `transactional_sends (id, workspace_id, email_id,
message_id, idempotency_key unique per workspace, data jsonb, created_at)`.

## G7. 1-click move from Mailchimp, Kit and beehiiv

On the Apps page, under Move from another tool. The person signs in (Mailchimp and Kit are already in the catalog;
beehiiv takes an API key). One screen shows what was found: each list or publication with its size. The person
picks which come across. A job then copies, for each one:

- people, with consent, their sign-up date and tags (Mailchimp and Kit tags, beehiiv custom fields);
- unsubscribed and cleaned people as suppressed, so nobody who left gets email again;
- one Claritia list for each list, or one newsletter for each beehiiv publication with its past issues in the
  archive (beehiiv posts API: check).

Progress shows on the card, and the job can run again without making duplicates. Tests use saved API pages,
including a page that fails halfway, and check that an unsubscribed person can never come across as subscribed.

## G8. Analytics page

A new sidebar item under Email. One page answers "is my email working?":

- Top: four numbers for the period picked (30 days, 90 days, 12 months): people on your lists, emails sent, open
  rate, click rate, each with its change.
- A chart of list growth (joined and left), reusing `NewsletterChart.tsx`.
- Tables: best emails by click rate, best workflows by people finished, top signup sources (forms, newsletters,
  Shopify, imports), and forms by fills and bookings.

All numbers come from tables Claritia already keeps (`email_messages`, `email_events`, `subscription_events`,
form fills, meetings) through one SQL function, `workspace_analytics(period)`, in migration 189. Opens use
`bot_open` (183), so Apple Mail and scanners don't count. A pg test checks each number against hand-made rows.

## G9. Home page

The app opens on Home in place of Forms. Home holds:

- the Get started list until it's done;
- this week: meetings booked, form fills, people added, emails sent, each linking to its page;
- what's next: upcoming meetings, scheduled sends, and drafts not sent yet;
- one row of shortcuts: New form, New email, New newsletter.

It reads from the same function as G8. CLAUDE.md's "The app opens on Forms" changes to Home.

## G10. Agent bar on every page

**What people see.** A bar at the bottom of every page: "Ask Tia anything". It opens a panel on the right that keeps
the page in view. Tia can answer questions about the account ("How did last week's newsletter do?") and do work
("Make a list of people who booked in November", "Draft a welcome email for Shopify customers"). Anything that sends,
deletes or changes something live shows a Confirm card first.

**How.** The bar calls the same tools the MCP server has (`src/lib/mcpTools.ts`, forms and emails MCP), run as the
signed-in user with their role. The page's context (which form, email or newsletter is open) goes with each question.
Chats are kept for each user. Claude Sonnet 5.5 answers, with prompt caching on the tool list.

**Reliability.** Tool calls go through the step cache. Tests replay saved chats and check that a send without
Confirm is refused, and that a member can't do what their role can't.

---

## Built

All ten are built on `claude/newsletters`, with migrations 185 to 190:

- 185 `apps`: setup steps and the Apps page (G1, G2).
- 186 `app_intake`: Shopify, Stripe customers, sign-in and website tools (G3 to G5).
- 187 `transactional`: the send API at `POST /api/v1/emails/send` (G6).
- 188 `moves`: Move from another tool, `src/lib/sources/moves.ts`, job `move_page` (G7). The beehiiv posts API
  is read from saved pages only (check against a live account).
- 189 `analytics`: `workspace_analytics(ws, days)` for Analytics and Home (G8, G9).
- 190 `agent`: `agent_chats`, `src/lib/agent/agent.ts`, the Ask Tia pill and panel (G10).

Browser check: `scripts/growth-check.ts`.

## Running cost

Prices from this repo's table in `src/lib/ai/cache.ts` (Sonnet 5.5 at $2 in and $10 out per million tokens) and
`docs/integrations-plan.md` step 14 (Composio).

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Server | $0 (same OVH server; the Shopify and import jobs run on `claritia-intel`) | $0 to start; watch Postgres size as Shopify and imports add contacts (check) |
| Shopify, Clerk, Auth0, Supabase, website tools | $0: webhooks and our own Shopify app; a Shopify Partner account is free (check) | $0 (check) |
| Composio | Inside the 100,000 free calls a month | Inside the $29 Pro plan's calls at this size (check) |
| Transactional sends | Same price per email as any send. Guess: 2,000 a team a month = 100,000 emails; inside the current sending plan (check) | 1,000,000 emails a month; check the sending provider's price at that volume |
| Imports | $0: API calls to Mailchimp, Kit and beehiiv | $0 |
| Analytics and Home | $0: SQL on our own database | $0 |
| Agent bar (Claude tokens) | 30 questions a team a month, about 3 turns each with 6,000 tokens in (mostly cached) and 800 out, about $0.05 a question: about $75 (check) | About $750 (check) |
| Total | About $75, plus any sending above the current plan | About $780, plus sending at volume |
