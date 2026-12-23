// The /api/v1 routes in one description (docs/transactional-newsletter-v4-plan.md T11). It builds
// GET /api/v1/openapi.json and the guide at /docs/api, and tests/apiV4.test.ts fails when a route under
// src/app/api/v1 has no entry here. Runs anywhere.

export type ApiType = "string" | "integer" | "boolean" | "object" | "array";
export type ApiParam = { name: string; in: "query" | "path" | "header"; type: ApiType; required?: boolean; description: string };
export type ApiField = { name: string; type: ApiType; required?: boolean; description: string };
export type ApiGroup = "Emails" | "Events" | "Webhooks" | "Logs" | "Forms and workflows" | "Account" | "Testing";
export type ApiRoute = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  summary: string;
  group: ApiGroup;
  /** The key scope it needs (T2); null when any working key can call it. */
  scope: string | null;
  /** Calls it without a key (the spec itself). */
  open?: boolean;
  params?: ApiParam[];
  body?: ApiField[];
  example?: Record<string, unknown>;
  answer: { status: number; example: unknown };
  /** Error codes this route can answer, beyond the shared ones. */
  errors?: string[];
};

export const API_BASE = "https://app.tryclaritia.com";

/** HTTP statuses, by name. */
export const HTTP = { ok: 200, created: 201, accepted: 202, bad: 400, unauthorized: 401, forbidden: 403, notFound: 404, conflict: 409, tooMany: 429, server: 500 } as const;
const EXAMPLE_MS = 41;
const EXAMPLE_DAYS_LEFT = 3;

const SEND_ANSWER = { id: "6f1c2a4e-0b7d-4a31-9d55-1d2c7f0a9e10", status: "queued", email: "order-receipt", to: "ana@example.com", repeat: false, test: false };
const SEND_STATE = {
  id: SEND_ANSWER.id, email: "order-receipt", to: "ana@example.com", status: "delivered", test: false, subject: "Order {{order}}", reason: null, created_at: "2026-12-15T10:00:00Z",
  scheduled_at: null, sent_at: "2026-12-15T10:00:02Z", delivered_at: "2026-12-15T10:00:04Z", opened_at: null, clicked_at: null, tags: [],
};
const ENDPOINT = {
  id: "0c3a…", url: "https://example.com/hooks/claritia", description: "Our app", events: ["person.created", "person.unsubscribed"],
  active: true, off_reason: null, failures_in_row: 0, secret_hint: "whsec_…a1b2", created_at: "2026-12-15T10:00:00Z",
};
const ID = (what: string): ApiParam => ({ name: "id", in: "path", type: "string", required: true, description: `The ${what}'s id.` });
const PAGE: ApiParam[] = [
  { name: "cursor", in: "query", type: "string", description: "The next_cursor of the page before." },
  { name: "limit", in: "query", type: "integer", description: "1 to 100." },
];
const IDEMPOTENCY: ApiParam = { name: "Idempotency-Key", in: "header", type: "string", description: "The same key within 24 hours answers the first call and does nothing more." };

export const API_ROUTES: ApiRoute[] = [
  // Emails
  {
    method: "POST", path: "/api/v1/emails/send", group: "Emails", scope: "emails:send", summary: "Send a transactional email",
    params: [IDEMPOTENCY],
    body: [
      { name: "email", type: "string", required: true, description: "The email's ID, from its row in Emails › Workflows." },
      { name: "to", type: "string", required: true, description: "One address." },
      { name: "data", type: "object", description: "The values the email uses, as {{name}}. Up to 50." },
      { name: "subject", type: "string", description: "Up to 255 characters. Left out, the email's own." },
      { name: "preheader", type: "string", description: "Up to 255 characters." },
      { name: "reply_to", type: "string", description: "Where replies go, for this send." },
      { name: "cc", type: "array", description: "Up to 5 addresses." },
      { name: "bcc", type: "array", description: "Up to 5 addresses." },
      { name: "attachments", type: "array", description: "Up to 5 files and 10 MB in all: { filename, content } with base64 content, or { filename, url }." },
      { name: "tags", type: "array", description: "Up to 5 { name, value } pairs, to find sends by." },
      { name: "headers", type: "object", description: "Up to 10 headers starting with X-." },
      { name: "scheduled_at", type: "string", description: "ISO time, up to 7 days ahead." },
      { name: "fields", type: "object", description: "Saved onto the person." },
      { name: "add_contact", type: "boolean", description: "Add the person when they aren't in Audiences, with no marketing consent. Default false." },
      { name: "idempotency_key", type: "string", description: "The same as the Idempotency-Key header." },
    ],
    example: { email: "order-receipt", to: "ana@example.com", data: { order: "1042", total: "$18" }, idempotency_key: "order-1042" },
    answer: { status: HTTP.accepted, example: SEND_ANSWER },
    errors: ["missing_data", "email_not_found", "invalid_fields", "domain_not_verified", "test_domain_only", "no_sender", "transactional_paused", "transactional_plan_ended", "daily_limit_exceeded", "transactional_quota_exceeded", "idempotency_in_progress"],
  },
  {
    method: "POST", path: "/api/v1/emails/send-batch", group: "Emails", scope: "emails:send", summary: "Send up to 100 in one call",
    body: [{ name: "emails", type: "array", required: true, description: "Up to 100 sends, each shaped like POST /api/v1/emails/send. The answer lists each one's result in the same order." }],
    example: { emails: [{ email: "order-receipt", to: "ana@example.com", data: { order: "1042" }, idempotency_key: "order-1042" }] },
    answer: { status: HTTP.accepted, example: { data: [SEND_ANSWER] } },
    errors: ["invalid_fields", "batch_too_large"],
  },
  {
    method: "GET", path: "/api/v1/emails/sends", group: "Emails", scope: "emails:read", summary: "List sends, newest first",
    params: [
      { name: "email", in: "query", type: "string", description: "The email's ID." },
      { name: "to", in: "query", type: "string", description: "One address." },
      { name: "status", in: "query", type: "string", description: "queued, sending, sent, delivered, opened, clicked, suppressed, canceled, bounced, complained or failed." },
      { name: "since", in: "query", type: "string", description: "ISO time." },
      ...PAGE,
    ],
    answer: { status: HTTP.ok, example: { data: [SEND_STATE], next_cursor: null } },
  },
  { method: "GET", path: "/api/v1/emails/sends/{id}", group: "Emails", scope: "emails:read", summary: "Read one send, with its data and events", params: [ID("send")], answer: { status: HTTP.ok, example: SEND_STATE } },
  { method: "DELETE", path: "/api/v1/emails/sends/{id}", group: "Emails", scope: "emails:send", summary: "Cancel a send that hasn't gone yet", params: [ID("send")], answer: { status: HTTP.ok, example: { id: SEND_ANSWER.id, status: "canceled" } } },
  { method: "GET", path: "/api/v1/emails/{id}", group: "Emails", scope: "emails:read", summary: "Read one send (older address)", params: [ID("send")], answer: { status: HTTP.ok, example: SEND_STATE } },
  {
    method: "GET", path: "/api/v1/suppressions", group: "Emails", scope: "people:read", summary: "List blocked addresses",
    params: [
      { name: "cursor", in: "query", type: "string", description: "The next_cursor of the page before." },
      { name: "limit", in: "query", type: "integer", description: "1 to 500." },
    ],
    answer: { status: HTTP.ok, example: { data: [{ email: "ana@example.com", reason: "bounced", source: "provider", created_at: "2026-12-15T10:00:00Z" }], next_cursor: null } },
  },
  {
    method: "POST", path: "/api/v1/suppressions", group: "Emails", scope: "people:write", summary: "Block addresses",
    body: [{ name: "emails", type: "array", required: true, description: "Addresses to block." }],
    answer: { status: HTTP.ok, example: { added: 1 } },
  },
  {
    method: "DELETE", path: "/api/v1/suppressions", group: "Emails", scope: "people:write", summary: "Unblock an address",
    params: [{ name: "email", in: "query", type: "string", required: true, description: "The address to unblock. An unsubscribe stays." }],
    answer: { status: HTTP.ok, example: { removed: 1 } },
  },
  // Events
  {
    method: "POST", path: "/api/v1/events", group: "Events", scope: "events:write", summary: "Send an event that starts workflows",
    params: [IDEMPOTENCY],
    body: [
      { name: "event", type: "string", required: true, description: "Its name: letters, numbers, dots, dashes and underscores." },
      { name: "email", type: "string", required: true, description: "The person's email." },
      { name: "properties", type: "object", description: "Values workflows can test and emails can use as {{event.name}}." },
      { name: "fields", type: "object", description: "Saved onto the person." },
      { name: "add_contact", type: "boolean", description: "Add the person when they aren't in Audiences. A transactional workflow doesn't need them there. Default false." },
      { name: "reply_to", type: "string", description: "Transactional workflows: where replies to the first email go." },
      { name: "cc", type: "array", description: "Transactional workflows: up to 5 addresses." },
      { name: "bcc", type: "array", description: "Transactional workflows: up to 5 addresses." },
      { name: "attachments", type: "array", description: "Transactional workflows: up to 5 files and 10 MB in all, as in a send." },
      { name: "tags", type: "array", description: "Transactional workflows: up to 5 { name, value } pairs." },
      { name: "headers", type: "object", description: "Transactional workflows: up to 10 headers starting with X-." },
      { name: "scheduled_at", type: "string", description: "Transactional workflows: ISO time, up to 7 days ahead." },
      { name: "idempotency_key", type: "string", description: "The same as the Idempotency-Key header." },
    ],
    example: { event: "trial_ending", email: "ana@example.com", properties: { days_left: EXAMPLE_DAYS_LEFT }, add_contact: true },
    answer: { status: HTTP.accepted, example: { id: "b2f0…", event: "trial_ending", contact_id: "5d1e…", workflows: 1, emails: [{ id: "9555…", status: "queued", workflow: "3a82…" }], repeat: false } },
    errors: ["person_not_found", "invalid_event", "missing_data", "workflow_paused", "transactional_only", "no_sender", "transactional_paused", "transactional_quota_exceeded"],
  },
  {
    method: "GET", path: "/api/v1/events", group: "Forms and workflows", scope: null, summary: "Last form fills or routing results, for app triggers",
    params: [
      { name: "event", in: "query", type: "string", description: "form.submitted or lead.routed." },
      { name: "form", in: "query", type: "string", description: "One form's id." },
      { name: "email", in: "query", type: "string", description: "One person's email." },
      { name: "limit", in: "query", type: "integer", description: "1 to 100." },
      { name: "sample", in: "query", type: "boolean", description: "1: a made-up item when there are none yet." },
    ],
    answer: { status: HTTP.ok, example: { items: [] } },
  },
  // Webhooks
  { method: "GET", path: "/api/v1/webhooks", group: "Webhooks", scope: "webhooks:read", summary: "List webhook endpoints", answer: { status: HTTP.ok, example: { data: [ENDPOINT] } } },
  {
    method: "POST", path: "/api/v1/webhooks", group: "Webhooks", scope: "webhooks:write", summary: "Add a webhook endpoint",
    body: [
      { name: "url", type: "string", required: true, description: "An https address." },
      { name: "events", type: "array", required: true, description: "The events it gets." },
      { name: "description", type: "string", description: "Up to 120 characters." },
    ],
    example: { url: "https://example.com/hooks/claritia", events: ["person.created", "person.unsubscribed"] },
    answer: { status: HTTP.created, example: { ...ENDPOINT, secret: "whsec_…" } },
    errors: ["invalid_endpoint", "unknown_event", "too_many_endpoints"],
  },
  { method: "GET", path: "/api/v1/webhooks/{id}", group: "Webhooks", scope: "webhooks:read", summary: "Read a webhook endpoint", params: [ID("endpoint")], answer: { status: HTTP.ok, example: ENDPOINT } },
  {
    method: "PATCH", path: "/api/v1/webhooks/{id}", group: "Webhooks", scope: "webhooks:write", summary: "Change a webhook endpoint",
    params: [ID("endpoint")],
    body: [
      { name: "url", type: "string", description: "A new address. The secret stays." },
      { name: "events", type: "array", description: "The events it gets." },
      { name: "description", type: "string", description: "Up to 120 characters." },
      { name: "active", type: "boolean", description: "On or off. Turning it on starts its failure count again." },
      { name: "roll_secret", type: "boolean", description: "true: a new secret, in the answer once. The old one stops at once." },
    ],
    answer: { status: HTTP.ok, example: ENDPOINT },
  },
  { method: "DELETE", path: "/api/v1/webhooks/{id}", group: "Webhooks", scope: "webhooks:write", summary: "Delete a webhook endpoint", params: [ID("endpoint")], answer: { status: HTTP.ok, example: { id: "0c3a…", deleted: true } } },
  {
    method: "GET", path: "/api/v1/webhook-events", group: "Webhooks", scope: "webhooks:read", summary: "Webhook sends of the last 30 days",
    params: [
      { name: "endpoint", in: "query", type: "string", description: "One endpoint's id." },
      { name: "status", in: "query", type: "string", description: "pending, retrying, done or failed." },
      ...PAGE,
    ],
    answer: { status: HTTP.ok, example: { data: [{ id: "9a7c…", endpoint_id: "0c3a…", type: "person.created", status: "done", attempts: 1, answer_code: HTTP.ok, created_at: "2026-12-15T10:00:05Z" }], next_cursor: null } },
  },
  {
    method: "POST", path: "/api/v1/hooks", group: "Webhooks", scope: null, summary: "Subscribe an app's hook (Zapier, Make, Activepieces)",
    body: [
      { name: "url", type: "string", required: true, description: "The app's https address." },
      { name: "event", type: "string", required: true, description: "form.submitted or lead.routed." },
      { name: "form", type: "string", description: "Only this form's fills." },
    ],
    answer: { status: HTTP.created, example: { id: "1b2c…", secret: "whsec_…", events: ["form.submitted"], forms: [] } },
  },
  { method: "DELETE", path: "/api/v1/hooks/{id}", group: "Webhooks", scope: null, summary: "Unsubscribe an app's hook", params: [ID("hook")], answer: { status: HTTP.ok, example: { removed: true } } },
  // Logs
  {
    method: "GET", path: "/api/v1/request-logs", group: "Logs", scope: "reports:read", summary: "API calls of the last 30 days",
    params: [
      { name: "status", in: "query", type: "string", description: "2xx, 4xx or 5xx." },
      { name: "key", in: "query", type: "string", description: "One key's id." },
      ...PAGE,
    ],
    answer: { status: HTTP.ok, example: { data: [{ id: 1, method: "POST", route: "/api/v1/events", status: HTTP.accepted, ms: EXAMPLE_MS, request_id: "req_…", key_name: "Production", key_prefix: "clr_ab12", created_at: "2026-12-15T10:00:00Z" }], next_cursor: null } },
  },
  // Forms and workflows
  { method: "GET", path: "/api/v1/forms", group: "Forms and workflows", scope: null, summary: "List forms", answer: { status: HTTP.ok, example: { forms: [{ id: "…", name: "Contact us", status: "live" }] } } },
  { method: "GET", path: "/api/v1/workflows", group: "Forms and workflows", scope: null, summary: "List live workflows", answer: { status: HTTP.ok, example: { workflows: [{ id: "…", name: "Trial ending" }] } } },
  {
    method: "POST", path: "/api/v1/workflows/{id}/contacts", group: "Forms and workflows", scope: null, summary: "Add a person to a live workflow",
    params: [ID("workflow")],
    body: [
      { name: "email", type: "string", required: true, description: "The person's email." },
      { name: "first_name", type: "string", description: "Their first name." },
      { name: "last_name", type: "string", description: "Their last name." },
    ],
    answer: { status: HTTP.ok, example: { added: true, contact_id: "5d1e…" } },
  },
  // Account
  { method: "GET", path: "/api/v1/me", group: "Account", scope: null, summary: "The key's workspace", answer: { status: HTTP.ok, example: { workspace: { id: "…", name: "Acme" }, app: null } } },
  { method: "GET", path: "/api/v1/openapi.json", group: "Account", scope: null, open: true, summary: "This description, as OpenAPI 3.1", answer: { status: HTTP.ok, example: { openapi: "3.1.0" } } },
  // Testing (the original product)
  { method: "GET", path: "/api/v1/projects", group: "Testing", scope: null, summary: "Projects and their environments", answer: { status: HTTP.ok, example: { projects: [] } } },
  { method: "GET", path: "/api/v1/tests", group: "Testing", scope: null, summary: "A project's tests", params: [{ name: "project", in: "query", type: "string", description: "The project's id or name." }], answer: { status: HTTP.ok, example: { tests: [] } } },
  {
    method: "POST", path: "/api/v1/tests", group: "Testing", scope: null, summary: "Save a recorded test",
    body: [
      { name: "project", type: "string", required: true, description: "The project's id or name." },
      { name: "name", type: "string", required: true, description: "The test's name." },
      { name: "steps", type: "array", required: true, description: "Its steps." },
    ],
    answer: { status: HTTP.created, example: { id: "…" } },
  },
  {
    method: "POST", path: "/api/v1/runs", group: "Testing", scope: null, summary: "Start runs",
    body: [
      { name: "project", type: "string", required: true, description: "The project's id or name." },
      { name: "tests", type: "array", description: "Test ids or names." },
      { name: "base_url", type: "string", description: "Run on another address." },
    ],
    answer: { status: HTTP.created, example: { runs: [] } },
  },
  { method: "GET", path: "/api/v1/runs", group: "Testing", scope: null, summary: "Where runs stand", params: [{ name: "ids", in: "query", type: "string", required: true, description: "Run ids, comma separated." }], answer: { status: HTTP.ok, example: { done: true, runs: [] } } },
];

/** The error codes every route can answer. */
export const SHARED_ERRORS: { status: number; type: string; code: string; when: string }[] = [
  { status: HTTP.bad, type: "invalid_request_error", code: "invalid_json", when: "The body isn't a JSON object." },
  { status: HTTP.unauthorized, type: "authentication_error", code: "invalid_key", when: "The key is missing, wrong or revoked." },
  { status: HTTP.unauthorized, type: "authentication_error", code: "key_expired", when: "The key ran out." },
  { status: HTTP.forbidden, type: "permission_error", code: "permission_denied", when: "The key doesn't have the scope." },
  { status: HTTP.notFound, type: "not_found_error", code: "not_found", when: "Nothing has that id." },
  { status: HTTP.conflict, type: "conflict_error", code: "idempotency_in_progress", when: "The first call with this key is still running." },
  { status: HTTP.tooMany, type: "rate_limit_error", code: "rate_limited", when: "Too many calls. Wait for Retry-After." },
  { status: HTTP.server, type: "api_error", code: "server_error", when: "Something went wrong on our side. Try again." },
];

/** Every route's key: "POST /api/v1/emails/send". */
export const routeKey = (r: Pick<ApiRoute, "method" | "path">) => `${r.method} ${r.path}`;

const schemaOf = (t: ApiType) => (t === "array" ? { type: "array", items: {} } : { type: t });

/** The routes as OpenAPI 3.1. */
export function openApi(base = API_BASE) {
  const paths = API_ROUTES.reduce<Record<string, Record<string, unknown>>>((acc, r) => {
    const op: Record<string, unknown> = {
      summary: r.summary,
      tags: [r.group],
      ...(r.scope ? { description: `Needs the ${r.scope} scope.` } : {}),
      ...(r.open ? { security: [] } : {}),
      parameters: (r.params ?? []).map((p) => ({ name: p.name, in: p.in, required: p.in === "path" ? true : !!p.required, description: p.description, schema: schemaOf(p.type) })),
      responses: {
        [String(r.answer.status)]: { description: "OK", content: { "application/json": { example: r.answer.example } } },
        default: { description: "An error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
      },
    };
    if (r.body) {
      op.requestBody = {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: r.body.filter((f) => f.required).map((f) => f.name),
              properties: Object.fromEntries(r.body.map((f) => [f.name, { ...schemaOf(f.type), description: f.description }])),
            },
            ...(r.example ? { example: r.example } : {}),
          },
        },
      };
    }
    (acc[r.path] ??= {})[r.method.toLowerCase()] = op;
    return acc;
  }, {});
  return {
    openapi: "3.1.0",
    info: { title: "Claritia API", version: "1" },
    servers: [{ url: base }],
    security: [{ key: [] }],
    components: {
      securitySchemes: { key: { type: "http", scheme: "bearer", description: "An API key from Settings › API: clr_…" } },
      schemas: {
        Error: {
          type: "object",
          properties: {
            error: { type: "object", properties: { type: { type: "string" }, code: { type: "string" }, message: { type: "string" }, errors: { type: "array", items: { type: "object" } } } },
            request_id: { type: "string" },
          },
        },
      },
    },
    paths,
  };
}
