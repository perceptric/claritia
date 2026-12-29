# Workflows

Workflows is the first item of the Email section (13 November 2026, docs/workflows-plan.md Part B): the Emails item is
gone, and every email a team sends from Claritia is a step of a workflow. The address is `/emails/automations/<id>`
(`/emails/automations/new` picks a template); old `/workflows` and `/emails/campaigns` addresses still open.

Workflows is where every automated email lives, meeting reminders included. It replaced Emails: the
Journeys, Emails, Library and Brand tabs are gone, and the senders stay in Settings › Sending.

## The page

- Emails › Workflows lists every workflow and every one-time send in one table, with a rail of folders, tabs and a
  search; New workflow asks what starts it. Meeting workflows sit under their meeting type. See
  `docs/email-workflows-plan.md` (`src/components/app/workflows/Home.tsx`).
- **A transactional email** (a code, a receipt) is a workflow an API event starts; emails sent by their ID are rows here
  too. See `docs/transactional-workflows.md`.
- **A folder** (`/emails/automations/folder/<id>`) shows only what's in it; **a workflow**
  (`/emails/automations/<id>`) opens the editor at full width, with its folder to go back.
- The workflow sits on a dotted canvas (`flow-dots`), like Scoring's flowchart. Scoring's lines are measured from the
  cards (`src/components/app/FlowLines.tsx`): one near-black weight, smooth S-curves and an arrowhead into each card. The
  first column is ICP fit.
- The first visit makes folders from the old groups: one per lifecycle stage in use (Trial, Pipeline, Customer), then
  Workflows for the rest (`workflow_folders_start`, `supabase/migrations/100_workflow_folders.sql`). Before 100 runs,
  the page groups by stage as it did, without folder actions.
- With no workflows yet, an owner sees the build screen that writes the lifecycle journeys.
- Emails' old addresses open here (`resolveRoute` in `src/lib/nav.ts`).

## The editor

The flow is on a canvas that pans and zooms like the Emails canvas (docs/email-unify-plan.md, E4). Cards say every
setting in one line; the + between them adds a step from a menu you can search; drag a card onto a + to move it, ⌘D
copies the picked step and Delete removes it. The panel has Settings (the trigger as cards, each step's fields, Insert
data on messages) and Test (pick a person and see what the step would do for them; nothing is sent).

## Emails in a workflow

Each email step is one email. It opens two ways, and both are the same email:

- **In the step's panel**: From (your team or their owner), the subject with Insert data, and the email itself as it
  will look. A click on its words types in place, with bold, italic, links and Insert data
  (`src/components/app/workflows/EmailInPanel.tsx`, the canvas's own typing). **Rewrite with Tia** writes it again.
- **On the Emails page**: **Open full editor** opens it on the workflow's group canvas for the design (blocks,
  colors, pictures, Tia, versions, comments). **Back to workflow** comes back, with the changes already here.

There's no Approve. **Publish** shows every email once (its picture, subject and sender) with what changed, and takes
each email as it is on the Emails page right then. The Footer block (address and unsubscribe link) is added for you
when an email has none (`withFooter` in `src/lib/workflows/stepEmails.ts`), in the panel, on the cards and in what's
sent. Under the hood each email is still the step's editing copy in `emails` (kind journey, 163), kept in step with the
draft; Publish reads the copies, so the two can never disagree. An email edited since the live version shows
**Changed since publish** on its card and in the panel. When a teammate changes an email on the canvas meanwhile, the
editor takes their version and keeps only the edits to parts they didn't touch (`takeCopies`).

Emails are built as one-time sends are (`buildForSend`), so Show to and snippets work the same. When the database or an
email provider doesn't answer, the step is tried again every 5 minutes for a day; **Try again** in Run history starts a
run that gave up where it stopped, and never takes another branch than the one it took (262).

## The meeting workflows

The emails Claritia sends for every meeting are workflows in a **Meetings** folder, made live the first time Workflows
or Emails opens. Since 218 each meeting type has its own six, and Pick a time stays one per workspace
(`docs/email-workflows-plan.md`) (`src/lib/workflows/meetingFlows.ts`, `supabase/migrations/165_meeting_flows.sql`,
`src/components/app/workflows/meetingSetup.ts`):

| Workflow | Trigger | Steps |
| --- | --- | --- |
| Booking confirmed | Meeting booked | Booking confirmed (to the guest, with the invite), New booking (to the host) |
| Reminders | Meeting booked | Delay until 1 day before, Reminder; Delay until 1 hour before, Reminder |
| Meeting moved | Meeting moved | Meeting moved (to the guest, new invite), Moved booking (to the host) |
| Meeting canceled | Meeting canceled | Meeting canceled (to the guest), Canceled booking (to the host) |
| After the meeting | Meeting booked | How did it go (to the host, when the meeting ends) |
| No-show follow-up | Marked no-show | No-show follow-up (to the guest) |
| Pick a time | Form sent, no booking | Pick a time (to the lead) |

- Their emails are **Meeting email** steps: the System emails (docs/system-emails.md), edited in the step's panel with
  a sample meeting's values, or on the canvas through Open full editor. The meeting worker sends them, so the invite,
  one send per meeting, the host's inbox and the retries are as before; the workflow engine passes over them.
- Pausing a workflow, or taking a step out and publishing, stops that email. **Reminders** sets when reminders go
  (its Delay steps, in days and hours; a meeting type's reminder of 15 minutes became an hour); pausing it stops them.
  Reminders already queued keep their time.
- Booking confirmed, Meeting moved and Meeting canceled carry the invite: no Pause or Delete, and the guest's email
  can't be removed or copied. Steps can be added to any of them (a Slack note, a text), and those run like any step.
- The first time they're made, the older starting drafts they replace (Meeting announcement, Meeting follow-up,
  No-show follow-up) go if they were never published.
- A workspace without them (never opened since 165), or a read that fails, sends as before.
- Tested in `tests/meetingFlows.test.ts`, `tests/pg/meetingFlows.pg.ts` and `scripts/automation-check.ts`.

## A form's own workflow

Every form has one (`workflows.form_id`, `supabase/migrations/234_form_workflows.sql`), made with it and gone with it.

- It starts with two steps, both on: **Thank-you email** (`reply`) to the person and **Email your team** (`team`). Any
  other step can follow. These two kinds are only in a form's workflow (`src/components/app/workflows/FormSteps.tsx`).
- It runs once for every answer that isn't spam or a test, also for one with no email address. The run starts with the
  answer (`form_flow_start`), never from the scan the other workflows use.
- The two emails go out the way the form's emails always did (`worker-intel/jobs/forms.ts`) and are claimed per answer
  (`form_notify_sent`), so a job that runs twice sends once. When the email service says not now, the run waits at that
  step and sends only what's left.
- Publishing the form publishes the workflow and turns it on, unless someone switched it off. A pause of the form leaves
  the workflow as it is.
- It takes its form's name, can't be deleted, renamed or copied by itself, and doesn't count toward the 100 workflows. A
  copy of a form brings its steps along.
- Forms made before 234 got theirs from the emails they had, with the same words and addresses. With both off, the
  workflow is there, switched off.
- Post in Slack stays in the form's Settings › Integrations.
- Running cost: `docs/forms-guided.md`.

Tested in `tests/formNotify.test.ts` and `tests/pg/formWorkflows.pg.ts`.

## A delay before a date

A **Delay** is a Duration, or **Before a date**: it ends a number of days before an event's date, at an hour in the
person's own time zone (`date` on the wait step). The **Event registration** template uses it for its reminder, and
can't be published until the date and the words in brackets are filled in.

- Someone who signs up on the day before, after the hour, gets the reminder at once. From the event's day on it's too
  late: the run ends at the delay and nothing after it goes. The same for a run that was paused past the day
  (`dateMissed` in `src/lib/workflows/times.ts`).
- People already in a workflow stay on the version they started on, so when an event moves, those already registered
  keep the old date.
- Running cost: nothing is added at Beta (50 teams) or Growth (500 teams).

Tested in `tests/workflows.test.ts` and `tests/pg/workflows.pg.ts`.

## The starting set

Every workspace also gets two form drafts the first time anyone opens Workflows (`workflow_defaults`, 119; the bodies
are `STARTING` in `src/lib/workflows/templates.ts`): Form announcement in Notification and Form follow-up in Follow-up.
They send nothing until someone publishes them.

## Meeting reminders

The meeting's own reminders are the Reminders meeting workflow (above). A workflow of a team's own can send more:
Reminders are a workflow. The meeting screens no longer set them.

- A **Wait** can be **Before the meeting**: until that long before the contact's next booked meeting
  (`before: "meeting"` on the wait step, `src/lib/workflows/types.ts`).
- The **Meeting reminders** template: when a meeting is booked, wait until a day before, email; wait until an hour
  before, email. Its emails start unapproved, like every template's.
- Emails get `{{meeting_time}}` (in the guest's zone), `{{meeting_link}}` and `{{reschedule_link}}`.
- How it runs (`worker-intel/jobs/workflows.ts`, `src/lib/workflows/engine.ts`):
  - The run counts back from the contact's soonest booked meeting still ahead, of the trigger's meeting types when it
    names some (`meetingFor`).
  - A meeting that moves or is canceled wakes the run at once (`workflow_meeting_changed`,
    `supabase/migrations/101_workflow_reminders.sql`). A move parks it again for the new time; a cancel ends it.
  - A reminder more than 30 minutes late is skipped, along with the steps up to the next reminder (`nextReminder`), so
    a meeting booked for today never gets "see you tomorrow".
- Once a live workflow triggered by meetings has a Before the meeting wait, the meeting's own reminder emails stop for
  that workspace (`remindersByWorkflow` in `worker-intel/jobs/meetings.ts`), so nobody gets two. Until then, and
  before 101 runs, the meeting's reminders go as they did.
- Tested in `tests/workflowReminders.test.ts`.

## Monthly cost

Nothing is added. No new service and no AI call; a waiting reminder costs one database read each time it wakes.

| Stage | Added per month |
|---|---|
| Beta (50 teams) | $0 |
| Growth (500 teams) | $0 |
