# Connect your app

Emails › Workflows › **Connect your app** (`/emails/automations/connect`), December 2026. A team picks the emails its app
sends, gets them as drafts in its brand, gives its AI coding tool a prompt (or a developer the code), and watches each
event arrive before publishing.

## How it works

1. **Emails your app sends.** Ready-made emails for software, a store or bookings, and any email the team names. Each
   becomes a draft workflow that starts on an event, such as `password_reset`.
2. **The drafts, in the brand.** Each email filled with a sample, or with its blanks marked.
3. **Connection to your app.** A prompt for Claude Code, Cursor, Lovable, Replit or v0, or the code in curl, Node, Python
   or PHP. A key made here can only send events.
4. **First events.** One row per event, checked every few seconds:

| State | Means |
|---|---|
| Not added | Nothing has come, and nobody has said the code is in |
| Code added | A developer or their AI tool said so, with the file. A claim, not proof |
| Detail missing | The real event came without something its email needs. Copy fix prompt has the words to fix it |
| Working | The real event came with everything |
| Stopped | It came on 5 days or more and has been silent for 3 days and 4 times its usual gap |

Claritia never reads the app's code. It knows an event is there when the event arrives.

- **While an email is a draft**, `POST /api/v1/events` answers 202 with `draft: true` and `missing`, and sends nothing. So
  a team can test every event before any email is real.
- **A wrong name** (`passwordReset`) answers 404 `unknown_event` with the closest name, and shows with a prompt to fix it.
- **Once live**, everything answers as before: a missing detail is refused with `missing_data` and noted.
- **Setup tips** go only to contacts, so `account_created` also sends `add_contact` and `consent` for people who agreed.
  `setup_finished` with `fields: { setup_finished: "yes" }` ends them.
- **In the editor**, the name of an event the app already sends is locked. Rename gives a prompt for the app. A detail the
  app doesn't send shows Not sent yet, and publishing a live workflow with one asks first.
- **In the list**, a live workflow whose event stopped shows Events stopped.

## Privacy

`app_events` holds names only: the event, the names of its filled details, when it came and the file someone reported. The
values (a reset link) are never saved there. Names no workflow uses go after 30 days, and a workspace keeps 200 at most.

## From a coding tool

Over MCP (`docs/mcp.md`): `list_app_emails`, `create_app_emails`, `get_app_events`, `report_app_events`. The tool makes the
drafts, adds the events, says where they are and checks what arrived. A person publishes.

## Where things are

| Part | Where |
|---|---|
| The ready-made emails | `src/lib/workflows/connect/sets.ts` |
| An email as a draft workflow | `src/lib/workflows/connect/make.ts` |
| Events to send, their states, wrong names | `src/lib/workflows/connect/events.ts` |
| The prompts and the developer's code | `src/lib/workflows/connect/prompt.ts` |
| What the API notes and answers | `src/lib/workflows/connect/arrive.ts`, `src/app/api/v1/events` |
| The table | `supabase/migrations/250_app_events.sql` |
| The screens | `src/components/app/workflows/ConnectApp.tsx` |
| MCP tools | `src/lib/workflows/mcp.ts` |
| Checks | `tests/connectApp.test.ts`, `tests/pg/appEvents.pg.ts`, `scripts/connect-app-check.ts` |

## Monthly cost

No new service and no AI call of ours: the team's own coding tool reads the prompt. An event adds one short database call,
and writes at most once a minute per event name.

| Stage | Added per month |
|---|---|
| Beta (50 teams) | $0 |
| Growth (500 teams) | $0 |
