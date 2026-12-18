# Campaigns like Notion, with project management

Status: plan. Nothing here is built yet.

## Why

Campaigns works today: Tia plans a campaign, and its page shows a goal, Needs you and a plan. It still reads like a report. The team can't run the work there: tasks have no owner from the team, no status past done, no comments and no board. This plan makes Campaigns look and work like Notion: each campaign is a page with properties and a brief you type in, and every list is a database you can see as a table, a board, a calendar or a timeline. Tasks become real project work, and Tia can take tasks like any teammate.

## What Quotient does (getquotient.ai, read Dec 18, 2026)

- A campaign holds "a brief, a task list, a calendar of everything going out, the deliverables (email broadcasts, social posts, blog posts, events, and documents), the flows and agent jobs that belong to it, its metrics, and the chats where the work happened."
- "Each campaign has one task list for your team and the Quotient Agent." Tasks have an owner. Jobs Quotient can't do ("Book speaker rehearsal") sit on the same list.
- "The email on the campaign calendar is the email that sends." A Metrics tab per campaign, an Automations tab with reminders beside the invite they follow.
- The agent works where you are (the app or Slack), plans from brand, personas and past results, and ships drafts. Claude or ChatGPT can "create a campaign, read its brief, and list, add, and update its tasks."
- Scheduled agent runs ("AI Jobs") can belong to a campaign.
- Their pages name no board, timeline, due dates, approvals, comments or dependencies. That's where Claritia can go further.
- Pricing: Free, Starter $49, Team $200, Pro $400 a month, overage $26 per 1k AI credits.

Claritia already matches most of this (brief, task list, calendar, pieces, chats, Tia notes). The gap is the Notion feel and real project tools.

## Where things live

Built for many campaigns: the sidebar has one Campaigns item and never lists campaigns or their parts.

- **Level 1, Campaigns:** every campaign in one database (grouped by status, or as a board or timeline), plus All tasks and My tasks across campaigns.
- **Level 2, one campaign:** its page holds its own sections as tabs under the properties: Overview (Needs you and the brief), Tasks, Pieces, Calendar, Docs, Results and Activity. The breadcrumb goes back to Campaigns.
- Nothing goes deeper than a peek: a task, a piece or a doc opens over the page, with Open as page.

Demo: `docs/demos/campaign-notion.html`.

## What the team gets

### 1. Campaigns home as a database

- Views as tabs across the top: **Table**, **Board** (by status), **Calendar** (pieces and tasks by date), **Timeline** (each campaign as a bar from start to end). Add a view, rename it, pick its filter, sort and group. Views are saved for the whole team.
- A toolbar like Notion's: Filter and Sort chips, Group by, a search, Properties (show or hide columns).
- Inline editing in every cell: status, dates, owner, goal, channels. A **+ New** row at the bottom of the table and each board column.
- Click a row: the campaign opens in a **peek** over the list (center, with Open as page). Tia's panel stays on the right.
- A **Tasks** tab next to Campaigns: every task across campaigns, with My tasks, Due this week and Tia's tasks as ready-made views.

### 2. A campaign is a page

- A big title you click and type in, an icon tile (from our icon set, colored by the Campaigns hue, no emoji), and an optional cover color.
- **Properties** under the title, one row each, click to change: Status, Dates, Owner, Goal (count and what counts), Channels, Audience, Tag, Made by. Add custom properties (text, number, select, person, date, checkbox, link).
- **The brief** is a document you type in, like a Notion page: headings, lists, to-do checkboxes, quotes, callouts, dividers, links, pictures, and blocks that show a piece or a form. Type `/` for the block menu; drag the handle to move a block. `/task` makes a real task, `/ask Tia` sends the block to Tia.
- Below the brief, tabs: **Tasks**, **Pieces**, **Calendar**, **Docs**, **Results**, **Activity**. Pieces and Tasks have the same table, board and timeline views as the home.
- **Docs**: pages inside the campaign (meeting notes, speaker brief, copy notes), each the same editor.
- Comments on the page, on a block, on a task and on a piece. @ a teammate or Tia. A person gets an alert in the app and by email.

### 3. Tasks that run a project

- Each task: title, status (To do, Doing, In review, Blocked, Done), assignee (a teammate or **Tia**), due date and start date, priority, labels, the piece it's for, subtasks, "waiting on" another task, and a description in the same editor.
- **Assign to Tia**: Tia does the task (writes the email, builds the form, drafts the post), moves it to In review and asks for an OK. Tasks she can't do she leaves to people.
- **Approvals**: a piece that goes out can need an approver. It stays In review until they approve; then it's scheduled.
- **Timeline**: tasks and pieces as bars across days, drag to move or stretch, lines for "waiting on".
- **Activity**: who changed what, and Tia's moves, on each campaign and task.
- **Templates**: save a campaign as a template (its properties, brief, task list and pieces with dates relative to the launch day). Start a new one from it, alone or with Tia.

### 4. Tia in the project

- New tools: list, add, change and finish tasks; assign; comment; read and edit the brief and docs block by block; make and change views.
- A daily check: Tia looks at each running campaign, moves late tasks into Needs you and writes one line on what's behind.
- Needs you stays the first thing on a campaign page: tasks in review, approvals and late tasks.

## Data (migration 219)

- `campaign_plans`: add `icon`, `cover`, `doc` (the brief as editor JSON; `brief` stays as plain text for Tia and search), `props` (custom property values), `template` (boolean).
- `campaign_props`: custom property definitions per workspace (name, kind, options, position).
- `campaign_tasks`: add `status`, `assignee` (a user or `tia`), `starts_on`, `priority`, `labels`, `item_id` (the piece), `parent_id` (subtasks), `waits_on` (task ids), `doc`, `done_at`, `made_by`. `done` stays in step with status for old code.
- `campaign_items`: add `approver`, `approved_at`, `approved_by`.
- `campaign_docs`: pages inside a campaign (title, icon, doc, position).
- `campaign_comments`: on a plan, task, item, doc or block; author, text, mentions, resolved.
- `campaign_activity`: one row per change (who, what, before, after).
- `campaign_views`: saved views (where: home, tasks or one campaign; kind: table, board, calendar, timeline; filters, sorts, group, shown properties, position).
- `app_alerts`: in-app alerts for mentions, assignments and approvals (reused by other parts later).
- RPCs follow the 216 pattern (security definer, workspace member check). pg tests for each, including a flaky case for Tia's task runs.

## Libraries

Today the app uses no editor or table library (it has `@dnd-kit` for drag). The plan adds:

| Need | Pick | License | Why |
|---|---|---|---|
| Brief and docs editor (blocks, `/` menu, drag handle, mentions) | **Tiptap 3** (`@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-*`, `@tiptap/suggestion`) on ProseMirror | MIT | The base Notion-style editors use. We style it with our tokens. Drag handle and other extensions that used to be paid were opened up in 2025 ("check"). |
| Not picked: BlockNote | Notion look out of the box, built on Tiptap | MPL-2.0, some parts GPL or paid | Its own look fights our brand style, and its extras need a license. |
| Database tables (columns, sort, group, resize, hide) | **@tanstack/react-table** | MIT | Headless: we keep `Th` and `Td` and our styles. |
| Long lists | **@tanstack/react-virtual** | MIT | Smooth tables with thousands of tasks. |
| Board drag | `@dnd-kit` (already in) | MIT | Already used by the workflow and email canvas. |
| Timeline | Our own (CSS grid + `@dnd-kit`) | n/a | Gantt libraries are heavy or paid (dhtmlx, Bryntum); ours is one file and matches the brand. |
| Calendar | Our own, from Social's calendar | n/a | Already built. |
| Live editing together (later) | **Yjs** + `y-prosemirror` through `claritia-relay` `/collab` | MIT | The relay already carries live canvas edits; this adds the brief. Phase N7, after the rest works. |
| `/` menu and @ list | Tiptap Suggestion + our `Select`-style popover | MIT | No `cmdk`: our ⌘K already exists. |

No new server or paid service.

## Steps

- **N1** Migration 219, RPCs, pg tests.
- **N2** The database kit: `DbTable`, `DbBoard`, `DbTimeline`, the calendar, the view tabs and the Filter, Sort, Group and Properties bar, saved views (`src/components/app/db`).
- **N3** Campaigns home on the kit, the peek, the Tasks tab with its ready-made views.
- **N4** The campaign page: title, icon, properties, custom properties, the Tiptap brief with `/` menu, drag handle and blocks for pieces and forms; Docs.
- **N5** Tasks: the task panel, subtasks, waiting on, assign to Tia, approvals, comments, mentions, alerts, activity, templates.
- **N6** Tia's new tools and the daily check; `scripts/campaigns-check.ts` grows to cover views, the brief, tasks and approvals; docs and CLAUDE.md.
- **N7** Live editing of the brief and docs together (Yjs over the relay).

Each step keeps the app working; N1 to N6 can ship together, N7 after.

## Running cost per month

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Libraries | $0 | $0 |
| Server and database (more rows, a little more CPU on the same OVH box) | $0 | $0 |
| Alert emails (through the existing sending) | about $0 | about $1 |
| Tia doing assigned tasks (about 20 a team a month, about 25k tokens in and 5k out each, Sonnet 5.5 at $2 and $10 per million, "check") | about $100 | about $1,000 |
| Tia's daily check (one short call per running campaign a day, about 3k in and 300 out) | about $15 | about $150 |
| **Total added** | **about $115** | **about $1,150** |

Tia's work goes through the step cache, so a task she already did doesn't call the model again.
