# Transactional workflows

An email an app sends (a sign-in code, a receipt, a password reset) is a workflow, December 2026. The separate
Transactional page is gone; emails made there are in the Workflows list, and their API calls and IDs work as before.

The setup that makes these emails and connects the app: `docs/connect-your-app.md`.

## How it works

1. The app calls `POST /api/v1/events` with the event's name, the person's email and the details in `properties`.
2. A live workflow with an API event trigger and **Transactional** on (`Body.tx`) starts at once, in the same call.
3. Every email before the first wait goes through the transactional sender (`transactional_send_v2`, 232). The answer lists
   each one's ID and status.
4. Steps after a wait follow the marketing rules (consent, the cap, quiet hours, a footer) unless the email's own
   Transactional switch is on.

- **A call is refused, with nothing sent,** when a detail is missing, there's no From address, the plan's transactional
  emails are used up, or the workflow is paused. The app gets the reason.
- **Every call sends.** There's no once per person. An idempotency key keeps a repeated call from sending twice.
- **No contact is needed or made** unless the call sends `add_contact: true`.
- **A detail** is `{{event.code}}`. With no fallback the call must carry it; `{{event.name|there}}` is optional. A button
  can open one (`{{event.reset_link}}`).

## Privacy

**Hide details after sending** is on for a new transactional workflow. The details stay with the run only while it needs
them (`workflow_run_data`), are never saved on the person or in their activity, and are hidden in Logs once the email went.

## Where things are

| Part | Where |
|---|---|
| Which emails are transactional, the details, samples and the example call (pure, tested) | `src/lib/workflows/tx.ts` |
| Sample details an email is shown and tested with: written sets for our own products, else a guess from the name; Sample or Blanks in the email panel | `src/lib/workflows/sampleData.ts`, `eventSamples.ts`, `EmailInPanel.tsx`, `tests/emailSamples.test.ts` |
| Sending, runs, hiding, test sends, folders | `supabase/migrations/233_transactional_workflows.sql` |
| The API | `src/app/api/v1/events/route.ts`, `src/lib/workflows/apiEvents.ts` |
| The trigger's switches, details and API sheet | `Inspector.tsx`, `CallSheet.tsx` in `src/components/app/workflows` |
| Test: real sends to 1 to 5 addresses, 100 an hour, counted toward no limit | `TxTest.tsx`, `/api/workflows/test` |
| New workflow: Transactional email, blank, from a template or described to Tia | `NewWorkflow.tsx`, `src/lib/workflows/fromWords.ts` |
| Logs of every transactional email | Emails › Workflows › Logs (`src/components/app/emails/tx`) |
| Checks | `tests/txWorkflows.test.ts`, `tests/automationFromWords.test.ts`, `tests/pg/transactionalWorkflows.pg.ts` |

## Monthly cost

No new service. An email costs what it did from the Transactional page and counts toward the same monthly allowance of
the plan. Describing one to Tia is the same single AI call as describing any workflow.

| Stage | Added per month |
|---|---|
| Beta (50 teams) | $0 |
| Growth (500 teams) | $0 |
