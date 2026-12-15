# Transactional v2, stage T-A

Stage T-A of `docs/transactional-newsletter-v4-plan.md`: sections T1, T2, T3, T6, T8, T9 and T13. Migration
`supabase/migrations/199_transactional_v2.sql`. T-B builds T4, T5, T7, T10, T11 and T12 beside it.

## What was built

### T1. The send call

- `POST /api/v1/emails/send` takes the new fields: `subject`, `preheader`, `fields`, `add_contact` (off by
  default), and the T13 fields below. `draft` and `event_properties` are read as `email` and `data`.
- A repeat of an idempotency key answers the first send with `Idempotent-Replay: true`. A repeat that arrives while
  the first is still being made answers **409** `idempotency_in_progress` (a try-lock in `transactional_send_v2`).
- A call that fails keeps nothing: the send, the count and the files are one transaction, so a retry sends.
- The rate count is in Postgres: `api_rate_take(ws, key, n)` on the unlogged `api_rate` table. A workspace bucket
  holds a minute of the plan's sends a second (Free 1, Starter 2, Pro 10, Business 30), and each key has a burst
  bucket (3, 3, 5, 10). Every answer carries `X-RateLimit-Limit`, `-Remaining` and `-Reset`; a 429 adds `Retry-After`.
- Request ids: the caller's `X-Request-Id` (up to 100 plain characters) or a new `req_…`, in every answer's header
  and every error body.
- The error shape: `src/lib/api/errors.ts` exports `apiError(type, code, message, { errors, requestId, status,
  headers })`, `apiFail`, `apiJson`, `requestId` and `rateHeaders`. Types map to 400, 400, 401, 403, 404, 409, 429
  and 500. Caught errors still reach people only through `publicMessage`.
- A blocked address answers **202** with `status: "suppressed"`. Keys made before 199 keep the old **422**
  (`api_keys.legacy_422`, set on every existing key by the migration).

### T2. API keys

- `api_keys` gains `scopes` (null is full access, checked against `api_scopes()`), `expires_at`, `test` and
  `legacy_422`. `name`, `prefix` and `last_used_at` were already there.
- `create_api_key_v2` makes a key with all of them. `api_key_check(hash)` returns the key, its scopes, expiry, test
  flag, legacy flag and the workspace's plan in one read, and notes when it was last used (at most once a minute).
  `api_key_auth` (older routes) now refuses an expired key too.
- `requireKey(request, { shape: "v2", requestId })` answers 401 `key_expired` for an expired key, and caches the
  scopes, test flag, plan and legacy flag for a minute. `requireScope(caller, scope)` answers 403
  `permission_denied` with the scope it needed. Keys with no scopes, and Ask Tia, have full access.
- Settings › API keys: New key opens a side sheet with Name, Expires (`Select`: Never, 30 days, 90 days, 1 year),
  Access (Full access or Choose, with the scopes as `Checkbox`es in groups) and a Test key switch. The list shows the
  start of the key, Test, scopes, expiry and last used. `settings/api` and `settings/developers` open this tab.
- The daily job deletes keys 30 days after they expire.

### T3. Statuses and the list

- `GET /api/v1/emails/sends` (`emails:read`): filters `email`, `to`, `status`, `since`, `limit` (up to 100) and
  `cursor`, newest first, with `next_cursor`.
- `GET /api/v1/emails/sends/<id>` and the old `GET /api/v1/emails/<id>` answer the same: status by the API's names,
  subject as sent, provider id, bounce and complaint, tags, attachments' names and sizes, data (values over 100
  characters shortened) and events.
- Status names: `queued`, `sending`, `sent`, `delivered`, `opened`, `clicked`, `suppressed`, `canceled`, `bounced`,
  `complained`, `failed`. A send the worker lost track of stays `unknown` (never called failed, so it is never sent
  twice by a caller who retries).
- The daily job clears the data of sends older than 90 days.

### T6. Test sends and test keys

- Send test on each transactional email (Email › Transactional, the Test button): up to 5 addresses (yours first) and
  the data as JSON, through `POST /api/emails/transactional/test`. Tests are marked `test`, never counted, left out
  of the 7-day numbers, and can be sent again.
- Test keys start `clr_test_`. Calls check and answer like a live key, with `"test": true`, and are never counted
  and never change a person. To someone outside the team nothing goes to the provider: the send is stored as
  `delivered` 2 seconds ahead, and the API shows `sent` until then. A teammate's address is sent for real.

### T8. Who gets transactional email

- Marketing switch on each transactional email (the email's More menu): on, the send follows marketing rules. An
  unsubscribe blocks it at the call and at send time, the footer and `List-Unsubscribe` are added, and consent is
  checked (`email_guard`). The row shows a Marketing tag.
- Three soft bounces in a row to one address within 7 days add a `bounced` suppression (trigger on
  `email_messages.bounced`).
- Block list: Audiences › Blocked (in the Show menu beside Everyone and the lists), with Block addresses (one or a
  pasted list) and Unblock. `GET/POST/DELETE /api/v1/suppressions` (`people:read`, `people:write`). An unsubscribe
  shows there and can't be removed: it's the person's own choice.

### T9. Limits by plan

- `tx_month` counts transactional sends per workspace and month, in the same statement that queues the send.
  `tx_month_cap(plan)`: Free 100, Starter 10,000, Pro 50,000, Business 250,000.
- Free past 100 answers **403** `transactional_quota_exceeded` and nothing is queued. Paid plans send on; at 80% and
  at 100% a `tx_limit_note` job emails the owners once a month (`worker-intel/jobs/txLimit.ts`).
- Tests, test keys, blocked, failed, refused and canceled sends don't count (a failed or canceled send gives its
  place back).
- Transactional sends no longer use the plan's monthly marketing sends: `send_claim` takes them first and past that
  room, and `email_message_counted` skips them.
- `transactional_usage(ws)`: the count shows on Email › Transactional (a tag beside the tabs) and in Settings ›
  Billing.

### T13. Beyond Audienceful

- `reply_to`, `cc` and `bcc` (up to 5 each, checked), `headers` (up to 10 `X-` headers, one line each), `tags` (up
  to 5 `{ name, value }`), `attachments` (up to 5, 10 MB in all, base64 or an https address fetched once with a
  10-second limit, public hosts only, no redirects) and `scheduled_at` (up to 7 days ahead).
- Files wait in `tx_attachments` and are deleted once the send has an answer; only their names and sizes stay.
  Resend gets them on a single send (its batch call takes none); SES gets them as Simple content attachments (check).
- `POST /api/v1/emails/send-batch`: up to 100 sends, each checked first; the rate is taken for all at once and the
  whole call is refused when it doesn't fit. The answer lists each result in order.
- `DELETE /api/v1/emails/sends/<id>` cancels a send that hasn't gone yet; one that went answers 409.

## Files

- Migration: `supabase/migrations/199_transactional_v2.sql`.
- API: `src/lib/api/errors.ts`, `src/lib/apiAuth.ts`, `src/lib/apiKeys.ts`, `src/lib/apiScopes.ts`,
  `src/lib/emails/transactional.ts`, `src/lib/emails/txInput.ts`, `src/lib/emails/txApi.ts`,
  `src/lib/emails/txLimitEmail.ts`.
- Routes: `src/app/api/v1/emails/send`, `send-batch`, `sends`, `sends/[id]`, `[id]`; `src/app/api/v1/suppressions`;
  `src/app/api/keys`; `src/app/api/emails/transactional/test`.
- Sending: `src/lib/email/provider.ts`, `render.ts`, `resend.ts`, `ses.ts`, `senders.ts`.
- Worker: `worker-intel/jobs/txLimit.ts`, one line in `worker-intel/index.ts`.
- Screens: `src/components/app/views/ApiKeys.tsx` (moved out of `SettingsView.tsx`), `src/components/app/emails/
  Transactional.tsx`, `src/components/app/emails/Blocked.tsx`, a few lines in `EmailsView.tsx` and
  `BillingSettings.tsx`, `src/lib/settingsTabs.ts`.
- CLI: `cli/lib.mjs` reads both error shapes.
- Tests: `tests/pg/transactionalV2.pg.ts`, `tests/apiErrors.test.ts`, `tests/txInput.test.ts`,
  `tests/apiKeysV2.test.ts`, `tests/transactional.test.ts` (updated for the database rate count).

## Left out or changed, and why

- **The new error shape covers the email and suppression routes only.** The other `/api/v1` routes (projects, runs,
  tests, forms, hooks, workflows, events) keep `{ error }`, so older CLIs and integrations keep working. The CLI now
  reads both. Moving the rest over is one call each to `apiError`.
- **Idempotency keys are kept for good**, as 187 did, not 24 hours. A key reused after a day answers the first send.
  Stricter than Audienceful; no receipt can go twice.
- **"Old keys keep 422"** uses a flag set on every key that exists when 199 runs, rather than comparing
  `created_at` with a ship date.
- **`fields`** take `first_name`, `last_name` and the workspace's own contact fields (`fields` table). K9 (K-A) may
  add more; any other key answers 400 `unknown_field`.
- **Send test** takes the data as JSON. The sample event from T5 (T-B) can fill it once that lands.
- **The request log, `last_used_at` from it, Logs filters and the MCP tool** are T-B's. `send_email` (MCP) now goes
  through `transactional_send_v2` and the database rate count, with the same input as before.
- **Billing past 100%** on paid plans isn't charged yet: the owners are told, and sends go on. The overage price is
  in `docs/pricing.md` (check).
- **SES attachments** use SESv2 Simple content `Attachments` (check against AWS's SendEmail page before a customer
  on SES relies on them).

## Running cost

No new service. Postgres does a little more per send (one rate row update per workspace and key, one counter row
per month). Beta (50 teams): $0 added. Growth (500 teams): $0 added; the `api_rate` table stays a few thousand rows.
