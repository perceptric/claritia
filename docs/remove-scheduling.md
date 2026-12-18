# Removing Scheduling

Claritia is now Emails, Workflows and Forms, plus Campaigns, Social, Audiences and Landing pages. Scheduling (the
meetings product) is gone from the app, the API, the worker and the website. Nobody signs in to a calendar any more:
there is no Google Calendar, Outlook calendar or Zoom sign-in. The tables stay in the database, unused, like those of
Newsletters and the CRM. Migration 224 stops the database from queuing meeting work.

## What was removed

- **Screens:** Scheduling (Meetings, Meeting types, Availability, booking page, links and polls, reminders, payments),
  Routing and Reps screens, Settings › Team people's calendars, the meeting events in Settings › Webhooks, and the
  Scheduling section of the sidebar. Old `/scheduling`, `/meetings` and `/routing` addresses open the app's start
  (Emails › Workflows).
- **Create and ⌘K:** New meeting type, Book a meeting and the other meeting entries. Get started and Welcome have no
  calendar step. The Scheduling hues are gone from `hueOf`.
- **Public pages and APIs:** `/book/...`, `/booking/...`, the booking embed (`<claritia-book>`; `@claritia/embed` 0.2.0
  drops `ClaritiaBook`, a breaking change), `/api/meetings/*`, `/api/calendar/*`, `/api/routing`, `/api/forms/book`,
  `/api/book/overlay`, and `src/lib/meetings`. A link domain's root and `/book` paths are not found.
- **Calendar sign-ins:** the Google Calendar, Microsoft calendar and Zoom OAuth flows and their providers.
- **Forms:** the Booking page ending, instant booking (times inside the form), the Meeting field and Scheduling page.
  A form whose saved ending was a booking ends on its thank-you. The scheduler links (Calendly, Cal.com and the rest)
  are gone from the Ending.
- **Workflows:** meeting triggers and steps, the Meetings folder and the meeting system emails. Saved meeting workflows
  are left out when the list is read and never run. New follow-up offers When they send it only.
- **Landing pages:** the booking block. Saved booking blocks are left out; a `#booking` link goes nowhere.
- **Tools:** Calendly and Cal.com webhooks, Zoom, Stripe paid meetings, Slack `/book`, text booking reminders.
- **Elsewhere:** meeting webhooks, Salesforce Events (meetings no longer sync; forms and emails still go as Tasks),
  meeting export columns, meeting merge fields, meeting numbers in stats and Results, meeting plan limits, Tia's and
  the MCP server's meeting tools, the meeting endpoints in `/docs/api`, the Booked a meeting ready-made audience,
  the segment meeting condition (a saved segment with one has to drop it before it saves again; its SQL still reads).
- **Worker:** the calendar and meeting jobs (`calendar_refresh`, `calendar_watch`, `calendar_reconnect`,
  `meeting_sync`, `meeting_notify`, `meeting_remind`, `meeting_after`, `meeting_book_later`, `meeting_team_run`,
  `form_not_booked`, `routing_abandon`).

## What stays

- **Data:** every Scheduling table and row (`meetings`, `meeting_types`, `availability`, `calendar_accounts`,
  `calendar_lists`, `busy_blocks`, `booking_profiles`, meeting workflows and the rest), and their functions. Nothing is
  dropped, so the change can be undone by code alone.
- **Form payments:** Stripe Connect, PayPal and Square for payment pages in forms. The old Stripe webhook address for
  paid meetings is kept as an alias of the form payments one, so a Stripe account set up before still delivers.
- **Router plumbing:** the router tables and code that forms still use to assign an owner. Its screens are gone.
- **`meeting_webhook` job kind:** it still carries form fill webhooks under its old name.
- **Mailboxes:** a person's connected mailbox moved to Settings › Profile.
- **Billing seats:** still counted from `plan_hosts`. Whoever owns pricing should decide what a seat means now.
- **Readable leftovers:** the email meeting block and the campaign meeting piece still read and render when saved
  before, but can't be added.
- **Cleaned up after:** form templates no longer end on "Pick a time" or "Book a call" (their endings say the team
  will reach out, and the `booking` flag is gone); a person's panel and the Audiences activity column no longer count
  meetings; the Salesforce Campaign link takes forms only; system mail comes from `SYSTEM_FROM` (or the old
  `MEETINGS_FROM`), with `hello@mail.tryclaritia.com` when neither is set; Form Studio's hidden meeting panel is gone.

## Migration 224

`supabase/migrations/224_remove_scheduling.sql`, safe to run more than once:

1. `job_kind_removed` gains the 11 Scheduling kinds on top of the CRM kinds from 140, so `enqueue_job` and a direct
   insert into `jobs` drop them on the way in (the `jobs_drop_removed` trigger).
2. Unschedules the `claritia-calendars` and `claritia-meetings` cron jobs when pg_cron is there.
   `calendars_due()` returns 0 and `meetings_tick()` does nothing, so a stray call queues nothing.
3. Deletes queued and running jobs of the removed kinds, and revokes those functions from `public`, `anon` and
   `authenticated`.

No table, row or column is dropped. `tests/db/jobs.sql` checks each removed kind is dropped (through `enqueue_job` and
a direct insert), that `meeting_webhook` is kept, that `calendars_due()` is 0 and that `meetings_tick()` queues
nothing; `tests/pg/jobLanes.pg.ts` checks `enqueue_job` returns no id for `meeting_notify`.

## Running cost

Removing Scheduling adds nothing to the monthly bill. It takes away what the meetings work cost (figures from
`docs/meetings-scheduler.md` Part 5 and `docs/meetings-plan.md` Part 7, which assumed about 150 meetings a team a month
at Beta and 200 at Growth):

| Item | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Calendar refresh, meeting sweep and reminders on the worker (now on the OVH server, no separate worker) | $0 change | $0 change |
| Meeting emails no longer sent (about 4 a meeting, about 30,000 a month at Beta and 400,000 at Growth) | about $20 less (check) | about $90 to $350 less (check) |
| Text reminders no longer sent (Twilio, only for teams that turned them on) | small, less (check) | small, less (check) |
| Google Calendar API, Microsoft Graph and Zoom API (free within quotas) | $0 | $0 |
| Database: meeting rows stop growing (they stay stored) | $0 | $0 |
| Claude tokens: Tia's and MCP's meeting tools leave the tool list, so each chat sends a little less | slightly less | slightly less |
| **Added per month** | **$0** | **$0** |

There's no new service, server or AI call.
