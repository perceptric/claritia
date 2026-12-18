# Two-way Salesforce sync: build plan

Goal: a Business workspace connects Salesforce once. After that, leads and contacts flow both ways on their own, and
Claritia writes what happened (forms, meetings, emails) onto the Salesforce record as activity.

## Where it stands today

- Sign-in works. `SALESFORCE_CLIENT_ID` and `SALESFORCE_CLIENT_SECRET` are set on the server.
- The only thing that runs is one-way: a form fill creates a Salesforce Lead (`src/lib/delivery/send.ts`).
- Most of the two-way code already exists and sits unused:
  - `src/lib/sources/salesforce.ts`: reads Leads, Contacts and Accounts changed since the last run (by `SystemModstamp`,
    5 minutes of overlap, deleted rows included). Writes changes out in batches of 200.
  - `src/lib/sources/sync.ts` and `run.ts`: `runPull`, `runPush`, `runActivity`, field maps, run log.
  - Migrations 036 and 040: `source_load`, `push_candidates`, `activity_out`, `sources_due` (called by the cron).
- Why it is off: migration 116 (and 140) lists `source_pull`, `crm_push` and `crm_activity` as removed job kinds. The cron
  still queues them, and the queue throws them away. No worker step calls `runPull` either.

## What the sync does

| Direction | What moves | When |
|---|---|---|
| Salesforce → Claritia | Open Leads and Contacts: name, email, title, phone, company, country, owner, lead status, opt-out, bounce | Every 5 minutes |
| Salesforce → Claritia | Accounts as companies | Every 5 minutes |
| Claritia → Salesforce | New people from forms, meetings and imports, as Leads (a Contact is updated instead when the email is already there) | Every 5 minutes |
| Claritia → Salesforce | Field changes made in Claritia, only for mapped fields | Every 5 minutes |
| Claritia → Salesforce | Meetings booked, moved, canceled and no-shows as Events | Within 5 minutes |
| Claritia → Salesforce | Form fills, email sends, opens, clicks and unsubscribes as completed Tasks | Within 5 minutes |

## Rules

- **Match** by clean email. The Salesforce Id is saved on the contact so later runs match by Id.
- **Conflicts**: the newest change wins, field by field (Salesforce `SystemModstamp` against Claritia's `updated_at`).
- **Owner and lead status** always come from Salesforce. Claritia never overwrites them.
- **Deleted in Salesforce**: the link is removed and the contact stays in Claritia.
- **Converted lead**: the contact links to the new Salesforce Contact (`ConvertedContactId`).
- **Opt-out** (`HasOptedOutOfEmail`) adds the email to suppressions. A bounce reason adds it as bounced.
- **No loops**: a change Claritia just wrote is skipped when it comes back on the next read.
- **API limits**: each run reads the org's daily API use from `/limits` and stops at 80 percent. A 429 or
  `REQUEST_LIMIT_EXCEEDED` waits and tries again on the next run.

## Build steps

### S1. Migration 220 and pg tests
- New job kinds `crm_sync_in`, `crm_sync_out`, `crm_sync_activity`. The old names stay removed, so old queued rows never run.
- `sources_due` queues the new kinds for active Salesforce sources on a Business plan, every 5 minutes.
- `activity_kinds` adds `meeting.booked`, `meeting.moved`, `meeting.canceled`, `meeting.no_show`, `email.opened`.
- Columns on `sources.settings`: `direction` (`both`, `in`, `out`), `objects`, `paused`.
- pg tests: queueing, plan lock, Free and Starter workspaces get nothing, paused source gets nothing.

### S2. Worker
- The job runner sends the three kinds to `runPull`, `runPush`, `runActivity`, with a 4 minute budget per run.
- Token refresh on 401, wait on 429, run log after each object with counts and errors.

### S3. Read and write rules
- Add the rules above to `sync.ts`: field-by-field newest wins, owner and status locked, delete unlinks, converted
  lead links, opt-out and bounce to suppressions, loop skip.
- Meetings become Salesforce Events with start, end, subject and the meeting link. Other activity becomes completed Tasks.

### S4. Screens
- Apps › Salesforce page: on/off switch, direction (Both ways, Into Claritia, Into Salesforce), what to sync, field
  map, "Sync now", and the last runs with counts and errors in plain words.
- Audiences: a Salesforce mark on synced people that opens the record.
- Business plan lock stays as it is.

### S5. Checks
- Unit tests with a fake Salesforce: paging, overlap repeats, deletes, converted leads, a batch where some rows fail,
  expired token, 429, two contacts with one email.
- pg tests from S1. Browser check of the Apps page and the Audiences mark.
- One live test against a free Salesforce Developer Edition org (needs your sign-in).

### S6. Ship
- Docs and CLAUDE.md, commit on `claude/redesign`, then ask before pushing to main and before running migration 220.

## Before it goes live

- In the Salesforce Connected App, the callback URL must be `https://app.tryclaritia.com/api/sources/callback`, with
  scopes `api` and `refresh_token`. This has not been checked yet.
- Customers on Salesforce Professional Edition may not have API access without an add-on (check).

## What was built

- Migration 220: job kinds `crm_sync_in`, `crm_sync_out`, `crm_sync_activity`; `crm_syncs` (Salesforce, active,
  `settings.sync` on, Business plan); `sources_due` queues only those; `source_sync_now` refuses until Sync is on;
  `activity_kinds` adds email opens and meetings; `activity_candidates` carries each meeting (type name, start, end,
  link, status, the Event made before); `source_sync_state` for the sheet; `contact_crm_links` for the person panel.
- `worker-intel/jobs/crmSync.ts`: the three handlers, skipped without an error when Sync is off or the plan dropped.
- `src/lib/sources/run.ts` and `sync.ts`: the API-limit check before every round (`room`, stops under 20 percent
  left), `SYNC_OPTIONS` (owner and lead status kept on records Salesforce has, new people as Leads), Into Claritia
  never writes out.
- `src/lib/sources/salesforce.ts`: a booked meeting is an Event; a move changes that Event's time; a cancel or a
  no-show marks its subject. Other activity stays a completed Task.
- Apps › Salesforce sheet: `src/components/app/views/SalesforceSync.tsx`. Audiences person panel: the Salesforce mark.
- Checks: `tests/pg/salesforceSync.pg.ts` (8 tests on a real database with a fake Salesforce),
  `scripts/salesforce-sync-check.ts` (browser, light and dark, 1440px and 1024px).
- Sync starts off for every workspace, including ones already connected for form delivery.

## Later

- Live changes through Change Data Capture (Pub/Sub API) in place of the 5 minute read.
- Opportunities and Campaign Members.

## Running cost per month

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Salesforce API calls | $0. Calls count against each customer's own daily API limit (check) | $0 (check) |
| Worker time on the current server | $0 extra | $0 to $20 extra CPU (check) |
| Database rows (links, run log, activity) | $0 extra | $0 to $10 extra storage (check) |
| Developer Edition test org | $0 | $0 |
| **Total extra** | **about $0** | **about $0 to $30 (check)** |

Totals for the whole app stay at about $100 (Beta) and $1,000 to $1,040 (Growth).
