# Headless Claritia: approve in Claude, manage in Claritia

Status: plan, 17 December 2026.

People talk to Claude and approve there. Claritia is where every deliverable lives: you see it, open it, change it by
hand and watch how it does. Claritia also learns the company from its website first, so everything Tia and Claude write
starts on-brand.

## What we have today

- **The brand book** (`docs/brand-capture.md`, `src/lib/brand/book.ts`): from the website we already read colors,
  fonts, buttons, imagery and **voice** (tone, words, words to avoid, calls to action). We don't read what the company
  does, who it sells to or how it positions itself.
- **Tia's notes** (`tia_notes`, 216): up to 60 short notes Tia keeps. They aren't laid out as a company profile and
  nobody fills them at signup.
- **The Claritia connector** (`/api/mcp`, with OAuth already in place): forms, routing, emails and tests. It can't see
  campaigns, social posts or anything that waits for an OK, so approving still happens in the app.
- **Approve buttons in the app**: Social › Calendar (Approve all), Campaigns › Needs you, a campaign's page, the post
  editor.
- **Get started** (`GetStarted.tsx`): six steps about calendars, meeting types and forms.

## Part 1. Learning about your company

**At signup, right after the workspace is made**, one screen like Quotient's:
- Left: Business name and Website, then **Read my website**.
- Right: "Learning about Acme", with a live count (0 of 3 complete) and three tabs that fill in as they finish:
  **Company overview**, **Ideal customer** and **Messaging and positioning**. Each tab shows what Claritia wrote, with
  the pages it read.
- **Skip** goes on to the app, and the reading keeps going in the background.

**How it reads.** A `company_read` job on the jobs queue:
- It fetches the home page and up to 8 more pages it finds (about, pricing, customers, product, blog index) with the
  site fetcher we already have (`src/lib/brand/fetchSite.ts`). Private addresses are refused, as today.
- One Claude call (Sonnet 5.5, structured output) writes the three sections. It goes through the step cache, so reading
  the same pages again costs nothing.
- The brand book's quick read and deep read run beside it, so the look and voice are ready at the same time.

**Where it lives.** Migration 217 adds `company_memory`: one row per section (`overview`, `icp`, `messaging`), with the
text, the pages it came from, who changed it last and when.
- **Settings › Company** shows the three sections. People edit them in place, and **Read my site again** starts a fresh
  read. A section someone edited by hand is only replaced if they say so.
- Tia reads all three in every chat. Claude reads them through the connector (`get_company`, Part 2), so writing in
  Claude starts on-brand too.

## Part 2. Approving in Claude

**The connector grows to cover campaigns.** New tools on `/api/mcp`, built on Tia's campaign tools
(`src/lib/agent/campaignTools.ts`) so both share one set of rules:
- `get_company`: the three sections and the brand voice.
- `list_campaigns`, `get_campaign`, `plan_campaign`, `create_campaign`: plan and make a campaign from Claude.
- `whats_waiting`: everything waiting for an OK across campaigns (emails, social posts, forms, landing pages), each with
  its text, when it goes out and a link to open it in Claritia.
- `approve`: one or many. Claude's own "allow this tool?" prompt is the confirm step. Social posts go to Capybaroar as
  scheduled. Emails get their send time.
- `ask_for_changes`: a note on one deliverable. Tia rewrites it and it waits again.
- `get_results`: how a campaign and each piece are doing.

**Connect Claude** becomes a step people take once: Settings › Claude shows the connector address
(`https://app.tryclaritia.com/api/mcp`) and the three clicks in Claude (Settings, Connectors, Add custom connector).
Sign-in uses the OAuth we already have.

**The app stops approving.**
- Approve, Approve all and Review one by one go away from Social › Calendar, Campaigns › Needs you, a campaign's page
  and the post editor.
- A deliverable that waits shows a **Waiting for OK** tag and an **Open in Claude** button that starts a chat with the
  ask already typed ("Show me what's waiting in the Webinar campaign"). Whether Claude takes a prompt in its address is
  marked "check" until we try it; if it doesn't, the button copies the prompt.
- Editing by hand stays in the app. A hand edit sends the piece back to Waiting for OK.
- One status line everywhere: Draft, Waiting for OK, Approved, Scheduled, Live, Failed.

## Part 3. Deliverables, where you manage everything

Each campaign's page gets a **Deliverables** view like Quotient's:
- A grid of cards: a real preview on top (the email, the post as it shows on its network, the form, the landing page),
  then its kind with its icon, its name, its date, who made it (AiTag for Tia or Claude) and its status tag.
- A Grid and List switch, and a search.
- Each card opens its own editor, as today: the email on Design, the post in Social, the form in Form Studio, the page in
  its editor.
- Campaigns gets the same grid across every campaign as a view of its own, so one place shows everything in flight.

Previews draw in the browser from what we already store (email HTML scaled down, the post card, the form's first page),
so they add no cost.

## Part 4. Empty screens and Get started

- **Every empty screen keeps its drawing** and gets one prompt card under it, like Quotient's "Can you help me create a
  flow to welcome new customers?". Clicking the card sends the prompt to Claude (or Tia while Claude isn't connected).
  One prompt for each screen: Calendar, Posts, Inbox, Analytics, Campaigns, Workflows, Forms, Landing pages.
- **Get started** changes to: Learn about your company, Connect Claude, Connect your social accounts, Set up your
  sending domain, Put a form live, Invite a teammate.

## Order of work

| Step | What | Size |
|---|---|---|
| H1 | Migration 217 (`company_memory`), its pg test, the `company_read` job, Settings › Company | 1 day |
| H2 | The signup screen "Learning about …", with tabs and Skip | 1 day |
| H3 | Connector tools (Part 2) with tests, and Settings › Claude | 1.5 days |
| H4 | Approve taken out of the app, Waiting for OK, Open in Claude, one status line | 1 day |
| H5 | Deliverables grid on a campaign and across campaigns | 1.5 days |
| H6 | Prompt cards on empty screens and the new Get started | 0.5 day |
| H7 | Checks (tsc, tests, pg, browser pictures in light and dark), docs, CLAUDE.md, then ask before push and migrate 217 | 0.5 day |

## Running cost

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Company read: Sonnet 5.5 at $2 in / $10 out per million tokens ("check": from Anthropic's price table, not confirmed on the page this session). About 40,000 tokens in and 5,000 out, so about $0.13 a read. Counted as 2 reads a team a month (signup plus one Read my site again). | about $13 | about $130 |
| Approving and writing in Claude: runs on each person's own Claude plan | $0 | $0 |
| Connector calls, the job and the new table: on the OVH server we already pay for | $0 | $0 |
| Previews: drawn in the browser | $0 | $0 |
| **Added each month** | **about $13** | **about $130** |

Reads of pages that haven't changed hit the step cache and cost nothing, so the real figure should be lower.
