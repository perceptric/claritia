# Transactional v2, stage T-B

Built from `docs/transactional-newsletter-v4-plan.md` sections T4, T5, T7, T10, T11 and T12. Migration:
`supabase/migrations/206_webhooks_logs_events.sql`. T-A (`docs/v4-ta.md`, 199) is merged into this branch.

## What was built

### T4. Webhooks
- `webhook_endpoints` (127) is extended, not remade: new events for emails, people and newsletters, a
  **Transactional only** switch (on by default), a count of failures in a row, and why it turned off.
- Triggers on `email_messages`, `contacts`, `suppressions`, `subscriptions` and `paid_subscriptions` call
  `webhook_emit`, which writes one delivery per endpoint (one per change, never twice) and queues `webhook_deliver`.
- Each POST carries `Claritia-Signature: t=<unix>,v1=<HMAC-SHA256 of "<t>.<body>">`, `Claritia-Event` and
  `Claritia-Delivery-Id`, plus the older `x-claritia-*` headers.
- Retries wait 30 s, doubling to about an hour, ±15%, 9 tries in all. Each endpoint gets at most 10 a second.
- An endpoint turns off after a 410 or 20 failed sends in a row, and its owners get an email (`webhook_off_email`).
  Turning it back on clears the count.
- Settings › Webhooks: events grouped (Emails, People, Newsletters, Meetings), the Transactional only switch, an off
  banner with Turn on, each send's answer and next try, and the signature check in Node and Python.
- API: `GET/POST /api/v1/webhooks`, `GET/PATCH/DELETE /api/v1/webhooks/{id}`, `GET /api/v1/webhook-events`.

### T5. Data in the editor
- In the transactional canvas, typing `{` opens person fields and `%` opens event values (`{{event.x}}`), in the
  app's own menu. The format bar's button is **Data** there, with both groups; a selection is replaced by the pick.
- Fallbacks after a bar: `{{first_name | "there"}}`, with `&quot;` from the editor read the same. `{{event.x}}` and
  `{{x}}` both read the call's data.
- **Sample event**: a JSON box on the email's API panel, saved on the email (`emails.sample_data`). It fills the
  canvas preview, the code example and Send test. Each value the email uses that the sample lacks shows as a chip.

### T7. Logs and the request log
- Logs: filters for email, status, time and address; subject as sent; opened and clicked marks. A row opens the send:
  the stored HTML filled with its data in a sandboxed frame, the data, the timeline, Resend (new key) and Copy as curl.
- **API requests** tab and `GET /api/v1/request-logs`: every `/api/v1` call for 30 days, written after the answer.
  `api_requests` is split by month and keeps 2 months. Bodies are never kept; a 4xx or 5xx keeps its code and message.
- Every `/api/v1` route is wrapped with `logged()`, which also sets `X-Request-Id`.

### T10. Events
- `POST /api/v1/events` (`events:write`): `{ event, email, properties, fields, add_contact, consent, idempotency_key }`.
  It keeps the event on the person's activity and starts each live workflow whose trigger is that event and whose
  tests pass, once per event. A repeat key answers the first call with `Idempotent-Replay: true`.
  `consent` ("opt_in" or "soft_opt_in") puts on record that the person agreed to emails. Without it, a contact outside
  the US gets no workflow emails. It never undoes an opt-out.
- Workflows: a new **API event** trigger with the event name, known names from the last 30 days, and "Only when"
  tests. Its emails can use `{{event.x}}` from Insert data.

### T11. Docs
- `src/lib/api/spec.ts` describes every `/api/v1` route; `tests/apiV4.test.ts` fails when a route has no entry.
- `GET /api/v1/openapi.json`, the API panel in curl, Node, Python and PHP, and the `/docs/api` page.

### T12. Claude and MCP
- New tools: `preview_email`, `list_sends`, `get_send`, `send_test_email`.
- A send from an agent with no person behind it (`send_email`, `send_test_email`) waits for approval: the answer holds
  a preview and a link to `/emails/transactional/approve/<token>` that works once, for 15 minutes, for an owner.
  Only the token's SHA-256 is stored. In Ask Tia, `send_test_email` joins the Confirm card list.

## Files
- SQL: `supabase/migrations/206_webhooks_logs_events.sql`
- Webhooks: `src/lib/meetings/webhookEvents.ts`, `src/lib/meetings/webhooks.ts`, `src/lib/webhooks/{api,offEmail,snippets}.ts`,
  `worker-intel/jobs/webhooks.ts`, `worker-intel/index.ts`, `src/app/api/meetings/_lib/hooks.ts`,
  `src/app/api/meetings/webhooks/route.ts`, `src/components/app/scheduling/WebhooksPage.tsx`
- API: `src/lib/api/{log,v1,spec,snippets}.ts`, `src/app/api/v1/{webhooks,webhooks/[id],webhook-events,request-logs,openapi.json,events}/route.ts`,
  and `logged()` on every other `/api/v1` route
- Transactional screens: `src/components/app/emails/{Transactional,TxLogs,TxRequests,TxApiSheet,TxApprove}.tsx`,
  `src/app/api/emails/transactional/route.ts`, `src/lib/nav.ts`
- Editor: `src/components/app/emails/canvas/{FormatBar.tsx,useTyping.ts,preview.ts,EmailCanvasPage.tsx}`, `src/lib/workflows/merge.ts`
- Events and workflows: `src/lib/workflows/{apiEvents,types,check,explain}.ts`, `src/components/app/workflows/{Inspector,Editor}.tsx`,
  `src/components/app/workflows/{model,data}.ts`, `worker-intel/jobs/workflows.ts`
- MCP: `src/lib/emails/{mcp,mcpSends}.ts`, `src/lib/agent/agent.ts`
- Docs page: `src/app/docs/api/page.tsx`, `src/proxy.ts`
- Tests: `tests/{apiV4,webhookSignature}.test.ts`, `tests/pg/webhooksV2.pg.ts`; updated `tests/meetingWebhooks.test.ts`, `tests/mcp.test.ts`

## Changed from the plan, and why
- The event trigger starts runs inside `api_event_add`, not in `workflow_scan`, so no other stage's redefinition of
  `workflow_scan` clashes with it.
- The T-B routes (webhooks, events, request logs) allow 120 calls a minute per key. Sends keep T-A's plan limits.
- Meeting webhooks now use the new retry schedule and answer headers too.
- An endpoint's failures are counted by failed deliveries (after their retries), not by single tries.
- Settings › Webhooks and the API list the same endpoints (`via = 'app'`); app hooks made by Zapier and others stay
  out, as before.
- The approve link opens in the workspace that is open in the app. A link for another workspace says it isn't valid.

## Left out
- A person's page in Audiences listing their transactional sends (T7, last line): Audiences is being rebuilt by K-A.
- Dynamic links skipping the link check (T5, last line): the link check belongs to the send pipeline in T-A.
- The webhook off email uses the meeting mailer's From address.
