# Salesforce sync v2 and clean data: build plan

This follows the two-way sync built in migration 220 (`docs/salesforce-sync-plan.md`). It brings in the best ideas from how Conversion (conversion.ai) works with Salesforce, and adds the tools that keep Claritia's people clean. Salesforce stays the main record for sales data. Claritia owns what it makes: form answers, meetings, UTM tags and email activity.

## Where it stands today

- Leads, Contacts and Accounts come in every 5 minutes. People go out as Leads. Form fills and emails go out as Tasks, meetings as Events.
- Owner and lead status always stay as Salesforce has them (`SYNC_OPTIONS` in `src/lib/sources/sync.ts`).
- A record is matched by its link in `source_links`, then by `email_clean`.
- The Salesforce opt-out checkbox and bounces unsubscribe the person (`src/lib/sources/salesforce.ts`).
- Every record is written to `sync_log` (036) with its action and changed fields, but nobody can see it in the app.
- A round waits when the org has used 80% of its daily API calls (`hasRoom`).

## What we are adding

| From Conversion | In Claritia |
|---|---|
| A mode for each field | Field rules on the Salesforce sheet, with safe defaults |
| A log for each record with plain reasons | A Sync log tab with old and new values, reasons and Retry |
| A daily cap and an API meter | A Claritia daily cap and a meter on the sheet |
| A "do not sync" checkbox in Salesforce | `Claritia_Do_Not_Sync__c`, read on both sides |
| Lead conversion follows the record | A converted Lead's link moves to its Contact and Account |
| Campaign members with statuses | Forms and meeting types linked to a Salesforce Campaign |
| Sticky unsubscribes | Only the person can sign up again |

And for clean data: one person per email, fixes at the door, a duplicate finder with Merge, stale people marked, a health score on the sheet and Tia's daily check.

## Rules

- Salesforce wins on sales fields. Claritia wins on what it made. When both sides can change a field, the newest change wins, and Salesforce wins a tie.
- Email is the key. It is always synced both ways and can't be turned off.
- Nothing is deleted in Salesforce by Claritia. A delete in Salesforce unlinks the person in Claritia and keeps them.
- An unsubscribe, bounce or complaint is sticky. A sync, import, API call or merge can never undo it. Only a new sign-up by the person on a form or the preference page can.
- A merge is never automatic. Claritia suggests; a person clicks Merge.
- Rule changes only apply to future syncs. The sheet asks the owner to check the rules before the first sync.
- Business plan only, like the sync itself.

## Build steps

### H1. Field rules, the readable log and the API meter (migration 221)

**Field rules.** `sources.settings.fields` holds one mode per Claritia field: `both`, `sf_unless_empty`, `sf`, `claritia`, `off`.

| Field | Default | Can change to |
|---|---|---|
| Email | Both ways | Locked |
| First and last name, title, phone | Salesforce unless empty | Any |
| Company, website, country, state | Salesforce unless empty | Any |
| Owner | Salesforce always | Salesforce unless empty |
| Lead status | Salesforce always | Salesforce unless empty |
| UTM source, medium, campaign, first form | Claritia always | Claritia always, Off |
| Custom fields from Settings › Fields | Off | Any |

- `src/lib/sources/fieldRules.ts`: `pick(rule, ours, theirs, ourAt, theirAt)` decides each value. It is used by `applyContacts` on the way in and by `shaped` on the way out, and replaces the fixed `keepStatus` and `owner: "keep"`.
- To compare times, links keep `values_at` (when we last saw each side change). 221 adds `source_links.seen_at jsonb`.
- `source_settings_ok` checks the modes and refuses a change to Email.

**Readable log.** 221 adds `sync_log.before jsonb`, `sync_log.after jsonb` and `sync_log.reason text`. A reason is one of a short list, written in plain words:

| Reason code | Shown as |
|---|---|
| `no_email` | Missing email |
| `converted` | Lead already converted |
| `validation` | Blocked by a Salesforce rule: (the rule's message) |
| `picklist` | Not a choice in Salesforce: (the value) |
| `required` | Salesforce needs (field) |
| `do_not_sync` | Marked Do not sync |
| `duplicate` | Salesforce found a duplicate |
| `limit` | Waiting for API calls |
| `auth` | Sign in to Salesforce again |

- `sync_log_list(p_source, p_filter, p_cursor)` pages the log for members. `sync_log_retry(p_ids)` puts failed rows back on the queue (owner only, up to 500, the same shape as `deliveries_create_anyway`).
- Rows older than 30 days are removed by the existing nightly cleanup.

**API meter.** `sources.settings.daily_cap` is a share of the org's limit from 10% to 90%, default 80% (today's fixed rule). `hasRoom` reads it. The last reading of `/limits` is saved on the source as `settings.api` (used, max, at), so the sheet can show it without calling Salesforce.

### H2. Converted leads, the do-not-sync checkbox and company matching (in 221)

- **Converted leads.** The Lead query adds `IsConverted, ConvertedContactId, ConvertedAccountId`. When a linked Lead comes in converted, its link moves to the Contact, the person's company link moves to the Account, and the Lead is skipped from then on. The log says `converted`.
- **Do not sync.** If the org has a checkbox field named `Claritia_Do_Not_Sync__c` on Lead or Contact, it is read in. A ticked record is unlinked and never pushed again. The sheet shows how to add the field (a short copy-paste list of steps) under the field rules, once.
- **Company matching.** `domainOf(url)` in `src/lib/sources/normalize.ts` takes "https://www.Acme.com/about" to "acme.com". Companies match on that domain before name.
- **Salesforce merges.** A Lead or Contact that comes in deleted with `MasterRecordId` set is a merge: the Claritia person linked to it is merged into the person linked to the master record (H4's merge, run by the sync).

### H3. Campaign members (migration 222)

- A form or meeting type picks a Salesforce Campaign in its On Submission or Workflows tab (a Select filled from `/services/data/vXX/query` on Campaign, read each time the picker opens).
- `crm_campaigns (workspace_id, source_id, thing_kind, thing_id, campaign_id, statuses jsonb)`.
- Statuses: a form uses Submitted. A meeting type uses Booked, Attended, No-show and Canceled.
- Before saving the link, Claritia reads the Campaign's `CampaignMemberStatus` rows. Missing ones are listed in a dialog with Add them (an insert of `CampaignMemberStatus` rows). The link can't be saved with missing statuses.
- The member is written after the person exists in Salesforce, so the job runs in the `crm_sync_activity` round, after people go out. A person with no Salesforce link yet waits for the next round.
- New activity kinds feed it: `form.submitted` and `meeting.*` already exist. A member is upserted by (CampaignId, LeadId or ContactId).

### H4. Clean data (migration 223)

**One person per email.**
- `email_clean` (lowercase, trimmed) is already the key. 223 adds a unique index on (workspace_id, email_clean) where it isn't null, after a one-time job lists any duplicates that exist today. If some do, the migration merges them first, keeping the oldest person and the sticky unsubscribe rule.
- Gmail dots and plus tags are kept as written. They are real, separate addresses for many people.

**Fixes at the door.** One `normalizePerson` step in `src/lib/sources/normalize.ts` runs on form fills, imports, the API and the sync:
- Trims spaces and fixes ALL CAPS or all lowercase names to Title Case. Names with mixed case are left as typed.
- Stores phone numbers in E.164 with the country code, using the form's country field or the workspace's country.
- Stores websites as a bare domain beside the full address.
- Keeps the existing address check (`email_class`) and blocks throwaway domains on forms that turn it on.

**Sticky unsubscribes.** Unsubscribes, bounces and complaints live in `suppressions` (034) and `subscriptions` (033). 223 adds triggers that refuse to delete a suppression row or turn an `unsubscribed` subscription back to `subscribed`, unless the change comes from `preferences_save` (184, the preference page) or a form's "Sign me up" box, which set a flag for that one change. A test proves an import, a sync and a merge can't undo them.

**Duplicate finder and Merge.**
- `contact_dupes` job, nightly: pairs people who share a phone number, or the same first and last name at the same company domain, or two Salesforce records with one email. Pairs go in `contact_dupes (workspace_id, a, b, why, found_at, dismissed)`.
- Audiences gets a ready-made view, Possible duplicates, with each pair side by side, why they matched, Merge and Not the same.
- `contacts_merge(p_keep, p_drop)` moves fills, bookings, list memberships, tags, activity, notes and links to the person kept. A field empty on the kept person takes the other's value. The stricter subscription state wins. The dropped person is deleted, and the merge is written to the person's activity.
- In Salesforce, a merge done there (H2) runs the same function.

**Stale people.** `contacts.stale_at` is set by the nightly job when someone hasn't opened or clicked in 12 months and hasn't filled a form or booked. Audiences gets a ready-made view, Not engaged in 12 months. A send can leave them out with one switch on the campaign's Overview. Hard bounces are already removed from sends.

**Health on the Salesforce sheet.** One row of numbers from `source_health(p_id)`:
- People missing a company
- Possible duplicates
- Sync failures this week
- Waiting for API calls

Each number opens its list (the duplicate view, the filtered log). Zero shows a check mark.

**Tia's daily check.** The daily job (`campaign_daily`) adds: sync failures over 10 in a day, a jump in duplicates, or a Salesforce sign-in that stopped. Each becomes an Action Item with its link. No model call.

### H5. Screens

The Salesforce sheet in Apps (`SalesforceSync.tsx`) gets tabs:
- **Sync:** today's switches, plus the API meter and the daily cap.
- **Fields:** the field rules as a table (Field, Mode as a Select, a lock on Email), with "Check these before your first sync" above it until the first round.
- **Log:** the readable log as a table (When, Person, What, Change, Reason), filters for Failed and Skipped, Retry on each row and on the selection.
- **Health:** the four numbers with their links.

Forms (On Submission) and Meetings (each type's Workflows tab) get Salesforce Campaign as one more row, shown only when Salesforce Sync is on.

Audiences gets the two ready-made views: Possible duplicates, and Not engaged in 12 months.

All of it follows CLAUDE.md: app Select and dialogs, icons on action buttons, light and dark, nothing spills.

### H6. Checks

- `tests/pg/salesforceHygiene.pg.ts`:
  - Every field mode against a fake org, including the tie rule.
  - A converted Lead moves to its Contact.
  - A ticked do-not-sync record is unlinked and never pushed.
  - Campaign members wait for the person and add missing statuses.
  - The daily cap stops a round.
  - Retry requeues only failed rows.
- `tests/pg/contactHygiene.pg.ts`:
  - The unique email index.
  - Merge moves everything and keeps the stricter subscription.
  - The sticky unsubscribe trigger refuses an import, a sync and a merge.
  - The duplicate finder pairs and skips as it should.
  - Stale marking.
- Unit tests for `normalizePerson` (names, phones, domains) and `pick` (every mode).
- `scripts/salesforce-sync-check.ts` grows to cover the four tabs, the Campaign picker and the two Audiences views in light and dark at 1440px and 1024px.

### H7. Ship

Commit on `claude/redesign`, ask before pushing to main, then run 221, 222 and 223 on the server through the ops script, each in one transaction. The duplicate merge inside 223 prints how many people it merged before it commits.

## Order

| Step | What | Migration |
|---|---|---|
| 1 | H1 and H2: field rules, readable log, API meter, converted leads, do not sync, domains | 221 |
| 2 | H3: Campaign members | 222 |
| 3 | H4: clean data | 223 |
| 4 | H5 to H7: screens, checks, ship | none |

Steps 1 and 3 can be built side by side. Step 2 needs step 1's log.

## Before it goes live

- The Salesforce connected app already asks for `api` and `refresh_token`. Adding Campaign statuses needs no new scope. Check that the integration user can edit Campaigns and Campaign Members ("Marketing User" is ticked on their user record).
- The do-not-sync field is optional. Without it, nothing changes.

## What was built

- **221** (`supabase/migrations/221_salesforce_rules.sql`): field rules saved per source (`settings.fields`, checked by `sync_rule_ok`), the log with before, after and a reason (`sync_log_list`, 50 rows a page, filters All, Failed, Skipped), Retry of failed rows (`sync_log_retry`, owners only, up to 500), the API meter (`source_api_save`) and the daily cap (`settings.daily_cap`, 10 to 90 percent, 80 by default), converted Leads followed to their Contact (`source_link_move`), the do-not-sync checkbox (`source_links_block`), and Salesforce merges followed (`contacts_merge_server`). The rules live in `src/lib/sources/fieldRules.ts`; `pick` and `goesOut` decide each field in `src/lib/sources/sync.ts`. There is no `seen_at` column: the sync already compares Salesforce's `SystemModstamp` with when each field last changed here.
- **222** (`supabase/migrations/222_crm_campaigns.sql`): a form or meeting type linked to a Salesforce Campaign (`crm_campaign_get`, `crm_campaign_set`), members written after each activity round (`crm_member_candidates`, `crm_members_done`, `pushMembers`). Linking asks before adding missing member statuses (`/api/sources/salesforce-campaigns`, `src/components/app/crmCampaign.ts`). It shows as Salesforce Campaign under a form's On Submission and under a meeting type's Workflows.
- **223** (`supabase/migrations/223_clean_people.sql`): unsubscribes only the person can undo (`subscriptions_sticky`, `suppressions_sticky`), the nightly duplicate finder with Merge and Not the same (`contact_dupes_find`, `contacts_merge`, `contact_dupes_dismiss`), people not engaged in 12 months (`contacts_mark_stale`), the Health numbers (`source_health`) and the nightly check that alerts owners (`contact_hygiene_daily`, pg_cron at 03:37). Names are cleaned in code by `nameCase` (imports, forms and the sync through `prepareImport`); a database trigger for names was tried and left out, since it changed names other features store as typed.
- **Screens**: Salesforce's sheet in Apps has four tabs, Sync (with the API meter and Stop for the day at), Fields, Log (with Retry) and Health (`src/components/app/views/Salesforce*.tsx`). `/apps?app=salesforce&tab=log` opens it from an alert. Audiences has two more ready-made views, Possible duplicates (pairs side by side, `DupesArea.tsx`) and Not engaged in 12 months.
- **Checks**: `tests/pg/salesforceHygiene.pg.ts`, `tests/pg/contactHygiene.pg.ts`, `tests/fieldRules.test.ts`, and `scripts/salesforce-sync-check.ts` for the screens.

## Running cost per month

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Sync rounds, log and meter (same server and database) | $0 | $0 |
| Campaign member writes (Salesforce API calls, paid by the customer's org) | $0 | $0 |
| Nightly duplicate finder and stale marking (database load) | About $0 | $0–30 (check: may need a larger database at Growth) |
| Bigger `sync_log` with before and after values, 30 days kept | About $0 | About $5 (check: about 2–5 GB more storage) |
| Tia's daily check (no model call) | $0 | $0 |
| **Added by this plan** | **About $0** | **About $5–35 (check)** |
| **App total with this plan** | **About $100** | **About $1,005–1,075 (check)** |

## Later

- An activity timeline component inside Salesforce (a Lightning web component in a managed package) as an option alongside Tasks.
- Round-robin owner pools that skip reps marked inactive in Salesforce.
- Opportunities read in, for "booked meetings that became deals" on Performance.
