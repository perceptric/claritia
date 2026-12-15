import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { API_ROUTES, openApi, routeKey } from "../src/lib/api/spec.ts";
import { sendSnippet, SNIPPET_LANGS } from "../src/lib/api/snippets.ts";
import { errorOf, logged, requestIdOf, type LogRow } from "../src/lib/api/log.ts";
import { makeKey, hashKey } from "../src/lib/apiKeys.ts";
import { checkEvent, eventRefusal } from "../src/lib/workflows/apiEvents.ts";
import { dataTokens, fillData, neededData, usedData } from "../src/lib/workflows/merge.ts";
import { emailsPage } from "../src/lib/nav.ts";

// Stage T-B (docs/transactional-newsletter-v4-plan.md T5, T7, T10, T11): the spec, the request log, events and the
// fallback parser.

const V1 = join(import.meta.dirname, "../src/app/api/v1");
const routeFiles = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? routeFiles(join(dir, n)) : n === "route.ts" ? [join(dir, n)] : []));
// "export const GET = logged(…)" or "export async function POST(" → the method.
const METHODS = /export\s+(?:const|async function|function)\s+(GET|POST|PATCH|PUT|DELETE)\b/g;

test("the spec has every /api/v1 route and method, so openapi.json and /docs/api never miss one", () => {
  const inSpec = new Set(API_ROUTES.map(routeKey));
  const missing = routeFiles(V1).flatMap((f) => {
    const path = `/api/v1/${relative(V1, f).replace(/\/?route\.ts$/, "").replace(/\[(\w+)\]/g, "{$1}")}`.replace(/\/$/, "");
    return [...readFileSync(f, "utf8").matchAll(METHODS)].map((m) => `${m[1]} ${path}`).filter((k) => !inSpec.has(k));
  });
  assert.deepEqual(missing, []);
});

test("openapi.json lists each route once with its scope, and keyless routes say so", () => {
  const doc = openApi("https://app.example.com") as { openapi: string; servers: { url: string }[]; paths: Record<string, Record<string, { security?: unknown[] }>> };
  assert.match(doc.openapi, /^3\./);
  assert.equal(doc.servers[0]!.url, "https://app.example.com");
  const count = Object.values(doc.paths).reduce((n, p) => n + Object.keys(p).length, 0);
  assert.equal(count, new Set(API_ROUTES.map(routeKey)).size);
  assert.ok(doc.paths["/api/v1/emails/send"]?.post);
});

test("the send code in every language names the URL, the key and the data", () => {
  for (const l of SNIPPET_LANGS) {
    const code = sendSnippet(l.id, { base: "https://app.example.com/", email: "order-receipt", data: { order: "1042", paid: true, note: "it's" } });
    assert.ok(code.includes("https://app.example.com/api/v1/emails/send"), l.id);
    assert.ok(code.includes("CLARITIA_KEY"), l.id);
    assert.ok(code.includes("order-receipt") && code.includes("1042"), l.id);
  }
  const curl = sendSnippet("curl", { base: "https://a.co", email: "x", data: { note: "it's" } });
  assert.ok(curl.includes("it'\\''s"), "a quote in the data is escaped for the shell");
  assert.ok(sendSnippet("python", { base: "https://a.co", email: "x", data: { paid: true, gone: null } }).includes('"paid": True'));
  assert.ok(sendSnippet("php", { base: "https://a.co", email: "x", data: { order: "1042" } }).includes("'order' => '1042'"));
});

test("events: the body is checked, aliases work, and refusals become codes", () => {
  const ok = checkEvent({ name: "order_placed", email: " Ana@Example.com ", event_properties: { order: "1042" } }, "key-1");
  assert.ok("event" in ok);
  assert.deepEqual(ok, { event: "order_placed", email: "ana@example.com", properties: { order: "1042" }, fields: {}, addContact: false, key: "key-1" });
  assert.equal((checkEvent({ email: "a@b.co" }, null) as { code: string }).code, "missing_event");
  assert.equal((checkEvent({ event: "has space", email: "a@b.co" }, null) as { code: string }).code, "invalid_event");
  assert.equal((checkEvent({ event: "x", email: "nope" }, null) as { code: string }).code, "invalid_email");
  assert.equal((checkEvent({ event: "x", email: "a@b.co", properties: [1] }, null) as { code: string }).code, "invalid_properties");
  assert.equal((checkEvent({ event: "x", email: "a@b.co", properties: { big: "x".repeat(10_001) } }, null) as { code: string }).code, "invalid_properties");
  assert.equal((checkEvent({ event: "x", email: "a@b.co", add_contact: "yes" }, null) as { code: string }).code, "invalid_add_contact");
  assert.equal((checkEvent({ event: "x", email: "a@b.co", idempotency_key: "body-key" }, "header-key") as { key: string }).key, "body-key");
  assert.deepEqual([eventRefusal("ERROR: person_not_found").status, eventRefusal("bad_email").code, eventRefusal("connection reset").status], [404, "invalid_email", 500]);
});

test("the request log: X-Request-Id on every answer, one row per keyed call after the answer, error codes read", async () => {
  const rows: LogRow[] = [];
  const later: (() => Promise<void>)[] = [];
  const deps = { write: async (r: LogRow) => void rows.push(r), later: (fn: () => Promise<void>) => void later.push(fn), now: (() => { let t = 0; return () => (t += 7); })() };
  const handler = logged("/api/v1/emails/send", async () => Response.json({ error: { type: "invalid_request_error", code: "missing_data", message: "Missing data: order." } }, { status: 400 }), deps);
  const { key } = makeKey();
  const res = await handler(new Request("https://a.co/api/v1/emails/send", { method: "POST", headers: { authorization: `Bearer ${key}`, "x-request-id": "mine-1" } }));
  assert.equal(res.status, 400);
  assert.equal(res.headers.get("x-request-id"), "mine-1");
  assert.equal(rows.length, 0, "nothing is written before the answer");
  await Promise.all(later.map((f) => f()));
  assert.deepEqual(rows, [{ hash: hashKey(key), method: "POST", route: "/api/v1/emails/send", status: 400, ms: 7, requestId: "mine-1", code: "missing_data", message: "Missing data: order." }]);
  assert.equal(await res.json().then((b: { error: { code: string } }) => b.error.code), "missing_data", "the caller still reads the body");

  const boom = logged("/api/v1/me", async () => { throw new Error("db down"); }, deps);
  const crashed = await boom(new Request("https://a.co/api/v1/me"));
  assert.equal(crashed.status, 500);
  assert.match(crashed.headers.get("x-request-id") ?? "", /^req_[0-9a-f]{32}$/);
  assert.equal(later.length, 1, "a call with no key is answered but not logged");
});

test("request ids and error bodies", () => {
  assert.equal(requestIdOf(new Request("https://a.co", { headers: { "x-request-id": "abc" } })), "abc");
  assert.match(requestIdOf(new Request("https://a.co", { headers: { "x-request-id": "has space" } })), /^req_/);
  assert.match(requestIdOf(new Request("https://a.co", { headers: { "x-request-id": "x".repeat(101) } })), /^req_/);
  assert.deepEqual(errorOf({ error: "Email x not found." }), { code: null, message: "Email x not found." });
  assert.deepEqual(errorOf({ error: { code: "rate_limited", message: "Slow down." } }), { code: "rate_limited", message: "Slow down." });
  assert.deepEqual(errorOf(null), { code: null, message: null });
});

test("fallbacks: quoted, with &quot; from the editor, a bar inside quotes, a missing close, and event. names", () => {
  const vars = { order: "1042", name: "" };
  assert.equal(fillData('Hi {{name | "there"}}, order {{event.order}}', vars), "Hi there, order 1042");
  assert.equal(fillData("Hi {{name | &quot;friend&quot;}}", vars), "Hi friend");
  assert.equal(fillData('{{name | "a | b}}"}}', vars), "a | b}}");
  assert.equal(fillData("{{name | plain}}", vars), "plain");
  assert.equal(fillData('left {{name | "open}} right', vars), 'left {{name | "open}} right', "a quote with no close stays as written");
  assert.equal(fillData("{{ event.order }}", vars), "1042");
  assert.deepEqual(dataTokens('a {{x}} b {{event.y | "z"}}').map((t) => [t.key, t.fallback]), [["x", undefined], ["event.y", '"z"']]);
  assert.deepEqual(neededData('{{order}} {{event.total}} {{name | "x"}} {{unsubscribe_url}}'), ["order", "total"]);
  assert.deepEqual(usedData('{{order}}', '{{event.order}} {{name | "x"}}'), ["order", "name"]);
});

test("Transactional addresses: a send in Logs, API requests and an approval link", () => {
  const id = "6f1c2a4e-0b7d-4a31-9d55-1d2c7f0a9e10";
  assert.deepEqual(emailsPage(`transactional/logs/${id}`), { page: "transactional", id: `transactional/logs/${id}`, tx: "logs", open: id });
  assert.deepEqual(emailsPage("transactional/requests"), { page: "transactional", id: "transactional/requests", tx: "requests" });
  const token = "Ab3_x-Ab3_x-Ab3_x-Ab3_x-Ab3";
  assert.equal(emailsPage(`transactional/approve/${token}`).open, token);
  assert.equal(emailsPage("transactional/approve/short").tx, undefined);
  assert.equal(emailsPage("transactional/logs").tx, "logs");
});
