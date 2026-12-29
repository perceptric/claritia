// What a limited key can't do (src/lib/apiAuth.ts keyRefusal): a key kept to some scopes, or to one domain, reaches
// nothing else through MCP or /api/v1, and a test key changes nothing. Full-access keys and Ask Tia are as before.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";

process.env.SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.test";
process.env.SUPABASE_SECRET_KEY = "service";
const { forgetKey, keyRefusal, requireFullKey } = await import("../src/lib/apiAuth.ts");
const { formsCaller } = await import("../src/lib/hooks/v1.ts");
const { mcp } = await import("../src/lib/mcpTools.ts");

type Key = { scopes: string[] | null; test?: boolean; from_domain?: string };
const FULL: Key = { scopes: null };
const SEND: Key = { scopes: ["emails:send"] };
const DOMAIN: Key = { scopes: ["emails:send"], from_domain: "acme.com" };
const TEST: Key = { scopes: null, test: true };

let key: Key = FULL;
const touched: string[] = [];
const real = globalThis.fetch;
// The database: the key being tried, and a note of anything else asked of it.
globalThis.fetch = (async (u: string | URL | Request) => {
  const path = new URL(u instanceof Request ? u.url : u).pathname;
  if (path.endsWith("/api_key_check")) return Response.json([{ key_id: "k1", workspace_id: "w1", name: "K", prefix: "clr_", expired: false, test: false, legacy_422: false, plan: "pro", ...key }]);
  if (!path.endsWith("/api_keys")) touched.push(path);
  return Response.json([]);
}) as typeof fetch;
after(() => (globalThis.fetch = real));

const ask = (method = "GET") => new Request("https://app.test/api", { method, headers: { authorization: `Bearer clr_${"a".repeat(40)}` } });
const status = async (run: () => Promise<object>, k: Key) => {
  key = k;
  forgetKey();
  const r = await run();
  return "denied" in r ? (r.denied as Response).status : 200;
};

type Reply = { result: { tools?: { name: string; annotations: { readOnlyHint: boolean } }[]; isError?: boolean; content?: { text: string }[] } };
const caller = (k: Key) => ({ sb: new Proxy({}, { get: () => () => assert.fail("the database was asked") }), keyId: "k1", workspaceId: "w1", scopes: k.scopes, test: !!k.test, fromDomain: k.from_domain ?? null }) as never;
const rpc = async (k: Key, method: string, params = {}) => (await mcp(caller(k), JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }))) as Reply;
const names = async (k: Key) => (await rpc(k, "tools/list")).result.tools!.map((t) => t.name);

test("MCP: a send-only key, a one-domain key and a test key can't call a tool that isn't theirs", async () => {
  const all = (await rpc(FULL, "tools/list")).result.tools!;
  assert.ok(all.length > 20);
  for (const t of all) {
    for (const k of [SEND, DOMAIN]) {
      const r = (await rpc(k, "tools/call", { name: t.name, arguments: {} })).result;
      assert.ok(r.isError && /This key can't do that/.test(r.content![0]!.text), t.name);
    }
    if (t.annotations.readOnlyHint || t.name === "report_app_events") continue;
    const r = (await rpc(TEST, "tools/call", { name: t.name, arguments: {} })).result;
    assert.ok(r.isError && /A test key can't change/.test(r.content![0]!.text), t.name);
  }
});

test("MCP: each key is shown only what it can use", async () => {
  assert.deepEqual(await names(SEND), []);
  assert.deepEqual(await names({ scopes: ["lists:read", "reports:read"] }), ["list_audiences", "email_results"]);
  assert.deepEqual(await names({ scopes: ["events:write"] }), ["report_app_events"]);
  assert.ok(!(await names(TEST)).includes("schedule_campaign") && (await names(TEST)).includes("get_answers"));
});

test("/api/v1: forms, workflows, tests and runs need full access; a test key only reads; hooks need webhooks:write", async () => {
  for (const door of [requireFullKey, (r: Request) => formsCaller(r)]) {
    assert.equal(await status(() => door(ask()), FULL), 200);
    assert.equal(await status(() => door(ask("POST")), FULL), 200);
    for (const k of [SEND, DOMAIN, { scopes: [] }]) assert.equal(await status(() => door(ask()), k), 403);
    assert.equal(await status(() => door(ask()), TEST), 200);
    assert.equal(await status(() => door(ask("POST")), TEST), 403);
  }
  assert.equal(await status(() => formsCaller(ask("POST"), "webhooks:write"), SEND), 403);
  assert.equal(await status(() => formsCaller(ask("POST"), "webhooks:write"), { scopes: ["webhooks:write"] }), 200);
  assert.equal(await status(() => formsCaller(ask(), "any"), SEND), 200);
  assert.deepEqual(touched, []);
});

test("Ask Tia, who has no scopes, is never refused", () => {
  assert.equal(keyRefusal({}, undefined, true), null);
  assert.equal(keyRefusal({}, "lists:read"), null);
});

test("no /api/v1 route checks only that a key works", () => {
  const V1 = join(import.meta.dirname, "../src/app/api/v1");
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : n === "route.ts" ? [join(d, n)] : []));
  const bare = walk(V1).filter((f) => {
    const text = readFileSync(f, "utf8");
    return /\brequireKey\(/.test(text) && !/\brequireScope\(/.test(text);
  });
  assert.deepEqual(bare, []);
});
