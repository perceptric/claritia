# Emails › Workflows

17 December 2026. The workflow is the email: every email Claritia sends lives in Workflows, one-time sends included,
and each meeting type gets its own meeting workflows when it's made.

## The sidebar

- The Email section is called **Emails**, with two pages: **Workflows** (`/emails/automations`) and **Performance**
  (`/emails/analytics`). The Campaigns list is gone from the sidebar; its old address (`/emails/campaigns`) and every
  removed address open Workflows. One-time sends keep their own page (`/emails/campaigns/<id>/<tab>`) and the canvas
  (`/emails/campaigns/group/<id>`), and both light Workflows (`src/lib/nav.ts`).

## The list (`src/components/app/workflows/Home.tsx`, `listData.ts`)

- One table of workflows and one-time sends (emails kind broadcast, read with `email_campaigns`), latest change first.
- A rail of folders on the left: Workflows (everything), each folder with its count and menu (Rename, Move up, Move
  down, Delete), No folder, and New folder. On a phone the rail is a Select above the table.
- Tabs All, Live, Scheduled, Paused and Drafts, and a search over names and what starts each one.
- Columns: Workflow, Trigger (the trigger, or "Sends once" / "Sent once, <date>"), Status, Emails, Sent, Opened,
  Clicked (opens and clicks from bots don't count), Changed, and a menu.
- Row menu: Open, Rename (`workflow_rename`, `email_rename`), Duplicate (`workflow_duplicate`, `email_duplicate`; not
  for meeting workflows), Move to folder (`workflow_set_folder`, `email_set_folder`), Send a test (one-time sends),
  Pause, Resume, Cancel sending (a scheduled or sending one-time send), Delete (workflows that aren't meeting
  workflows, and one-time sends that are drafts).
- Picking rows shows Publish, Move, Duplicate, Pause and Delete for the rows each one fits. Publish makes the picked
  drafts live after one confirm; the ones that can't be stay picked, each with its reason.
- Meeting workflows made for one meeting type sit under that type's row ("3 of 6 on"); opened, each has its switch.
  The three that carry the calendar invite are Always on, with a lock. Meeting workflows are switched off, never
  deleted: setup would make a deleted one again.
- **New workflow** asks "What starts it?": Send once, Form is filled, Meeting is booked, Joins a list, Link is
  clicked, Event from your app. Send once makes a one-time send and opens its page; the rest make a workflow with that
  trigger and open the editor. The dialog also has Describe it to Tia and Templates. In a folder, the new one is filed
  there (`NewWorkflow.tsx`).

## Meeting workflows for each meeting type (migration 218)

- `workflows.meeting_type_id` (cascade on delete). Each meeting type has its own six (Booking confirmed, Reminders,
  Meeting moved, Meeting canceled, After the meeting, No-show) with the trigger limited to that type; Pick a time stays
  one per workspace.
- Copies come from the workspace's set, else the oldest type's, else the starting set. Once every type has all six, the
  workspace-wide six are removed. A paused or edited workflow is never overwritten. Copies don't count toward the
  100-workflow limit.
- `meeting_type_flows(ws, type, items)` makes and answers one type's six; the meeting type panel calls it after a new
  type is saved and shows "<Type> is ready, with 6 workflows". `meeting_flows_ensure` fills any type that has none when
  Workflows opens.
- The meeting worker picks each meeting's own type's workflows (`flowsFor`, `forType` in
  `src/lib/meetings/systemSend.ts`), else the workspace's.
- The wording of the System emails stays shared across meeting types; on and off, reminder times and extra steps are
  each type's own.
- `emails.folder_id` files a one-time send in a workflow folder.

## The meeting type panel

Scheduling › Meeting types › a type: the Notifications section is now **Workflows**: the type's workflows with their
switches and Edit, any other workflow booked for that type, Add workflow (a workflow that starts when this type is
booked) and Open in Workflows (`src/components/app/scheduling/TypeWorkflows.tsx`).

## Checks

- `tests/pg/emailWorkflows.pg.ts` (7 tests), `tests/pg/meetingFlows.pg.ts`, `tests/meetingFlows.test.ts`,
  `tests/nav.test.ts`.
- `scripts/automation-check.ts`: the rail, tabs, columns, one-time sends beside workflows, a meeting type's row and
  switches, the row menu, picking rows, New workflow, a folder, and one workflow.

## Running cost

No new servers, services or AI calls. The list adds one count query per workflow for clicks, read once a minute at
most.

| Stage | Added per month |
| --- | --- |
| Beta (50 teams) | $0 |
| Growth (500 teams) | $0 |
