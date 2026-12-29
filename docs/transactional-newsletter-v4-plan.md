# Transactional v2 and Newsletters v4: Audienceful's send API and Kit's newsletter tools

This plan matches two products feature by feature.
- **Part T:** Email › Transactional against Audienceful's transactional email.
- **Part K:** Email › Newsletters against Kit (formerly ConvertKit).

Each part starts with a table: what they have, what Claritia has today, and what this plan builds. Then each feature
is written out with its screens, addresses, data, API shape and tests. Data starts at migration 199.

What Claritia has today comes from the code: `src/lib/emails/transactional.ts`, `src/app/api/v1/emails/*`,
`src/components/app/emails/Transactional.tsx`, migration 187, and `docs/newsletter-v3-plan.md` (191 to 195).

Sources (read 15 December 2026):
- Audienceful: https://www.audienceful.com/help (Help, written `H/` below) and https://www.audienceful.com/help/api
  (API, written `API/`). `docs.audienceful.com` did not answer.
- Kit: Kit's help center articles, read through Kit's own Intercom mirror at
  `https://intercom.help/convertkit/en/articles/<id>` (the same ids as `help.kit.com`, which refused automated reads),
  written `KH/<id>` below. Kit's product pages at https://kit.com/features/*, https://kit.com/pricing and
  https://kit.com/pro.

A fact marked **(check)** was not confirmed on the vendor's own page or the vendor's pages disagree.

---

# Part T. Transactional v2 (Audienceful)

## T0. Side by side

| Area | Audienceful | Claritia today | This plan |
|---|---|---|---|
| What gets sent | An existing draft, by id or slug (`API/send-transactional-email`) | A transactional email, by ID (slug) or id | Keep |
| Endpoint | `POST /v2/transactional` | `POST /api/v1/emails/send` | Keep, add the missing fields (T1) |
| Subject and preview text per send | `subject` (255), `preheader` (255) | Not possible | T1 |
| Values for one send | `event_properties` | `data` (50 keys, 2,000 characters each) | Keep `data`, also take `event_properties` (T1) |
| Save values onto the person | `fields` by each field's `data_name` | No | T1 |
| Add the person to the audience | `add_contact`, on by default | Never adds them | T1, off by default |
| Idempotency | `Idempotency-Key` on any POST, 24 hours, `Idempotent-Replay: true`, 409 `idempotency_in_progress` | Same key within 24 hours answers the first send | Add the replay header and the 409 (T1) |
| Statuses | `pending`, `processing`, `succeeded`/`failed`; outcome `sent`, `suppressed`, `failed` | queued, sent, delivered, opened, clicked, bounced, skipped | Keep ours, name them as in T3 |
| Poll a send | `GET /v2/operations/{id}` | `GET /api/v1/emails/<id>` | Keep, add a list endpoint (T3) |
| API keys | Name, expiry, 15 scopes (`emails:send` and more), shown once | One key type, full access | T2 |
| Rate limits | Free 60/min, Essentials 120/min, Growth 10/s, Enterprise 30/s; about 3/s burst per key; `X-RateLimit-*` headers | 10/s per workspace, counted in one process | Per plan, counted in the database, with headers (T1) |
| Monthly limit | Free 100 a month; paid plans unlimited; skipped and failed sends don't count; 403 `transactional_quota_exceeded` | None | T9 |
| Errors | `{ error: { type, code, message, errors: [{ field, message }] }, request_id }` | `{ error }` | T1 |
| Request ids | Optional `X-Request-Id`, always answered | None | T1 |
| Merge values in the editor | `{` for contact fields, `%` for event values, `{{event.cart_url}}` | `{{field}}` typed by hand, Insert data in workflows | T5 |
| Preview with a sample event | Yes | No | T5 |
| Test sends | Up to 5 addresses, not counted | Not on Transactional | T6 |
| Test keys | None | None | T6, beyond Audienceful |
| Where sends show | Transactional page and the person's activity; not in Send Reports | Logs tab | T7 |
| API request log | `GET /v2/request-logs` (route, status, duration, key prefix) | None | T7 |
| Unsubscribed people | Still get transactional email | Same | Keep |
| Bounced and cleaned people | Skipped as `suppressed` | Skipped, 422 | Keep, answer 202 with `suppressed` (T3) |
| Webhooks for sends | None (only people, bulk sends, audiences, automations) | None for emails | T4, beyond Audienceful |
| Event API for workflows | `POST /v2/automations/event` with `email`, `event`, `event_properties`, `add_person`, `fields` | None | T10 |
| OpenAPI | `https://api.audienceful.com/v2/openapi.json` | None | T11 |
| MCP | `https://api.audienceful.com/v2/mcp`, OAuth, preview and approval before sends (approval lasts 15 minutes) | `send_email` tool, Confirm card in Ask Tia | T12 |
| Sending domain | Mailgun records (SPF, two DKIM CNAMEs, tracking CNAME) | Resend, domain setup in Settings | Keep |
| Attachments, cc, bcc, reply-to per send | Not found | None | T13, beyond Audienceful |
| More than one recipient per call | Not found | None | T13 |

## T1. The send call, finished

`POST /api/v1/emails/send` keeps working as it does today. New body fields:

```json
{
  "email": "order-receipt",
  "to": "ana@example.com",
  "subject": "Your receipt for order {{order}}",
  "preheader": "Thanks for your order",
  "data": { "order": "1042", "total": "$18" },
  "fields": { "plan": "pro", "company": "Acme" },
  "add_contact": false,
  "idempotency_key": "order-1042"
}
```

- `draft` is also accepted as another name for `email`, and `event_properties` for `data`, so code written for
  Audienceful works after changing the host and the key.
- `subject` and `preheader`: up to 255 characters each. Both take `{{fields}}`. Left out, the email's own are used.
- `fields`: saved onto the person, creating them when `add_contact` is true. Keys are the workspace's field names
  (K9). An unknown key answers 400 with the key named in `errors`.
- `add_contact` (default **false**, Audienceful defaults to true): when true, a person who isn't in Audiences is added
  with source `api` and **no marketing consent**. Adding them never starts a "joined a list" workflow. This keeps
  receipts from signing people up for marketing.
- The `Idempotency-Key` header and the body field both work, as today. New:
  - A repeat answers the first send with the header `Idempotent-Replay: true`.
  - A repeat that arrives while the first is still being made answers **409** with code `idempotency_in_progress`.
    Today two calls at once wait on the database's unique key; the 409 makes the second one fail fast.
  - The key is kept 24 hours per workspace and per endpoint. A 5xx answer is not kept, so a retry can send.
- Rate limits by plan:

  | Plan | Sends a second | Burst for one key |
  |---|---|---|
  | Free | 1 (60 a minute) | 3 |
  | Starter | 2 (120 a minute) | 3 |
  | Pro | 10 | 5 |
  | Business | 30 | 10 |

  The count moves from one process's memory (`underRate` in `transactional.ts`) into Postgres
  (`api_rate_take(ws, key, plan)` on an unlogged table, one row per workspace and second). Several web servers then
  share one count. Every answer carries `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset`. A 429
  also carries `Retry-After`.
- Request ids: the caller may send `X-Request-Id`, up to 100 characters. Otherwise one is made. It is in every answer
  header and every error body, and it is kept in the request log (T7).
- One error shape for every `/api/v1` route:

  ```json
  { "error": { "type": "validation_error", "code": "missing_data", "message": "Missing data: order.", "errors": [{ "field": "data.order", "message": "Required by the email." }] }, "request_id": "req_…" }
  ```

  Types: `validation_error` 400, `invalid_request_error` 400, `authentication_error` 401, `permission_error` 403,
  `not_found_error` 404, `conflict_error` 409, `rate_limit_error` 429, `api_error` 500. `publicMessage` stays the only
  path from an error to its text, so raw database errors never leak (`tests/noRawErrors.test.ts`).

**Answer.** `202` with `{ id, status: "queued", email, to, repeat: false, request_id }`. A suppressed address now
answers `202` with `status: "suppressed"` (today it is `422`). Audienceful does the same, and a caller that retries on
4xx then stops retrying. The old `422` stays for keys made before this ships (checked by `api_keys.created_at`), so no
working integration breaks.

## T2. API keys with names, expiry and scopes

Settings › API (today keys live in Settings › Developers; the address `settings/api` opens the same place).

- **Generate key** opens a dialog with:
  - Name (required).
  - Expires: Never, 30 days, 90 days, 1 year, or a date.
  - Access: Full access, or Choose. Choose shows the scopes as `Checkbox`es in groups.
- The key shows once, with Copy. After that only its first 8 characters (`clr_ab12…`) show.
- The list shows name, start of the key, scopes, created by, last used (from the request log), expires, and Revoke.
  Revoke works at once.
- An expired key answers 401 with code `key_expired`. The daily job deletes keys 30 days after they expire.

Scopes (Audienceful's list, with Claritia's names):

| Scope | Lets the key |
|---|---|
| `emails:send` | Send transactional email (T1), send test emails (T6) |
| `emails:read` | Read sends (T3) |
| `people:read`, `people:write` | Read, add and change people in Audiences |
| `lists:read`, `lists:write` | Read lists, add and remove members |
| `fields:read`, `fields:write` | Read and make custom fields (K9) |
| `events:write` | Send events that start workflows (T10) |
| `newsletters:read`, `newsletters:write` | Read posts and subscribers, add subscribers |
| `reports:read` | Read the request log and send reports |
| `webhooks:read`, `webhooks:write` | Manage webhook endpoints (T4) |

A key with no scopes has full access, so today's keys keep working. `write` does not include `read`, as on
Audienceful. A missing scope answers 403 with code `permission_denied` and the scope it needed.

What no scope covers (forms and their answers, workflows, campaigns, tests, and the MCP tools for them) needs a key
with full access, and a test key only reads there (`keyRefusal`, `src/lib/apiAuth.ts`).

**Data (199).** `api_keys` gains `name text`, `scopes text[]` (null = full access), `expires_at`, `last_used_at`
and `prefix`. `api_key_check(hash)` returns the workspace, scopes and plan in one read.

## T3. Sends: statuses, polling and a list

Today's statuses stay in `email_messages`. The API names them in one list, in order:

`queued` → `sending` → `sent` (the provider took it, with `provider_message_id`) → `delivered` → `opened` → `clicked`.
Other endings: `suppressed` (bounced, complained or blocked before, so nothing was sent), `bounced`, `complained`,
`failed` (the provider refused it after every retry, with `error`).

- `GET /api/v1/emails/sends/<id>` is the new home of today's `GET /api/v1/emails/<id>`. The old address stays. The
  answer gains `subject` (as sent), `provider_message_id`, `bounced_at`, `complained_at`, `events` (every change with
  its time) and `data` (the values sent, with values over 100 characters shortened).
- `GET /api/v1/emails/sends?email=<slug>&to=<address>&status=<status>&since=<time>&limit=100&cursor=<cursor>`:
  newest first, at most 100 at a time, with `next_cursor`. Needs `emails:read`.
- Sends are kept 90 days, then their `data` is cleared and the row stays as a count.

## T4. Webhooks for every send (beyond Audienceful)

Audienceful has no webhook for transactional deliveries, bounces, opens or clicks (`API/webhooks-overview`). Claritia
already gets each of these from Resend's webhook, so it can pass them on.

Settings › Webhooks today sends meetings to the team's own address. It becomes a list of endpoints. Each endpoint
has a URL, a description, the events it gets and On/Off.

- Events:
  - `email.sent`, `email.delivered`, `email.opened`, `email.clicked`, `email.bounced`, `email.complained`,
    `email.suppressed`, `email.failed`. Each has a Transactional only switch, on by default.
  - `person.created`, `person.updated`, `person.unsubscribed`.
  - `newsletter.subscribed`, `newsletter.unsubscribed`, `newsletter.paid`.
  - `meeting.booked`, `meeting.canceled`, `meeting.rescheduled` (today's meeting webhooks, moved here).
- Body: `{ id, type, created_at, data: { … } }`. `data` matches the send's answer in T3.
- Headers: `Claritia-Signature: t=<unix time>,v1=<HMAC-SHA256 hex of "<t>.<body>">`, plus `Claritia-Event` and
  `Claritia-Delivery-Id`. The endpoint's secret shows once at creation, with Roll secret. The answer gives an
  8-line example of checking the signature in Node and in Python.
- Delivery goes through the jobs queue (`webhook_deliver`, bulk lane), 10 a second for each endpoint at most.
  - Retries: 8 times over about 2 hours (30 s, 1 m, 2 m, 4 m, 8 m, 16 m, 32 m, 64 m, each ±15%).
  - A `410 Gone` answer turns the endpoint off. So do 20 failures in a row, and the team gets an email saying so.
  - Each delivery is kept 30 days, with its status, time and the first 2 KB of the answer. A Resend button sends it
    again.
- The API: `GET/POST /api/v1/webhooks`, `PATCH/DELETE /api/v1/webhooks/<id>`, `GET /api/v1/webhook-events`.

**Data (199).** `webhook_endpoints (id, workspace_id, url, description, events text[], tx_only bool, secret, active,
failures_in_row)`, `webhook_deliveries (id, endpoint_id, event_id, status, attempts, next_at, answer_code,
answer_head, created_at)`. The meeting webhook settings move into one endpoint row each, so nothing changes for teams
using them.

## T5. Data in the editor, and a sample event

- In the transactional email's canvas, typing `{` opens a menu of person fields (first name, last name, email and
  custom fields from K9). Typing `%` opens a menu of event values (`{{event.order}}`). The menus are the app's own
  menu, never the browser's.
- Selecting text and clicking Data does the same, as Insert data does in workflows.
- `{{event.x}}` and `{{x}}` both read the call's `data`, so today's emails keep working.
- A fallback after a bar: `{{first_name | "there"}}`. With a fallback, a missing value no longer refuses the send.
  Without one it still answers `400 missing_data`.
- **Sample event**: a JSON box on the email's API panel (`{"order": "1042", "total": "$18"}`), saved on the email.
  The canvas preview, the test send (T6) and the code example (T11) all use it. Each `{{value}}` the email uses and
  the sample doesn't have shows as a warning chip on the panel.
- Links that hold a value (`https://shop.com/cart/{{event.cart}}`) count as dynamic: the link check skips them, and
  click tracking keeps the filled-in address.

## T6. Test sends and test keys

- **Send test** on every transactional email: up to 5 addresses (the team's own email filled in), filled with the
  sample event. A test is marked `test`. It doesn't count against limits (T9) or in Logs totals, and it can be sent
  again and again.
- **Test keys** (beyond Audienceful), made in Settings › API with a Test switch and starting `clr_test_`.
  - Every call checks and answers the same as a live key, with `"test": true`, and is logged.
  - Nothing goes to the provider, unless the `to` address is a team member's.
  - Status moves to `delivered` after 2 seconds, so a caller's code can be tested end to end.

## T7. Logs and the request log

Email › Transactional › Logs grows from a list into a working page:
- **Filters:** email, status (`Select`), date range and a search by address.
- **Row:** to, email, subject as sent, status with a `Badge`, sent time, opened and clicked marks.
- **A row opens the send:**
  - the email as it was sent (from the stored HTML, in a sandboxed frame), its subject and preview text;
  - the data it was sent with;
  - every status change with its time, the provider's message id, and the error;
  - Resend (with a new idempotency key) and Copy as curl.
- **A new tab, API requests,** shows every `/api/v1` call of the last 30 days: time, method, route, status code,
  duration, the key's name and prefix, and the request id.
  - Filters: status (2xx, 4xx, 5xx) and key.
  - Bodies are never kept. A 4xx shows its error code and message.
  - `GET /api/v1/request-logs?cursor=&limit=100` needs `reports:read`.
- A person's page in Audiences lists their transactional sends with the rest of their email, marked Transactional.

**Data (199).** `api_requests (id, workspace_id, key_id, method, route, status, ms, request_id, error_code,
created_at)`, kept 30 days by the daily job, with a monthly partition so cleaning up is a drop. It's written after the
answer is sent, so logging never slows a call.

## T8. Who gets transactional email

- Unsubscribed people still get transactional email (Audienceful does the same). The footer has no unsubscribe link.
  `List-Unsubscribe` is left off.
- **Skipped:**
  - Addresses that hard-bounced, complained or are on the workspace's block list are skipped as `suppressed`, and
    nothing is sent.
  - A soft bounce is sent again by Resend. Three soft bounces in a row within 7 days count as a hard bounce.
- **A Marketing switch on each transactional email,** off by default. When on, the email follows marketing rules:
  unsubscribed people are skipped, the footer and `List-Unsubscribe` are added, and consent is checked. This is for a
  team that sends a "welcome to the product" email that holds offers. Audienceful has no such switch, and its docs say
  transactional email must stay transactional.
- **Block list:** Audiences › Blocked lists every blocked address, with Add (one or a pasted list) and Remove.
  `POST/DELETE /api/v1/suppressions` needs `people:write`.

## T9. Limits by plan

Audienceful: 100 a month on Free and no limit on paid plans. Sends that end `suppressed` or `failed` don't count. Past
the limit it answers 403 `transactional_quota_exceeded`.

Claritia today counts transactional sends inside each plan's monthly `sends` (`plan_sends`, 144), where sends past
the limit wait. A receipt that waits a day is worse than one that fails, so transactional sends get their own count:

| Plan | Transactional sends a month | Past the limit |
|---|---|---|
| Free | 100 | 403 `transactional_quota_exceeded` |
| Starter | 10,000 | Sent, and the owner is emailed at 80% and 100%. Billed past 100% at the overage price in `docs/pricing.md` (check) |
| Pro | 50,000 | Same |
| Business | 250,000 | Same |

Tests (T6), skipped and failed sends don't count. Settings › Billing shows the count beside the other limits.
`transactional_sends_left(ws)` is read on each send from a counter row (one row per workspace and month, updated in
the same statement as the queueing), so the check costs no extra read.

## T10. Events that start workflows

`POST /api/v1/events` with `events:write` (Audienceful's `POST /v2/automations/event`):

```json
{ "event": "trial_ending", "email": "ana@example.com", "properties": { "days_left": 3 }, "add_contact": true, "fields": { "plan": "trial" } }
```

- **A new workflow trigger, Event:** pick an event name or type a new one. Events the API has seen in the last 30
  days fill the list. The trigger's filter can test a property (`days_left` is 3).
- The workflow's emails can use `{{event.days_left}}`. Insert data lists the event's properties from the last call
  with that name.
- An event no live workflow waits for is still kept (30 days, on the person's activity) and answers `202` with
  `"workflows": 0`. Audienceful answers 404 for an unknown event, but keeping it lets a team send events before
  building the workflow.
- Idempotency, rate limits and errors are the same as T1.

**Data (199).** `TriggerKind` gains `event` (`{ kind: "event"; name: string; where?: Cond[] }`). `app_events`
(already used by the sign-in tools, G4) takes `source = 'api'`. The workflow engine's trigger match reads it the same
way it reads product events.

## T11. Docs in the app and an OpenAPI file

- `GET /api/v1/openapi.json` holds every `/api/v1` route, made from one TypeScript description
  (`src/lib/api/spec.ts`). The same file builds the API panel and a test that fails when a route has no entry.
- **The email's API panel shows the call in curl, Node (`fetch`), Python (`requests`) and PHP,** filled with the
  email's ID and its sample event. Copy on each. Audienceful shows curl, Python and JS `fetch`.
- **A short guide page at `/docs/api`:** keys, sending, statuses, webhooks with signature checks, errors, limits and
  events. It's made from the same spec.

## T12. Claude and MCP

- `send_email` stays. MCP gains:
  - `preview_email`: the built email for an ID and data, as text and a link;
  - `list_sends` and `get_send`;
  - `send_test_email`.
- **Sending from Claude needs approval.** The MCP answer holds a preview and a Confirm link that lasts 15 minutes, as
  Audienceful does. In Ask Tia it's the Confirm card that exists today.
- Keys made by the MCP sign-in get only the scopes the person picked on the approve page (`OAuthApprove.tsx`).

## T13. Beyond Audienceful (Resend supports each one)

- `reply_to` (one address), `cc` and `bcc` (up to 5 each). Every address is checked the same way as `to`.
- `attachments`:
  - up to 5 files, 10 MB in total;
  - each is `{ filename, content (base64) }` or `{ filename, url }`;
  - a URL must be https and is fetched once with a 10 s limit;
  - files are not kept after sending, only their names and sizes.
- `headers`: up to 10 custom `X-` headers.
- `tags`: up to 5 `{ name, value }` pairs, kept with the send and usable as a Logs filter.
- `POST /api/v1/emails/send-batch`:
  - up to 100 sends in one call, each with its own `to`, `data` and `idempotency_key`;
  - the answer lists each result in order;
  - each send counts against the rate limit, and the whole call is refused when it doesn't fit.
- `scheduled_at` (up to 7 days ahead). `DELETE /api/v1/emails/sends/<id>` cancels a send that hasn't gone yet.

## T. Tests (the send pipeline is on the reliability list)

- **pg** (`tests/pg/transactionalV2.pg.ts`):
  - two calls with the same key at once: one email, one 409 or one replay;
  - a 5xx answer is not kept, so the retry sends;
  - `fields` with `add_contact: false` changes nobody;
  - the monthly count skips tests, suppressed and failed sends;
  - an expired key and a missing scope are refused;
  - the rate count holds across two connections;
  - a Marketing transactional email skips an unsubscribed person.
- **Webhooks:**
  - a delivery that fails three times then succeeds is delivered once, with attempts 4;
  - 20 failures turn the endpoint off;
  - a 410 turns it off at once;
  - the signature checks with the shown Node code.
- **Unit:**
  - the error shape for each type;
  - the fallback parser (`{{x | "y"}}`, quotes inside, a missing closing bar);
  - the OpenAPI spec covers every route under `src/app/api/v1`.
- **Flaky cases:** Resend times out after taking the message (the send is `sent` once, never twice, found by the
  idempotency key sent to Resend). A webhook endpoint answers slowly (the 10 s limit, then a retry).

---

# Part K. Newsletters v4 (Kit)

## K0. Side by side

| Area | Kit | Claritia today (v3) | This plan |
|---|---|---|---|
| Writer | Blocks from `+` or `/`; text, heading, columns, image, button, caption, quote, HTML, polls, countdown, video, products, social posts; Focus Mode; word count (KH/2943289, kit.com/features/email-designer) | Toolbar: bold, italic, link, heading, quote, list, picture, divider, button, subscribe box; Tia rewrite | K1 |
| Snippets | Block and inline snippets, with conditions (KH/3812712) | None | K2 |
| Templates | 40+ templates and a marketplace; save any post as a template | Canvas styles, no post templates | K3 |
| Subject A/B test | 2 variants (Creator), up to 5 (Pro); 15% each, winner by opens after 30 to 240 minutes (KH/2502634) | A/B up to 4 versions on campaigns | K4 |
| Content A/B test | A and B, winner by clicks (Pro, KH/11563912) | Campaign A/B covers content | K4 |
| Resend to people who didn't open | Once per post, "Resending:" subject, can be scheduled (KH/2502652) | Yes (v2) | K5, small additions |
| Send in each reader's time zone | Paid plans; scheduled 30 hours ahead; not with A/B (KH/4375330) | No | K6 |
| Statuses | Confirmed, Unconfirmed, Unsubscribed, Complained, Bounced, Blocked, Cold (KH/2502651) | Subscribed, pending, unsubscribed; bounces and complaints on the person | K7 |
| Cold subscribers | No opens or clicks in 60 days (new) or 180 days; cleaning template (KH/2502651) | "Not opening" filter | K7 |
| Engagement stars | 1 to 5 stars (Pro, KH/4368143) | Engagement from the last 5 posts | K8 |
| Tags and segments | Tags; segments with groups and exclusions | Lists; tags in `contacts.fields`; filters in Audiences | K9 |
| Custom fields | Up to 140 per account (KH/2502504) | `contacts.fields` jsonb, no defined fields | K9 |
| Import and export | CSV with tags on import; export link emailed, lasts 5 days (KH/2502555, KH/2502489) | Import, export, moves from Mailchimp, Kit, beehiiv | K10 |
| Signup forms | Inline, modal, slide-in, sticky bar; returning subscribers; incentive download (KH/2502640, KH/2502655) | Forms with popup, slider, popover, side tab; newsletter signup embed | K11 |
| Landing pages | 20+ templates | Landing pages (197) | K11, link only |
| Newsletter website | 5 themes, colors, fonts, CSS, 5 menu links, 3 custom pages, categories, featured post, SEO per post (KH/6412804) | Archive, post pages, about, RSS, joined page | K12 |
| Recommendations | Up to 20 active, 5 shown; Smart, Pinned and Paid slots; Discover; block; recommend back (KH/7240475, kit.com/features/recommendations) | Recommend others, see who recommends you | K13 |
| Paid recommendations | $1 to $4+ a subscriber through SparkLoop; 23.5% fee (KH/7973490) | None | Later (K20) |
| Referrals | SparkLoop on Pro, link, count and referred-by fields (KH/4436020) | Links, three reward steps | K14 |
| Paid newsletter | Monthly, yearly, custom tiers, founding, free trials, teaser posts; 0.6% fee (kit.com/features/commerce/paid-newsletter) | Monthly, yearly, founding on the team's own Stripe | K15 |
| Tip jar, digital products | Yes (kit.com/features/commerce) | None | K15 |
| Sponsorships | Kit matches brands, pay per click (kit.com/features/newsletter-sponsorships) | None | K16, a sponsor block only |
| Welcome emails | Sequences with send days and times (help.kit.com 2502629) | One Welcome workflow | K17 |
| RSS to email | Single and digest modes, post tags, category match (KH/2502636) | RSS feed out only | K18 |
| Reports | Opens, clicks per link, click-to-open, who clicked with tag or export, edit links after sending (Pro) (KH/2502503) | Issue report, link clicks, resend | K19 |
| Subscriber analytics | Net change, lifetime; Pro: newly engaged, recurring, resurrected, dormant, cohort retention, UTM attribution (KH/14085468) | Stats: new, views, open rate, paid, sources | K19 |
| Deliverability | Verified domain, custom tracking domain (Pro), inbox placement report (Pro) | Verified domain | K20 |
| Team | Version history, live editing on Pro, Admin and Editor roles (KH/2502649) | Versions, live editing, roles | Have |
| Price | Free up to 10,000 subscribers; Creator $33/mo yearly, Pro $66/mo yearly at 1,000 (kit.com/pricing) | Plans in `src/lib/plans.ts` | K21 |

## K1. The writer, made for long posts

Address and screen stay as v3 (`/emails/newsletters/<topic>/write/<email>`).

- **`/` and `+`:** typing `/` at the start of an empty line, or clicking the `+` at the left of it, opens a block menu
  in the app's own menu, with search. It lists every block below with its icon. Arrow keys move, and Enter adds.
- **New blocks** (each maps to one email block, so sending, the canvas and the web page keep working):

  | Block | In the email | On the web page |
  |---|---|---|
  | Columns (2 or 3) | Table columns that stack on phones | Grid that stacks under 600px |
  | Caption | Small gray text under a picture | Same |
  | HTML | The code as typed, checked by `sanitizeEmailHtml` | Same, with scripts removed |
  | Poll | 2 to 5 answers as buttons; a click records the answer, tags the reader `poll:<post>:<answer>` and opens a thank-you page with the results | The same buttons; a signed-in reader votes in place |
  | Countdown | A picture made by `/api/countdown/<id>.gif` (white on the brand color, 60 frames, minutes left) | A live countdown in plain HTML (refreshed on load) |
  | Video | A picture of the video with a play mark, linked to the video | The video player (YouTube, Vimeo, Loom by address) |
  | Social post | A card made from the post's address (X, LinkedIn, Threads, Instagram) with its text and picture | Same |
  | Product | Picture, name, price and Buy button linked to a K15 product or any address | Same |
  | Sponsor | K16 | K16 |
  | Show to | A wrapper: what's inside goes only to readers with a tag, field value or plan (paid / free) | Shown by the same rule for a signed-in reader, else the free version |

- **Focus mode** (⌘⇧F): hides the menu and the side panel and centers the text at 680px.
- **Word count and reading time** sit at the bottom right. Clicking them shows characters, words and paragraphs.
- **Paste from Google Docs, Notion and Word:** headings, lists, links, bold and pictures stay. Pictures are uploaded
  to Claritia's storage, so nothing loads from Google.
- Tia stays as v3 on a selected paragraph, plus **Subject ideas**:
  - a sparkle beside the title gives 5 titles made from the post;
  - picking one fills the title;
  - Make A/B test puts 2 to 5 of them into K4.

## K2. Snippets

Email › Brand › Snippets (one list for the workspace), and `/snippet` in the writer and the canvas.

- **Block snippet:** any blocks (a sign-off, a sponsor note, a social links row). Added as a linked block with a dashed
  outline. An edit to the snippet changes every post that hasn't been sent yet. A sent post keeps the snippet as it
  was, because the send stores the built HTML.
- **Inline snippet:** a short text, with values and conditions, put into a sentence:

  ```
  {% if subscriber.plan == "paid" %}Thanks for supporting us.{% else %}Upgrade for the full archive.{% endif %}
  ```

  Allowed: `{{first_name | "there"}}`, `{{email}}`, any custom field (K9), `{% if %}` / `{% else %}` /
  `{% endif %}`, `{% unless %}`, `== != contains` on fields, tags (`subscriber.tags contains "vip"`) and plan. Nothing
  else (no loops, no filters past the fallback), so a snippet can't break a send. The parser is
  `src/lib/emails/snippets.ts`, with a unit test for each form and for every error message.
- **List:** name, kind, used in (count of unsent posts), last changed, with Duplicate, Archive and Restore.
- Snippets can't go in the confirm email, as on Kit, because it's sent before the person has fields.

**Data (200).** `snippets (id, workspace_id, name, kind block/inline, doc jsonb, text, archived_at, updated_by)`.
The email doc gains a `snippet` block `{ type: "snippet", id }`, filled in by `buildForSend`.

## K3. Post templates

- **Save as template** on any post (draft or sent), in its ⋯ menu: name, and whether to keep the text or only the
  layout.
- **New post** opens a picker:
  - Blank;
  - the team's templates;
  - 12 starter templates made with the brand system: Essay, Roundup with 5 links, Weekly digest, Interview Q&A,
    Product update, Announcement, Event invite, Curated reading list, Personal letter, Tutorial with steps,
    Case study, Podcast episode;
  - each card is a picture of the template made from its first screen, and the Preview button opens it full size.
- The newsletter's colors and fonts (Settings) apply to every template.

**Data (200).** `emails.kind` gains `template` with `topic_id` null (whole workspace) or set (one newsletter).

## K4. A/B tests on posts

The Publish step (v3) gains a **Test** row, closed by default:
- **Subject:** 2 to 5 titles. Kit allows 5 only on Pro; Claritia allows up to 4 on Starter and 5 on Pro and up.
- **Content:** version A and version B. B starts as a copy of A and opens in the writer.
- **One test at a time,** subject or content, as on Kit.
- **Each version** goes to a share of readers: 15% each with 2 versions, 10% each with 3 to 5. The rest wait for the
  winner.
- **Test time:** 30 minutes to 4 hours in 30-minute steps (`Select`), 4 hours by default.
- **Winner:** by opens for subject tests and by clicks for content tests. Unsubscribe clicks don't count.
- **Below the suggested audience,** a warning shows with the number, and the test still runs: 500 readers for 2
  versions, 750 for 3, 1,000 for 4, 1,250 for 5 (Kit's numbers).
- The post's report shows each version's numbers with the winner marked, and **Stop test** sends the leading version
  to the rest now.
- **Not with K6** (each reader's time zone), as on Kit. The switch says why in one line.

This uses the campaign A/B machinery (`docs/optimize-plan.md`, 174) for posts. Opens from Apple Mail privacy
protection are marked by Resend's machine-open flag and left out of the winner count (check that the flag is in
Resend's open event).

## K5. Resend to people who didn't open (small additions to v2)

- The subject starts as "Resending: <title>" and can be changed. Today it uses the same title.
- **When:** now, or a time up to 14 days ahead. The list of people who didn't open is counted again at send time.
- **Once per post.** After it's sent, the button shows the resend's numbers instead.
- Not offered for a web-only post.
- The report shows both sends added up, with each one's numbers under it.

## K6. Send in each reader's time zone

- **Publish › When gains "At this time in each reader's time zone"** (Starter and up).
  - It must be at least 30 hours ahead, as on Kit, so every zone from UTC+14 to UTC−12 is still ahead.
  - Readers with no known zone get the newsletter's own zone.
- **Where a reader's zone comes from:**
  - their booking (meetings know it);
  - their form fill (the browser's zone, already sent by the form);
  - their country, when it has only one zone;
  - else unknown.
- **Sending:** the send is split into one job per UTC offset, each queued at its time. A reader's zone is read once,
  when the send is made, so a later change can't make them get it twice.
- **Locked once scheduled:** the list of readers can't change. Unschedule, then schedule again, to change it.

**Data (201).** `contacts.time_zone text` (IANA name), filled by the sources above with the newest kept.
`email_sends.local_time` (the wall time) and one `email_send_slots (send_id, utc_offset_min, at, status)` row per zone.

## K7. Statuses and cold readers

Each subscriber of a newsletter has one status, shown as a `Badge` in Subscribers and in their panel:

| Status | Gets posts | Counts toward the plan's subscribers | How |
|---|---|---|---|
| Subscribed | Yes | Yes | Confirmed, or joined without double opt-in |
| Waiting to confirm | No | No | Double opt-in sent; Resend confirm email in the panel and as a bulk action |
| Cold | Yes | Yes | Subscribed, and no open or click in 90 days (joined 90+ days ago) |
| Unsubscribed | No | No | They left; history kept |
| Bounced | No | No | Hard bounce, or 3 soft bounces in 7 days |
| Complained | No | No | Marked as spam |
| Blocked | No | No | The team blocked them, or they're on the block list (T8) |

- Kit's cold window is 60 days for new and 180 days for older subscribers, and its own pages disagree (check).
  Claritia uses one window, 90 days by default. It's set in Settings (30 to 365 days).
- Opens marked as machine opens (K4) don't count as engagement.
- **Cold readers card on Subscribers:** "N readers haven't opened in 90 days", with three actions:
  - **Win them back:** starts a ready-made workflow. It sends 2 emails, 7 days apart, written by Tia from the
    newsletter's voice. A click marks the reader Subscribed again, and readers who still don't open are unsubscribed
    after 14 days.
  - **Unsubscribe them now**, with a confirm that shows the count.
  - **Leave them.**
- **Settings › Sending: Skip cold readers on every send,** off by default.

**Data (201).** `subscriptions.status` gains `cold`, `bounced`, `complained`, `blocked`. `subscriptions.last_engaged_at`
is set by the open and click handlers. `newsletter_cold_mark()` runs daily in the jobs queue as one `update … where
last_engaged_at < now() - window` per newsletter, with the index `(topic_id, status, last_engaged_at)`.

## K8. Engagement stars

Each reader of a newsletter gets 1 to 5 stars (Kit's rules, KH/4368143), worked out from the last time they opened or
clicked (machine opens left out) and when they joined:

| Stars | Rule |
|---|---|
| 5 | Opened or clicked in the last 30 days, or paid |
| 4 | In the last 90 days |
| 3 | In the last 6 months |
| 2 | In the last 9 months |
| 1 | Nothing in 9 months, or nothing since joining 60+ days ago |

- Shown in Subscribers (a column, sortable) and in the reader's panel.
- Stats gets a bar of how many readers have each star count and how it moved in 30 days.
- Segments (K9) and Publish recipients can filter by stars (at least / at most).
- They replace v3's "engagement from the last 5 posts".
- Worked out from `last_engaged_at` (K7) in a view, so there's nothing extra to keep up to date.

## K9. Fields, tags and segments

**Custom fields.** Audiences › Fields lists every field:
- name, key (`company`, made from the name), type (text, number, date, yes/no, one of a list), and used by (count);
- up to 150 fields per workspace (Kit: 140);
- forms, imports, the API (`fields`, T1) and workflow Set field steps write them;
- dates are kept as `yyyy-mm-dd` or `yyyy-mm-dd HH:MM`, as on Kit;
- a field that holds data can be deleted only after a confirm that shows how many people have it.

**Tags.** Tags exist in `contacts.fields.tags` (moves, 188). They become their own table, so they can be counted and
renamed:
- Audiences › Tags lists each tag with its count, with Rename, Merge into and Delete;
- tags are added by hand, bulk actions, imports, forms (a hidden tag per form), poll clicks (K1), link clicks (a
  link can carry "Tag who clicks" in the writer's link box) and workflows.

**Segments.** Audiences › Segments: a saved filter that updates by itself, made with the FilterBar that Audiences
already has.
- Groups of conditions: All of / Any of inside a group, and groups joined by Any of. Each group can be marked
  **Leave out** to exclude it.
- Conditions:
  - tag is / isn't;
  - field is / contains / is empty / before / after;
  - newsletter status (K7);
  - stars (K8);
  - joined before / after;
  - came from (source, referral, recommendation, form, import);
  - opened / clicked a post;
  - opened / clicked any post in N days;
  - paid plan;
  - country;
  - list.
- The count shows as you build.
- Publish recipients can be a newsletter's subscribers narrowed by tags and segments (Kit's "filters such as Tag or
  Segment"). The count is checked again at send time.

**Data (202).** `fields (id, workspace_id, key, name, type, options jsonb)`, `tags (id, workspace_id, name)`,
`contact_tags (contact_id, tag_id, added_at, source)` with the tags in `contacts.fields.tags` copied over,
`segments (id, workspace_id, name, rule jsonb)`. `segment_members(ws, segment)` returns contact ids from one SQL
query built by `src/lib/emails/segmentSql.ts`. Rules are checked against a whitelist of columns and operators, and
values are passed as parameters, never pasted into the query.

## K10. Import and export (additions)

- **Import:** a Tags step (default "Imported <date>", plus any of the workspace's tags) and an "Add to newsletter"
  step. Both run inside the big-file import job (`contacts_import`, 196), so million-row files work. A blank cell
  leaves the field as it was by default. Kit's import clears it, so a switch, Blank cells clear fields, is there too.
- **Export:**
  - Subscribers › Export and the bulk action on a segment make a CSV with email, name, status, stars, joined, source,
    tags and every field;
  - big exports run as a job;
  - the link is emailed to the person who asked and lasts 5 days, as on Kit;
  - small exports (under 5,000 rows) download at once.

## K11. Signup forms for a newsletter

Grow › Signup forms gets a gallery with four shapes. Each is made with the form builder that Forms already has, kept
to the newsletter's fields:

| Shape | What it is |
|---|---|
| Inline | The form where the code is put |
| Modal | Over the page, after N seconds, on scroll past N%, or when leaving the page |
| Slide-in | From the bottom corner, same rules |
| Sticky bar | A thin bar at the top or bottom of the page, with a close mark |

The embed modes exist already in `src/lib/share/embed.ts` (`popup`, `slider`, `popover`, `sidetab`). This adds the
sticky bar and the settings below:

- **Returning subscribers** (known by a cookie set when they joined, or by a `?ck_subscriber` style link parameter,
  here `?cl=<code>`): Show the form, Hide it, or Show a message ("You're already in").
- **After joining:**
  - a message;
  - go to a page, with an option to pass the reader's email and name to the page's address;
  - or start a download.
- **Download after confirming:** upload a file (PDF, Word, pictures, up to 25 MB). The confirm email's button and the
  joined page link to it through a signed address that lasts 7 days. This is Kit's "incentive email".
- **Fields:** email (always), first name, any custom field (K9) and a consent checkbox with the newsletter's words. A
  hidden tag is added for every reader who joins through this form.
- **Spam:** a hidden field and a time check (filled in under 2 seconds is refused) on every form. Turnstile can be
  switched on (check that Cloudflare Turnstile stays free).
- **Report:** visitors, joins and join rate for 90 days, from the form's own counts.
- Landing pages (197) get a "Newsletter signup" block that uses one of these forms.

## K12. The newsletter's website

Grow's Website tab (v3) becomes Website › Design, Pages, Posts, SEO, Domain.

- **Design:**
  - 5 themes:
    - Letter (one column, serif titles);
    - Magazine (featured post on top, grid below);
    - Minimal (text list);
    - Studio (big pictures);
    - Notebook (dated list).
  - Colors (background, text, links, buttons) through the app's color picker.
  - Fonts: 12 pairs, all served from Claritia's own address.
  - Logo, cover picture, and a Custom CSS box (Pro, kept to 20 KB, `script` and `@import` removed).
  - The preview updates as you change it, in light and dark.
  - Pages stay server-made HTML with `script-src 'none'`.
- **Menu:** up to 5 links (outside addresses or the newsletter's own pages).
- **Pages:**
  - up to 3 custom pages (About, Sponsor us, Start here), written in the same writer;
  - each page has its own address (`/n/<slug>/p/<page>`), title, meta description and share picture.
- **Posts:**
  - categories (name and address), up to 20;
  - each post picks up to 3 in Publish;
  - `/n/<slug>/c/<category>` lists them;
  - one featured post pinned to the top of the home page;
  - a post can be Anyone, Subscribers only (the first part, then the subscribe box) or Paid only (v3).
- **SEO per post:** title, address (slug), description and share picture (1200 × 675).
  - Filled from the title, subtitle and first picture, and changeable in Publish.
  - The address can change before publishing. After that, a change keeps a redirect from the old one.
- **Domain:**
  - a custom domain (`news.acme.com`) by a CNAME to `newsletters.tryclaritia.com`;
  - the certificate comes from Caddy's on-demand TLS on the OVH server, checked against the `publications.domain`
    list;
  - verified by a DNS check every 10 minutes for 48 hours.
- **Report:** visits, joins, join rate and where visitors came from (referrer and UTM), 90 days, with CSV export.

**Data (203).** `publications` gains `theme`, `colors jsonb`, `fonts`, `css`, `menu jsonb`, `domain`,
`domain_status`, `featured_email_id`. New tables: `publication_pages (id, topic_id, slug, title, doc, seo jsonb)`,
`post_categories (id, topic_id, slug, name)` and `post_category_links (email_id, category_id)`. `posts` gains
`seo jsonb` and `slug_history text[]`.

## K13. Recommendations (additions)

- **Up to 20 active** recommendations (Kit's help center says 20; its feature page says 100 (check)), with up to 5
  shown on the joined page and in a signup form.
- **Slots:** Pinned (always shown) and Smart. Smart fills empty places with Claritia newsletters that are on and
  recommendable, in the same language, ranked by how many readers each recommendation sent the other way. It can be
  turned off. Paid slots are left for later (K20).
- **Discover:** Grow › Recommendations › Discover lists recommendable Claritia newsletters.
  - Filters: topic, language, country, size band (under 1,000, 1,000 to 10,000, over 10,000).
  - A Recommend button on each.
- **Recommend back:** a "<Name> recommends you" row has one Recommend back button.
- **Block:** a newsletter can block another, which hides each from the other everywhere.
- **In emails:** a Recommendations block in the writer shows the pinned recommendations as cards with a one-click
  join link, which signs the reader up when they click.
- **Report per recommendation:** joins sent each way, and how many of those readers are still subscribed after 30
  days.

## K14. Referrals (additions)

- **Referral hub:** `/n/<slug>/refer` (signed-in reader) shows their link, their count, the reward steps with what's
  left to reach each, and share buttons (email, X, LinkedIn, WhatsApp, copy).
- **Values in emails:** `{{referral_link}}`, `{{referral_count}}` and `{{referred_by}}` work in posts and workflows.
  A Referral block in the writer shows the link and the next reward.
- **Rewards:**
  - each step can be:
    - a download (K11's file kind);
    - a Stripe coupon for the paid plan (K15);
    - free paid months (the reader's paid plan is extended through Stripe);
    - something sent by hand (the team gets an email with the address to send it to);
  - a step can be given once per reader, and earning it sends the reader an email with the reward.
- **Fraud checks:**
  - a referred join counts only after they confirm (double opt-in) and stay 7 days;
  - joins from throwaway addresses (the existing `disposable.txt` list) don't count;
  - a referrer with more than 50 joins in a day is held for review.

## K15. Paid newsletter (additions)

All on the team's own Stripe account (Connect), as v3. Claritia takes no fee on top of Stripe's (Kit takes 0.6%).

- **Plans:**
  - monthly, yearly and founding as v3, plus up to 3 more tiers with their own names, prices and perks (Basic,
    Supporter, Patron);
  - a post can be for "Paid (any tier)" or for a tier and up.
- **Free trial:** 7, 14 or 30 days on any plan (Stripe's `trial_period_days`). The reader gets an email 3 days before
  it ends (a Stripe event starts the email).
- **Teaser posts:** a Paywall line block in the writer. What's above it is free, and the rest needs a plan. v3 shows
  the first part; this lets the writer choose where.
- **Discounts:**
  - a percent or amount off, for 1 to 12 months or forever, with an end date and a use limit;
  - made as Stripe coupons and promotion codes;
  - a link (`/n/<slug>/upgrade?code=SPRING`) fills it in.
- **Gift a plan:** a buyer pays for 1, 3, 6 or 12 months for someone else's email. That person gets an email to
  claim it.
- **Tip jar:**
  - `/n/<slug>/tip` and a Tip block in the writer;
  - $5, $10 and $25 or any amount (one-time Stripe Checkout payments);
  - tips show in Stats beside paid revenue.
- **Digital products:**
  - Grow › Products: a name, price, a file (up to 500 MB, in the `products` bucket) or a link, and a short page
    (`/n/<slug>/shop/<product>`);
  - pay what you want, with a lowest price;
  - after paying, the buyer gets an email with a download link that lasts 7 days and works 5 times;
  - buyers are tagged `bought:<product>` (K9), which can start workflows;
  - a Product block in the writer links to it.
- **Failed payments:** Stripe's own retries and emails (Smart Retries), switched on at Connect. A reader whose last
  payment failed shows "Payment failed" in Subscribers and keeps access until Stripe cancels the plan.
- **Revenue in Stats:**
  - monthly recurring revenue;
  - new paid, upgrades and cancels by month;
  - tips and product sales;
  - free-to-paid rate.

**Data (204).** `publication_plans` gains `tier`, `perks`, `trial_days`. New tables: `publication_coupons`, `gifts`,
`tips`, `products (id, workspace_id, topic_id, name, price, pwyw_min, file_path, url, page doc)`, `product_sales` and
`download_links (token, sale_id, uses_left, expires_at)`.

## K16. Sponsor block

Kit runs a marketplace that finds brands for a newsletter. A marketplace needs advertisers, so this part is the block
a team uses with sponsors it finds itself:

- The **Sponsor** block holds the sponsor's logo, a line, a button and a "Sponsored" label.
- Clicks on it are counted on their own and shown in the report as "Sponsor clicks".
- A **Sponsor report** link makes a read-only page for the sponsor, with no reader data. It shows sends, opens and
  clicks on their block.
- Grow › Sponsors lists past sponsors with their posts and clicks.

## K17. Welcome emails, several in a row

v3 has one welcome email. Settings › Welcome becomes a list of emails, each with:
- a delay after joining (0 days for the first) or after the one before;
- send days (Mon to Sun, any) and a send time;
- Skip if: has tag, is paid, joined from a form or recommendation.

It's still one workflow under Workflows, made and published from this list, so all of today's workflow tools work on
it. Each email shows its opens, clicks and unsubscribes beside it.

## K18. RSS to email

Grow › RSS to email: add a feed address (an outside blog, or any feed). Starter and up.

- **Modes:**
  - **Each post:** a draft post is made for every new item.
  - **Digest:** on chosen days and a time, a draft post holds every item since the last digest. It's skipped when
    there are none.
- **Template:** a post written in the writer with an RSS block. The block repeats for each item and shows any of
  `{{item.title}}`, `{{item.author}}`, `{{item.date}}`, `{{item.categories}}`, `{{item.url}}`, `{{item.summary}}`
  and `{{item.content}}`. Rules on the block: only items in categories, and at most N items.
- **Category match** (Kit's `{% categorymatch %}`): an item goes only to readers whose tags match its categories.
- **Send:** Leave as draft (default), or Send automatically 30 minutes after it's made. The 30 minutes give time to
  stop it.
- **Checking the feed:**
  - a job checks each feed every 15 minutes with `If-None-Match` and `If-Modified-Since`;
  - a feed that fails 10 times in a row is paused, and the team gets an email;
  - an item is never used twice (kept by its guid, or by its link when it has none).

**Data (205).** `rss_feeds (id, workspace_id, topic_id, url, mode, days int[], at time, template_email_id, auto_send,
etag, modified, failures, paused)`, `rss_items (feed_id, guid, url, title, published_at, used_in_email_id)` unique on
`(feed_id, guid)`.

## K19. Reports and stats (additions)

**A post's report:**
- **Clicks:** each link with clicks, unique clicks, click-to-delivered and click-to-open. A link opens who clicked,
  with Tag them, Add to list and Export.
- **Opens:** who opened, who didn't, with the same actions.
- **Bounces and complaints** with who they were.
- **Edit a link after sending** (Pro): changes where a tracked link goes. Readers who click later go to the new
  address. The change is logged in the report.
- **Web:** views, signed-in readers, likes, comments and new subscribers from the post page.

**Stats (newsletter):**
- New and lost readers by day (net change), average time readers stay, and the stars bar (K8).
- **Readers by how they engaged in the range** (Kit Pro's breakdown, by clicks and opens):
  - **New:** first open or click.
  - **Regular:** engaged in the range and the range before.
  - **Back:** engaged now after 90 days without.
  - **Gone quiet:** engaged before, not in the range.
- **Cohorts:** readers who joined each month, and the share still subscribed and opening each month after (a table,
  12 months).
- **Where readers came from:** source, referrer site and UTM (source, medium, campaign, term, content) from the
  signup form's page address.
- Every chart can be clicked through to the readers behind it, with Tag them and Export.
- **Export of every post's numbers as CSV,** on every plan (Kit keeps the full export to Pro).

## K20. Deliverability and later items

- **Custom tracking domain** (Pro): links and the open pixel use `t.acme.com` (CNAME to Resend's tracking host), set
  in Settings › Sending (check that Resend supports a custom tracking domain on the current plan).
- **Inbox health** (Pro):
  - bounce and complaint rates over 30 days, split by Gmail, Outlook, Yahoo, Apple and others (from Resend's events
    by recipient domain);
  - Google's spam rate limit (0.3%) shown as a line;
  - a warning when any provider is over 0.1%.
- **Later, not in this plan:**
  - paid recommendations (needs money moving between teams);
  - a sponsor marketplace;
  - SMS for newsletters;
  - Facebook Custom Audiences (Ads already sends lists to Meta, 198).

## K21. What's in which plan

| Feature | Free | Starter | Pro | Business |
|---|---|---|---|---|
| Writer, snippets, templates, website, recommendations, referrals, paid, tips, products | Yes | Yes | Yes | Yes |
| Subject A/B | 2 | 4 | 5 | 5 |
| Content A/B | No | No | Yes | Yes |
| Each reader's time zone | No | Yes | Yes | Yes |
| RSS to email | No | Yes | Yes | Yes |
| Welcome emails | 1 | 5 | No limit | No limit |
| Stars, segments | Yes | Yes | Yes | Yes |
| Stats: engagement groups and cohorts | No | No | Yes | Yes |
| Custom CSS, custom domain | No | Domain | Both | Both |
| Edit links after sending, tracking domain, inbox health | No | No | Yes | Yes |

The `FEATURE_PLAN` list in `src/lib/plans.ts` and `plan_caps` (120) gain these rows.

## K. Tests (the send pipeline, jobs and routing rules apply)

- **pg** (`tests/pg/newslettersV4.pg.ts`):
  - **Time zones:**
    - a send split by zone reaches each reader once, even when a reader's zone changes after scheduling;
    - a zone slot that fails is retried and never doubles.
  - **A/B:**
    - the winner goes only to readers who got no test version;
    - machine opens don't pick the winner;
    - Stop test sends to the rest once.
  - **Statuses:**
    - cold marking skips readers who joined under 90 days ago;
    - Win them back stops on a click;
    - bounced, complained and blocked readers never get a post.
  - **Segments:**
    - a rule with Leave out matches the SQL count and the preview count;
    - a field value with quotes can't change the query.
  - **RSS:** the same item seen twice (by guid, then by link) makes one post; a digest with no new items makes none.
  - **Paid:**
    - a trial event moves a reader to paid;
    - a gift claims once;
    - a download link stops after 5 uses and after 7 days.
  - **Referrals:**
    - a referral counts only after confirm and 7 days;
    - throwaway addresses don't count;
    - each reward step is given once.
  - **Snippets:** a sent post keeps the snippet as it was.
- **Unit:**
  - the snippet language (each form, each error);
  - the `/` menu's search;
  - each new block both ways through the writer doc and the email doc;
  - the website escapes every field and the custom CSS;
  - the segment rule whitelist.
- **Browser** (`scripts/newsletters-v4-check.ts`):
  - every new screen at 375, 768 and 1440 px in light and dark, with nothing spilling;
  - the writer's `/` menu adds each block;
  - a test with 3 subjects saves;
  - the website themes load from a custom-domain host header;
  - a signup sticky bar closes and stays closed.

---

# Order of work

1. **T-A:** T1, T2, T3 (send call, keys, statuses). Migration 199.
2. **T-B:** T4, T7 (webhooks, logs, request log). Also 199.
3. **T-C:** T5, T6, T8, T9, T10, T11, T12, T13.
4. **K-A:** K7, K8, K9, K10 (statuses, stars, fields, tags, segments). Migrations 201, 202.
5. **K-B:** K1, K2, K3 (writer, snippets, templates). Migration 200.
6. **K-C:** K4, K5, K6 (A/B on posts, resend, time zones). Migration 201.
7. **K-D:** K11, K12 (forms, website, domain). Migration 203.
8. **K-E:** K13, K14, K15, K16, K17 (recommendations, referrals, paid, sponsor, welcome). Migration 204.
9. **K-F:** K18, K19, K20, K21 (RSS, reports, deliverability, plans). Migration 205.
10. Checks (unit, pg, tsc, build, browser), docs, CLAUDE.md, migrate the server, ship.

# Running cost

| Item | How it was worked out | Beta (50 teams) | Growth (500 teams) |
|---|---|---|---|
| Servers | Same OVH server. RSS checks (one small request per feed every 15 minutes), webhook deliveries, countdown pictures (cached 1 minute) and the request log (about 30 MB a month at Growth) fit in today's machine | $0 | $0 (check disk at Growth) |
| Postgres storage | Request log 30 days, webhook deliveries 30 days, sends 90 days | under 1 GB | about 5 GB, on the existing disk |
| Email (Resend) | More mail from: resends to people who didn't open, win-back emails, welcome series, export and download emails. Guess 3,000 extra emails a team a month | 150,000 a month: inside the current Resend plan, or about $0 to $40 more (check) | 1,500,000 a month: about $400 to $650 a month more at Resend's volume prices (check) |
| Transactional sends | Paid by each team's plan limits (T9); the cost per email is the same Resend price as above | Counted above | Counted above |
| Custom domains (Caddy on-demand TLS, Let's Encrypt) | Free certificates | $0 | $0 |
| File storage | Products (up to 500 MB each), downloads, form incentive files. Guess 1 GB a team at Growth | about 10 GB | about 500 GB: about $5 to $15 a month on the server's object storage (check) |
| Claude tokens | Subject ideas (Haiku, about 4 a post), Win them back emails (Sonnet, once per newsletter), Stats notes (as v3). About $0.30 a busy team a month (check) | about $15 (check) | about $150 (check) |
| Stripe | On each team's own account; fees come out of their payments | $0 | $0 |
| Cloudflare Turnstile | Free plan (check) | $0 | $0 |
| **Total added** | | **about $15 to $55 (check)** | **about $555 to $815 (check)** |
