# Campaigns like Notion, with project management

Status: plan, with the full build plan below. Nothing here is built yet. Demo: `docs/demos/campaign-notion.html`.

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

## Build plan

Eight stages. N1 to N6 ship together as one release; N7 and N8 follow. Each stage ends with tsc, `npm test`, its pg tests and its part of `scripts/campaigns-check.ts` passing, and screenshots looked at in light and dark.

### Addresses

| Address | Screen |
|---|---|
| `/campaigns` | Campaigns home, last view used |
| `/campaigns/v/<view id>` | Home on a saved view |
| `/campaigns/tasks` and `/campaigns/tasks/<view id>` | All tasks across campaigns (My tasks, Due this week, Tia's tasks are ready-made views) |
| `/campaigns/<id>` | A campaign, Overview tab |
| `/campaigns/<id>/<tab>` | tasks, pieces, calendar, docs, results, activity |
| `/campaigns/<id>/task/<task id>` | The campaign with a task open in a peek |
| `/campaigns/<id>/doc/<doc id>` | A doc inside the campaign |
| `/campaigns/<id>/piece/<piece id>` | Kept: a social piece in its editor |
| `/campaigns/notes` | Kept: Tia's notes |
| `/campaigns/templates` | Saved campaign templates |

`campaignsPage` in `src/lib/nav.ts` parses all of these; old addresses keep working.

### N1. Database (migration 219)

Tables and columns as in Data above, plus:

- `campaign_tasks.status` from `done` (done → Done, else To do); `done` stays and a trigger keeps it in step with `status`.
- `campaign_plans.doc` filled from `brief` (one paragraph block per line); `brief` is rewritten from `doc` on every save (plain text for Tia and search).
- `campaign_tasks.assignee`: a member's user id or the word `tia`. The old `who` text moves to a label when it doesn't match a member.
- `campaign_views` seeded per workspace on first read: home (All campaigns grouped by status, By status board, Timeline), tasks (My tasks, Due this week, Tia's tasks, All tasks), and per campaign (Table, Board, Timeline).
- `position` columns use fractional text keys (`a0`, `a0V`) so a drag writes one row.
- `updated_at` and a `rev` counter on plans, tasks and docs; a save with an old `rev` is refused and the screen reloads that row.

RPCs (security definer, member check, limits like 216):

| RPC | Does |
|---|---|
| `campaigns_home(p_view)` | Campaigns with owner, dates, goal and count, open tasks, next piece, starred; filter, sort and group from the view |
| `campaign_page(p_id)` | One campaign: properties, custom values, doc, Needs you, tab counts |
| `campaign_save(p_id, p_patch, p_rev)` | Title, icon, cover, properties, custom values, doc |
| `campaign_tasks_list(p_scope, p_view)` | Tasks for one campaign or across all, with filter, sort, group |
| `campaign_task_save(p_id, p_patch, p_rev)` and `campaign_task_add`, `campaign_task_move(p_id, p_status, p_after)`, `campaign_task_delete` | Task changes, each writing one activity row |
| `campaign_item_approve(p_id)` and `campaign_item_send_back(p_id, p_note)` | Approvals |
| `campaign_docs_*` (list, add, save, move, delete) | Docs inside a campaign |
| `campaign_comments_*` (list, add, resolve, delete) | Comments with mentions; a mention writes an alert |
| `campaign_activity(p_scope, p_before)` | Activity, 50 at a time |
| `campaign_views_*` (list, save, move, delete) | Saved views |
| `campaign_props_*` (list, save, delete) | Custom property definitions |
| `campaign_template_save(p_id, p_name)` and `campaign_from_template(p_template, p_start)` | Templates with dates relative to the start |
| `alerts_list`, `alerts_read` | The alert bell |

pg tests: `tests/pg/campaignTasks.pg.ts`, `campaignViews.pg.ts`, `campaignDocs.pg.ts`, `campaignComments.pg.ts`, `campaignTemplates.pg.ts`, and the backfill on 216 data. Flaky cases: two people saving the same task (the second gets refused, nothing lost), a drag between two moves, a template started across a month end and a time-zone change, Tia and a person changing one task at once.

### N2. The database kit (`src/components/app/db`)

Shared by Campaigns home, All tasks, a campaign's Tasks and Pieces tabs, and later by Forms and Audiences.

- `DbView.tsx`: view tabs (add, rename, duplicate, delete, drag to order), the toolbar, and the chosen view.
- `DbToolbar.tsx`: Filter (property, rule, value; and/or), Sort (several), Group, Properties (show, hide, order), search. Uses `Select`, `Checkbox`, our popovers; no browser menus.
- `DbTable.tsx`: on `@tanstack/react-table` and `@tanstack/react-virtual`; `Th` and `Td`; group rows that fold; column resize and drag; inline cells; a New row; keyboard (arrows, Enter to edit, Esc).
- `DbBoard.tsx`: columns by a select property, cards drag between and within columns (`@dnd-kit`), New in each column, a column folds.
- `DbTimeline.tsx`: CSS grid of days, weeks or months; bars drag to move and stretch at both ends; "waiting on" lines in SVG; a today line; scroll to today.
- `DbCalendar.tsx`: a month grid made from Social's calendar; drag a chip to another day.
- `cells/`: text, number, select and multi-select chips, person (avatars, Tia with the sparkle), date and date range (our date picker), checkbox, progress (goal), link to a piece.
- `viewQuery.ts`: one filter and sort model, turned into RPC arguments; unit tests for every rule.
- Nothing cut short with "…" except long data, with the full text on hover; every toolbar row wraps.

### N3. Campaigns home and All tasks

- `CampaignsHome.tsx` replaces the list in `CampaignsView.tsx`: the header (Campaigns, My tasks with its count, New campaign), the kit with campaign columns (name with icon and star, status, owner, dates, goal, open tasks, next), group by status by default.
- New campaign: a menu with Blank, From a template, and Plan with Tia (the old first prompt moves into Tia's panel).
- Peek: a click on a row opens the campaign over the list (centered, 900px, Esc closes, Open as page); a double-click or ⌘-click opens the page.
- Star a campaign from its row or page; starred ones sort first and show a star.
- The start screen (no campaigns yet) keeps `ToolIntro` with the drawing and three starters.
- `AllTasks.tsx` at `/campaigns/tasks`: the kit with task columns plus Campaign; My tasks first.
- Tia's panel on the home works across campaigns ("All campaigns").

### N4. The campaign page and its brief

- `CampaignPage.tsx` rebuilt: breadcrumb, people here, comments count, Share; the icon tile (pick from our icon set, colored by the Campaigns hue), the title (types in place), Planned by Tia tag.
- `Properties.tsx`: one row per property, click to change in place; Add a property (name and kind); drag to order; hide empty ones behind "3 more".
- Tabs under the properties, sticky under the header, with counts, kept in the address.
- Overview: Needs you (tasks in review, approvals, late tasks, missing audience), then the brief.
- `src/components/app/editor/`: the Tiptap editor used by the brief, docs and task descriptions.
  - Blocks: paragraph, headings 1 to 3, bullet and numbered lists, to-do, quote, callout, divider, code, picture (uploads to the `assets` bucket), link, table (simple), and our blocks: piece card, form card, workflow card, task (a real task, kept in step), Tia note.
  - `/` menu with search; `@` for people, Tia, pieces and docs; drag handle with + beside each block; Markdown shortcuts; paste from Google Docs and Notion keeps headings and lists.
  - Saves 600ms after typing stops with `rev`; shows Saved or a real error.
  - Styled with our tokens (Inter, 14px body in docs, tokens for every color), light and dark.
- Docs tab: a list of docs, New doc, drag to order; a doc opens at `/campaigns/<id>/doc/<doc id>` with the same editor.
- Pieces tab: the kit with piece columns (title, kind with its icon, status, goes out, approver, made by); open goes to the piece's own editor.
- Calendar tab: pieces and tasks with dates on `DbCalendar`; drag to move.
- Results tab: the numbers from 216 (sign-ups by `utm_campaign`, email opens and clicks, social results) as stat cards and one line chart.
- Activity tab: who did what, Tia's moves with the sparkle, 50 at a time.

### N5. Tasks, approvals, comments, alerts, templates

- `TaskPeek.tsx`: title, status, assignee, dates, priority, labels, piece, waiting on, subtasks (checklist that become tasks), the description in the editor, comments, and its activity.
- Assign to Tia: the task gets a Tia job (`campaign_task_tia`); she moves it to Doing, does it with her tools, then In review with a comment saying what she made. If she can't, she comments why and gives it back. One run per task change (job key `task:<id>:<rev>`), so a retry never does the work twice.
- Waiting on: a task can't move to Doing while what it waits on isn't Done (a person can override with a dialog).
- Approvals: a piece with an approver stays In review; Approve schedules it, Send back returns it with a note. The send pipeline checks `approved_at` before it sends a piece that needs approval (with a pg test).
- Comments on a campaign, doc, block, task or piece; mentions alert people; resolve folds a thread.
- Alerts: a bell in the header with unread count; email for mentions and assignments, at most one email per person each 15 minutes (`alerts_email` job).
- The email when Tia finishes (245, `src/lib/campaigns/alertMail.ts`): one per campaign, once she has nothing left to do there (at most 3 hours after her first finished task, and a task she hasn't touched for 2 hours isn't waited for). It opens on the first email or form she made, drawn small in the team's brand, then her note, everything she made with its date and a Review link, and anything she's blocked on. What a run made is kept in `campaign_tasks.tia_made` and read by `alert_works`; when that read fails the email goes without its pictures. Someone who left the workspace gets no alert emails. Previews: `node --conditions=react-server scripts/alert-previews.ts`. Tests: `tests/alertMail.test.ts`, `tests/pg/campaignJobs.pg.ts`. Running cost: **$0 a month at Beta (50 teams) and $0 at Growth (500 teams)**: no AI calls, no new service, and fewer emails than before since a campaign's tasks now share one.
- Templates: Save as template from a campaign's menu; New campaign › From a template asks for a start date; Tia can start one.

### N6. Tia in the project, checks, docs

- New tools in `src/lib/agent/campaignTools.ts`: `list_tasks`, `add_task` (now with assignee, dates, priority, piece, waiting on), `change_task`, `move_task`, `comment`, `read_doc` and `edit_doc` (block by block, by block id), `add_doc`, `save_view`, `start_from_template`. `check_task` stays as a short form of `move_task`.
- Skills: a new `project` skill (how to split a campaign into tasks, who should own what, what Tia can do herself).
- Daily check job (`campaign_daily`, 7:40 in the workspace's time zone): late tasks go to Needs you; one line on the campaign's Activity. One short call per running campaign, through the step cache.
- MCP: the same task tools on the Claritia MCP server so Claude Desktop can run a campaign.
- `scripts/campaigns-check.ts` grows: home views (table, board, timeline), filters and groups, peek, a campaign's tabs, typing in the brief with `/` and `@`, a task moved on the board and in the timeline, assign to Tia with a stubbed model, approve, comment with a mention, alert, template. Screenshots of each.
- `tests/overflow.test.ts` covers the new toolbars; a unit test for `viewQuery`, the date math of templates and timelines, and the editor's Markdown import.
- Docs: this plan's status, `docs/tia-campaigns-plan.md` points here, CLAUDE.md's Campaigns line rewritten.

### N7. Live editing together (after N1 to N6)

- Add `yjs` and `y-protocols` to the relay; a `/collab` room per doc (`<workspace>:doc:<id>`) that carries Yjs updates and cursors, and saves a merged copy through `campaign_save` or `campaign_docs_save` every few seconds.
- The editor adds `@tiptap/extension-collaboration` and `@tiptap/extension-collaboration-caret` with `y-prosemirror`.
- Tables, boards and the peek refresh when someone else changes a row (a `changed` frame on the campaign's room).
- Flaky cases: two people typing in one block, one going offline and coming back, the relay restarting mid-edit. Nothing typed is lost.

### N8. The kit elsewhere (later, optional)

- Forms and Audiences homes move onto `src/components/app/db` so every list in the app works the same way.

### Packages

App (`package.json`): `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-placeholder`, `@tiptap/extension-task-list`, `@tiptap/extension-task-item`, `@tiptap/extension-link`, `@tiptap/extension-image`, `@tiptap/extension-table` (and row, cell, header), `@tiptap/extension-mention`, `@tiptap/suggestion`, `@tiptap/extension-drag-handle-react` ("check" that it's MIT in Tiptap 3), `@tiptap/extension-unique-id` (block ids for comments and Tia's edits, "check" license), `@tanstack/react-table`, `@tanstack/react-virtual`. N7 adds `yjs`, `y-prosemirror`, `@tiptap/extension-collaboration`, `@tiptap/extension-collaboration-caret`.

Relay (`relay/package.json`, N7): `yjs`, `y-protocols`.

All pinned to exact versions like the rest. If the drag handle or unique ID is not free, we write our own (one small extension each).

### Order and who does what

- N1 first (everything reads it).
- Then in parallel: N2 (the kit), the editor half of N4, and the server half of N5 (Tia's task job, alerts job, approval check in the send pipeline).
- Then N3, the rest of N4, the rest of N5.
- N6 last, then the full checks, then ask before pushing to main and running 219.

### Risks

- The editor's look: Tiptap ships unstyled, so every block is styled by us; budget for it.
- Big workspaces: hundreds of campaigns and thousands of tasks; the RPCs page and the table virtualizes. A pg test with 5,000 tasks checks speed.
- Tia doing work nobody asked for: she only runs on tasks assigned to her, and nothing sends without approval or the Confirm card.
- Old data: 216 campaigns, tasks and briefs move by the backfill; a pg test runs it on a copy of 216 rows.

## Running cost per month

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Libraries | $0 | $0 |
| Server and database (more rows, a little more CPU on the same OVH box) | $0 | $0 |
| Live editing (N7, on the relay that already runs) | $0 | $0 |
| Alert emails (through the existing sending, one email per person every 15 minutes at most) | about $0 | $1 to $10 |
| Tia doing assigned tasks (about 20 a team a month, about 25k tokens in and 5k out each, Sonnet 5.5 at $2 and $10 per million, "check") | about $100 | about $1,000 |
| Tia's daily check (built with no model call: late alerts and one "Late:" comment) | $0 | $0 |
| **Total added** | **about $100** | **about $1,000 to $1,010** |

Tia's work goes through the step cache, so a task she already did doesn't call the model again.

## What was built (N1 to N6)

- N1: migration 219 (`supabase/migrations/219_campaign_projects.sql`) and `tests/pg/campaignProjects.pg.ts`.
- N2: the views kit in `src/components/app/db` (table, board, timeline, calendar, toolbar, filters, sort, group, properties) and `src/lib/db/viewQuery.ts`, `src/lib/rank.ts`.
- N3: the Campaigns home as a database with saved views, All tasks, Templates, the task peek.
- N4: the campaign page with properties and tabs Overview, Tasks, Pieces, Calendar, Docs, Results and Activity; the Tiptap editor in `src/components/app/editor`.
- N5: task status, assignee, dates, priority, labels, subtasks, waits on; approvals with an approver; comments and mentions; the alerts bell; templates.
- N6: Tia's task tools and the `project` skill; the `campaign_task_tia` job, which asks the app to run Tia through `/api/campaigns/tasks/run` (the worker image can't run Tia's tools); `alerts_email` every 15 minutes; `campaign_daily` at 7:40 in the workspace's time zone; `scripts/campaigns-check.ts` covers the new screens.

Left for later: keyboard moves in the table, dragging columns, dragging and zooming on the timeline, or-filters, links in the editor's toolbar, live editing (N7), and campaign tools in the MCP server (it has none today). An alert email that fails to send is not tried again; the alert stays in the bell.

## The campaign page, tidied (December 2026)

- One line of facts under the name (`Facts.tsx`): status, dates, owner, goal with its bar, audiences and the channels' logos. Status, dates and owner change in place; the rest opens one small form with the link tag to copy. It takes the place of the tall list of properties.
- The page uses its whole width, from the left. Overview is the action items beside the brief, and stacks on a narrow window.
- Action items are an agenda (`Agenda.tsx`): each day named once, the network's logo in place of its name, how many pieces are written, and one black button for the step that comes first. What Tia handed back sits on top in one card, and a piece she's on says so (`docs/tia-works-plan.md`). What's set to go sits under Coming up.
- Calendar is Social's own calendar (`PlanCalendar.tsx`, `docs/social-plan.md`, One calendar for both).
- Pieces is in the order things go out, with real dates and statuses. The App and Created by columns are gone; Tia's mark sits beside what she made.
- Docs with none yet offers New doc and three that Tia writes from the brief: Messaging guide, Launch checklist, Questions and answers.
- The brief is one card (`BriefCard.tsx`): each line's short name over its words (Audience, Call to action, Offer), read from the lines of the doc (`briefRows`). Edit opens it as the doc it is, and Done closes it. A brief with headings, lists or cards shows as that doc.

Running cost: $0 more at Beta (50 teams) and at Growth (500 teams). No new service, server or AI call; the three docs are ordinary Tia chats, already counted.
