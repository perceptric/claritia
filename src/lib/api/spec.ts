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
  /** The key scope it needs (T2), "full" for a key with full access, or null when any working key can call it. */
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
const ID = (what: string): ApiParam => ({ name: "id", in: "path", type: "string", required: true, description: `The ${what}'s ID.` });
const PAGE: ApiParam[] = [
  { name: "cursor", in: "query", type: "string", description: "The next_cursor from the previous page." },
  { name: "limit", in: "query", type: "integer", description: "1 to 100." },
];
const IDEMPOTENCY: ApiParam = { name: "Idempotency-Key", in: "header", type: "string", description: "Repeating a key within 24 hours returns the original response without another send." };

export const API_ROUTES: ApiRoute[] = [
  // Emails
  {
    method: "POST", path: "/api/v1/emails/send", group: "Emails", scope: "emails:send", summary: "Send a transactional email",
    params: [IDEMPOTENCY],
    body: [
      { name: "email", type: "string", required: true, description: "The email's ID, from Emails › Workflows." },
      { name: "to", type: "string", required: true, description: "The recipient's email address." },
      { name: "data", type: "object", description: "The values the email uses, as {{name}}. Up to 50." },
      { name: "subject", type: "string", description: "Up to 255 characters. Defaults to the email's subject." },
      { name: "preheader", type: "string", description: "Up to 255 characters." },
      { name: "from", type: "string", description: "The From address for this send, on one of your verified domains. Defaults to the email's own." },
      { name: "from_name", type: "string", description: "The sender's name for this send, up to 100 characters." },
      { name: "html", type: "string", description: "A finished email, sent exactly as given: no design, no {{name}} values and no tracked links. Needs a subject. An ID you don't have yet is created." },
      { name: "text", type: "string", description: "The plain text that goes with html. Defaults to the text in it." },
      { name: "reply_to", type: "string", description: "The reply-to address for this send." },
      { name: "replies", type: "boolean", description: "Receive replies as the email.replied webhook, in place of reply_to. Default false." },
      { name: "retry_unclear", type: "boolean", description: "Try again when the mail service never confirms the send, up to 3 tries. The email may arrive twice, so use it for sign-in codes. Default false." },
      { name: "optional", type: "boolean", description: "For emails people can do without, such as tips and digests. A spam complaint about one unsubscribes the address from optional emails only, so sign-in codes still arrive." },
      { name: "cc", type: "array", description: "Up to 5 addresses." },
      { name: "bcc", type: "array", description: "Up to 5 addresses." },
      { name: "attachments", type: "array", description: "Up to 5 files and 10 MB in total: { filename, content } with base64 content, or { filename, url }." },
      { name: "tags", type: "array", description: "Up to 5 { name, value } pairs for filtering sends." },
      { name: "headers", type: "object", description: "Up to 10 headers: any starting with X-, and List-Unsubscribe, List-Unsubscribe-Post, List-ID, List-Help, In-Reply-To, References, Auto-Submitted, Precedence, Feedback-ID, Importance and Priority." },
      { name: "scheduled_at", type: "string", description: "ISO time, up to 7 days ahead." },
      { name: "fields", type: "object", description: "Values saved to the contact." },
      { name: "add_contact", type: "boolean", description: "Create the contact if it doesn't exist, without marketing consent. Default false." },
      { name: "idempotency_key", type: "string", description: "The same as the Idempotency-Key header." },
    ],
    example: { email: "order-receipt", to: "ana@example.com", data: { order: "1042", total: "$18" }, idempotency_key: "order-1042" },
    answer: { status: HTTP.accepted, example: SEND_ANSWER },
    errors: ["missing_data", "email_not_found", "invalid_fields", "domain_not_verified", "key_domain", "test_domain_only", "no_sender", "transactional_paused", "daily_limit_exceeded", "transactional_quota_exceeded", "idempotency_in_progress"],
  },
  {
    method: "POST", path: "/api/v1/emails/send-batch", group: "Emails", scope: "emails:send", summary: "Send up to 100 emails in one request",
    body: [{ name: "emails", type: "array", required: true, description: "Up to 100 sends, each using the POST /api/v1/emails/send format. The response lists results in the same order." }],
    example: { emails: [{ email: "order-receipt", to: "ana@example.com", data: { order: "1042" }, idempotency_key: "order-1042" }] },
    answer: { status: HTTP.accepted, example: { data: [SEND_ANSWER] } },
    errors: ["invalid_fields", "batch_too_large"],
  },
  {
    method: "GET", path: "/api/v1/emails/sends", group: "Emails", scope: "emails:read", summary: "List sends, newest first",
    params: [
      { name: "email", in: "query", type: "string", description: "The email's ID." },
      { name: "to", in: "query", type: "string", description: "The recipient's email address." },
      { name: "status", in: "query", type: "string", description: "queued, sending, sent, delivered, opened, clicked, suppressed, canceled, bounced, complained or failed." },
      { name: "since", in: "query", type: "string", description: "ISO time." },
      ...PAGE,
    ],
    answer: { status: HTTP.ok, example: { data: [SEND_STATE], next_cursor: null } },
  },
  { method: "GET", path: "/api/v1/emails/sends/{id}", group: "Emails", scope: "emails:read", summary: "Retrieve a send, with its data and events", params: [ID("send")], answer: { status: HTTP.ok, example: SEND_STATE } },
  { method: "DELETE", path: "/api/v1/emails/sends/{id}", group: "Emails", scope: "emails:send", summary: "Cancel a queued send", params: [ID("send")], answer: { status: HTTP.ok, example: { id: SEND_ANSWER.id, status: "canceled" } } },
  { method: "GET", path: "/api/v1/emails/{id}", group: "Emails", scope: "emails:read", summary: "Retrieve a send (legacy endpoint)", params: [ID("send")], answer: { status: HTTP.ok, example: SEND_STATE } },
  {
    method: "GET", path: "/api/v1/suppressions", group: "Emails", scope: "people:read", summary: "List blocked addresses",
    params: [
      { name: "cursor", in: "query", type: "string", description: "The next_cursor from the previous page." },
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
    params: [{ name: "email", in: "query", type: "string", required: true, description: "The address to unblock. Unsubscribes aren't affected." }],
    answer: { status: HTTP.ok, example: { removed: 1 } },
  },
  // Events
  {
    method: "POST", path: "/api/v1/events", group: "Events", scope: "events:write", summary: "Send an event to start workflows",
    params: [IDEMPOTENCY],
    body: [
      { name: "event", type: "string", required: true, description: "The event name. Letters, numbers, dots, dashes and underscores." },
      { name: "email", type: "string", required: true, description: "The contact's email." },
      { name: "properties", type: "object", description: "Values available in workflow conditions, and in emails as {{event.name}}." },
      { name: "fields", type: "object", description: "Values saved to the contact." },
      { name: "add_contact", type: "boolean", description: "Create the contact if it doesn't exist. Not required for transactional workflows. Default false." },
      { name: "consent", type: "string", description: "opt_in if the person asked for emails, soft_opt_in if they're a customer who was told and could decline. Required for marketing emails to contacts outside the US. Never overrides an unsubscribe." },
      { name: "reply_to", type: "string", description: "Transactional workflows: the reply-to address of the first email." },
      { name: "cc", type: "array", description: "Transactional workflows: up to 5 addresses." },
      { name: "bcc", type: "array", description: "Transactional workflows: up to 5 addresses." },
      { name: "attachments", type: "array", description: "Transactional workflows: up to 5 files and 10 MB in total, as in a send." },
      { name: "tags", type: "array", description: "Transactional workflows: up to 5 { name, value } pairs." },
      { name: "headers", type: "object", description: "Transactional workflows: up to 10 headers, as in POST /api/v1/emails/send." },
      { name: "from_name", type: "string", description: "Transactional workflows: the sender's name for this email." },
      { name: "optional", type: "boolean", description: "Transactional workflows: true for an email people can do without, as in POST /api/v1/emails/send." },
      { name: "scheduled_at", type: "string", description: "Transactional workflows: ISO time, up to 7 days ahead." },
      { name: "idempotency_key", type: "string", description: "The same as the Idempotency-Key header." },
    ],
    example: { event: "trial_ending", email: "ana@example.com", properties: { days_left: EXAMPLE_DAYS_LEFT }, add_contact: true },
    answer: { status: HTTP.accepted, example: { id: "b2f0…", event: "trial_ending", contact_id: "5d1e…", workflows: 1, emails: [{ id: "9555…", status: "queued", workflow: "3a82…" }], repeat: false } },
    errors: ["person_not_found", "unknown_event", "invalid_event", "missing_data", "workflow_paused", "transactional_only", "no_sender", "transactional_paused", "transactional_quota_exceeded"],
  },
  {
    method: "POST", path: "/api/v1/events/added", group: "Events", scope: "events:write", summary: "Report where events are sent in your code",
    body: [{ name: "events", type: "array", required: true, description: "1 to 100 items, each with event and file, the path in your repository." }],
    example: { events: [{ event: "password_reset", file: "src/auth/forgot-password.ts" }] },
    answer: { status: HTTP.ok, example: { noted: ["password_reset"], unknown: [] } },
    errors: ["invalid_events"],
  },
  {
    method: "POST", path: "/api/v1/workflows/stop", group: "Events", scope: "events:write", summary: "Stop a contact's workflows",
    body: [
      { name: "email", type: "string", required: true, description: "The contact's email." },
      { name: "reason", type: "string", description: "booked ends the workflows that stop on a booking. stopped ends every workflow the contact is in. Transactional workflows aren't affected. Default stopped." },
    ],
    example: { email: "ana@example.com", reason: "booked" },
    answer: { status: HTTP.ok, example: { stopped: 1 } },
    errors: ["person_not_found"],
  },
  {
    method: "GET", path: "/api/v1/events", group: "Forms and workflows", scope: "full", summary: "List recent form submissions or routing results, for app triggers",
    params: [
      { name: "event", in: "query", type: "string", description: "form.submitted or lead.routed." },
      { name: "form", in: "query", type: "string", description: "Filter by form ID." },
      { name: "email", in: "query", type: "string", description: "Filter by contact email." },
      { name: "limit", in: "query", type: "integer", description: "1 to 100." },
      { name: "sample", in: "query", type: "boolean", description: "1 returns a sample item when there are no results." },
    ],
    answer: { status: HTTP.ok, example: { items: [] } },
  },
  // Webhooks
  { method: "GET", path: "/api/v1/webhooks", group: "Webhooks", scope: "webhooks:read", summary: "List webhook endpoints", answer: { status: HTTP.ok, example: { data: [ENDPOINT] } } },
  {
    method: "POST", path: "/api/v1/webhooks", group: "Webhooks", scope: "webhooks:write", summary: "Add a webhook endpoint",
    body: [
      { name: "url", type: "string", required: true, description: "An https URL." },
      { name: "events", type: "array", required: true, description: "The events to receive." },
      { name: "description", type: "string", description: "Up to 120 characters." },
    ],
    example: { url: "https://example.com/hooks/claritia", events: ["person.created", "person.unsubscribed"] },
    answer: { status: HTTP.created, example: { ...ENDPOINT, secret: "whsec_…" } },
    errors: ["invalid_endpoint", "unknown_event", "too_many_endpoints"],
  },
  { method: "GET", path: "/api/v1/webhooks/{id}", group: "Webhooks", scope: "webhooks:read", summary: "Retrieve a webhook endpoint", params: [ID("endpoint")], answer: { status: HTTP.ok, example: ENDPOINT } },
  {
    method: "PATCH", path: "/api/v1/webhooks/{id}", group: "Webhooks", scope: "webhooks:write", summary: "Update a webhook endpoint",
    params: [ID("endpoint")],
    body: [
      { name: "url", type: "string", description: "A new URL. The signing secret doesn't change." },
      { name: "events", type: "array", description: "The events to receive." },
      { name: "description", type: "string", description: "Up to 120 characters." },
      { name: "active", type: "boolean", description: "Whether the endpoint is enabled. Enabling it resets the failure count." },
      { name: "roll_secret", type: "boolean", description: "true generates a new secret, returned once. The previous secret stops working immediately." },
    ],
    answer: { status: HTTP.ok, example: ENDPOINT },
  },
  { method: "DELETE", path: "/api/v1/webhooks/{id}", group: "Webhooks", scope: "webhooks:write", summary: "Delete a webhook endpoint", params: [ID("endpoint")], answer: { status: HTTP.ok, example: { id: "0c3a…", deleted: true } } },
  {
    method: "GET", path: "/api/v1/webhook-events", group: "Webhooks", scope: "webhooks:read", summary: "List webhook deliveries from the last 30 days",
    params: [
      { name: "endpoint", in: "query", type: "string", description: "Filter by endpoint ID." },
      { name: "status", in: "query", type: "string", description: "pending, retrying, done or failed." },
      ...PAGE,
    ],
    answer: { status: HTTP.ok, example: { data: [{ id: "9a7c…", endpoint_id: "0c3a…", type: "person.created", status: "done", attempts: 1, answer_code: HTTP.ok, created_at: "2026-12-15T10:00:05Z" }], next_cursor: null } },
  },
  {
    method: "POST", path: "/api/v1/hooks", group: "Webhooks", scope: "webhooks:write", summary: "Subscribe an app webhook (Zapier, Make, Activepieces)",
    body: [
      { name: "url", type: "string", required: true, description: "The app's https URL." },
      { name: "event", type: "string", required: true, description: "form.submitted or lead.routed." },
      { name: "form", type: "string", description: "Limit to submissions from this form." },
    ],
    answer: { status: HTTP.created, example: { id: "1b2c…", secret: "whsec_…", events: ["form.submitted"], forms: [] } },
  },
  { method: "DELETE", path: "/api/v1/hooks/{id}", group: "Webhooks", scope: "webhooks:write", summary: "Unsubscribe an app webhook", params: [ID("hook")], answer: { status: HTTP.ok, example: { removed: true } } },
  // Logs
  {
    method: "GET", path: "/api/v1/request-logs", group: "Logs", scope: "reports:read", summary: "List API requests from the last 30 days",
    params: [
      { name: "status", in: "query", type: "string", description: "2xx, 4xx or 5xx." },
      { name: "key", in: "query", type: "string", description: "Filter by key ID." },
      ...PAGE,
    ],
    answer: { status: HTTP.ok, example: { data: [{ id: 1, method: "POST", route: "/api/v1/events", status: HTTP.accepted, ms: EXAMPLE_MS, request_id: "req_…", key_name: "Production", key_prefix: "clr_ab12", created_at: "2026-12-15T10:00:00Z" }], next_cursor: null } },
  },
  // Forms and workflows
  { method: "GET", path: "/api/v1/forms", group: "Forms and workflows", scope: "full", summary: "List forms", answer: { status: HTTP.ok, example: { forms: [{ id: "…", name: "Contact us", status: "live" }] } } },
  { method: "GET", path: "/api/v1/workflows", group: "Forms and workflows", scope: "full", summary: "List published workflows", answer: { status: HTTP.ok, example: { workflows: [{ id: "…", name: "Trial ending" }] } } },
  {
    method: "POST", path: "/api/v1/workflows/{id}/contacts", group: "Forms and workflows", scope: "full", summary: "Enroll a contact in a published workflow",
    params: [ID("workflow")],
    body: [
      { name: "email", type: "string", required: true, description: "The contact's email." },
      { name: "first_name", type: "string", description: "The contact's first name." },
      { name: "last_name", type: "string", description: "The contact's last name." },
    ],
    answer: { status: HTTP.ok, example: { added: true, contact_id: "5d1e…" } },
  },
  // Account
  { method: "GET", path: "/api/v1/me", group: "Account", scope: null, summary: "Retrieve the workspace for this key", answer: { status: HTTP.ok, example: { workspace: { id: "…", name: "Acme" }, app: null } } },
  { method: "GET", path: "/api/v1/openapi.json", group: "Account", scope: null, open: true, summary: "This specification in OpenAPI 3.1 format", answer: { status: HTTP.ok, example: { openapi: "3.1.0" } } },
  // Testing (the original product)
  { method: "GET", path: "/api/v1/projects", group: "Testing", scope: "full", summary: "List projects and environments", answer: { status: HTTP.ok, example: { projects: [] } } },
  { method: "GET", path: "/api/v1/tests", group: "Testing", scope: "full", summary: "List tests in a project", params: [{ name: "project", in: "query", type: "string", description: "The project's id or name." }], answer: { status: HTTP.ok, example: { tests: [] } } },
  {
    method: "POST", path: "/api/v1/tests", group: "Testing", scope: "full", summary: "Save a recorded test",
    body: [
      { name: "project", type: "string", required: true, description: "The project's id or name." },
      { name: "name", type: "string", required: true, description: "The test's name." },
      { name: "steps", type: "array", required: true, description: "The test's steps." },
    ],
    answer: { status: HTTP.created, example: { id: "…" } },
  },
  {
    method: "POST", path: "/api/v1/runs", group: "Testing", scope: "full", summary: "Start runs",
    body: [
      { name: "project", type: "string", required: true, description: "The project's id or name." },
      { name: "tests", type: "array", description: "Test ids or names." },
      { name: "base_url", type: "string", description: "The URL to test." },
    ],
    answer: { status: HTTP.created, example: { runs: [] } },
  },
  { method: "GET", path: "/api/v1/runs", group: "Testing", scope: "full", summary: "List run statuses", params: [{ name: "ids", in: "query", type: "string", required: true, description: "Run ids, comma separated." }], answer: { status: HTTP.ok, example: { done: true, runs: [] } } },
];

/** The error codes every route can answer. */
export const SHARED_ERRORS: { status: number; type: string; code: string; when: string }[] = [
  { status: HTTP.bad, type: "invalid_request_error", code: "invalid_json", when: "The body isn't a JSON object." },
  { status: HTTP.unauthorized, type: "authentication_error", code: "invalid_key", when: "The key is missing, wrong or revoked." },
  { status: HTTP.unauthorized, type: "authentication_error", code: "key_expired", when: "The key has expired." },
  { status: HTTP.forbidden, type: "permission_error", code: "permission_denied", when: "The key doesn't have the required scope." },
  { status: HTTP.notFound, type: "not_found_error", code: "not_found", when: "No resource has this ID." },
  { status: HTTP.conflict, type: "conflict_error", code: "idempotency_in_progress", when: "The original request with this key is still in progress." },
  { status: HTTP.tooMany, type: "rate_limit_error", code: "rate_limited", when: "Too many requests. Wait for the Retry-After period." },
  { status: HTTP.server, type: "api_error", code: "server_error", when: "An internal error occurred. Try again." },
];

/** Every route's key: "POST /api/v1/emails/send". */
export const routeKey = (r: Pick<ApiRoute, "method" | "path">) => `${r.method} ${r.path}`;

const schemaOf = (t: ApiType) => (t === "array" ? { type: "array", items: {} } : { type: t });

/** What a route asks of a key, in words. */
export const needsOf = (scope: string) => (scope === "full" ? "Needs a key with full access." : `Needs the ${scope} scope.`);

/** The routes as OpenAPI 3.1. */
export function openApi(base = API_BASE) {
  const paths = API_ROUTES.reduce<Record<string, Record<string, unknown>>>((acc, r) => {
    const op: Record<string, unknown> = {
      summary: r.summary,
      tags: [r.group],
      ...(r.scope ? { description: needsOf(r.scope) } : {}),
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
