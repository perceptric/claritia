// The routes Identity leans on, run as they are: only next/server's after() and the database are stand-ins. One
// address can't use up a site's limit or pass for many visitors; Traefik keeps every domain when one read fails; a
// button in a Slack two workspaces share acts in its own; an unproven claim gives a domain up after a day.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

type Row = Record<string, unknown>;
type Call = { name: string; args: Row };
type Global = { stubDb: unknown; stubAfter: Promise<unknown>[]; stubUser: unknown };
const g = globalThis as unknown as Global;
g.stubAfter = [];
const src = `${process.cwd()}/src/`;
const STUBS: Record<string, string> = {
  "next/server": "export const after = (f) => { globalThis.stubAfter.push(Promise.resolve().then(f)); };",
  "@/lib/serviceClient": "export const serviceClient = () => globalThis.stubDb;",
  "@/lib/later": "export const later = (f) => { globalThis.stubAfter.push(Promise.resolve().then(f)); };",
  "@/lib/serverAuth": "export const requireUser = async () => ({ user: { id: 'u1' } }); export const roleIn = async () => 'owner';",
};
registerHooks({
  resolve(s, c, next) {
    if (s in STUBS) return { url: `stub:${s}`, shortCircuit: true };
    if (!s.startsWith("@/")) return next(s, c);
    const base = src + s.slice(2);
    const file = [".ts", ".tsx", "/index.ts"].map((x) => base + x).find((f) => existsSync(f)) ?? base;
    return next(pathToFileURL(file).href, c);
  },
  load(u, c, next) {
    return u.startsWith("stub:") ? { format: "module", shortCircuit: true, source: STUBS[u.slice(5)]! } : next(u, c);
  },
});
const settled = () => Promise.all(g.stubAfter.splice(0));

process.env.SECRETS_KEY = "s".repeat(40);
delete process.env.MOLTSETS_API_KEY;
delete process.env.CLIENT_IP_HEADER;
const KEY = "0123456789abcdef0123456789abcdef";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/143.0.0.0 Safari/537.36";

async function visits(key: string, sends: Record<string, string>[]) {
  const { POST } = await import("../src/app/api/visits/[key]/route.ts");
  const calls: Call[] = [];
  g.stubDb = {
    rpc: async (name: string, args: Row) => {
      calls.push({ name, args });
      return { data: name === "visitor_site_of" ? { id: key, workspace_id: "w1", domain: "acme.com" } : true, error: null };
    },
  };
  for (const h of sends)
    await POST(new Request(`https://app.test/api/visits/${key}`, { method: "POST", headers: { origin: "https://acme.com", "user-agent": UA, ...h }, body: JSON.stringify({ k: "view", p: "/" }) }), { params: Promise.resolve({ key }) });
  await settled();
  return calls.filter((c) => c.name === "site_visit_add").map((c) => c.args);
}

test("one address over its limit doesn't stop the site's other visitors", async () => {
  const flood = await visits(KEY, Array.from({ length: 600 }, () => ({ "x-forwarded-for": "9.9.9.9" })));
  assert.equal(flood.length, 60);
  const real = await visits(KEY, Array.from({ length: 20 }, (_, i) => ({ "x-forwarded-for": `81.2.69.${i + 1}` })));
  assert.equal(real.length, 20);
});

test("an address the visitor made up is never used", async () => {
  const added = await visits("f".repeat(32), Array.from({ length: 30 }, (_, i) => ({ "cf-connecting-ip": `81.3.${i}.7`, "x-forwarded-for": `81.4.${i}.7, 8.8.4.4` })));
  assert.equal(added.length, 30);
  assert.equal(new Set(added.map((a) => a.p_visitor)).size, 1);
});

test("a form visitor's country comes from their address when the edge doesn't say", async () => {
  const { visitorCountry } = await import("../src/lib/forms/server.ts");
  const from = (h: Record<string, string>) => visitorCountry(new Request("https://app.test/", { headers: h }));
  assert.equal(from({ "x-forwarded-for": "8.8.8.8" }), "US");
  assert.equal(from({ "x-forwarded-for": "8.8.8.8", "cf-ipcountry": "DE" }), "DE");
  assert.equal(from({ "x-forwarded-for": "10.0.0.1" }), null);
});

test("one failed read is an error, so Traefik keeps every domain it had", async () => {
  process.env.TRAEFIK_PROVIDER_KEY = "k".repeat(32);
  const { GET } = await import("../src/app/api/domains/traefik/route.ts");
  const answer = async (broken: string) => {
    g.stubDb = { from: (t: string) => ({ select: () => ({ eq: () => ({ limit: async () => (t === broken ? { data: null, error: { message: "timeout" } } : { data: [{ hostname: `${t[0]}.acme.com` }], error: null }) }) }) }) };
    return GET(new Request(`https://app.test/api/domains/traefik?key=${"k".repeat(32)}`));
  };
  assert.equal((await answer("tracking_domains")).status, 500);
  assert.equal((await answer("link_domains")).status, 500);
  const both = await answer("");
  assert.equal(both.status, 200);
  assert.match(await both.text(), /l\.acme\.com.*t\.acme\.com/s);
});

test("a button in a Slack two workspaces share acts in the workspace its lead is in", async () => {
  process.env.SLACK_SIGNING_SECRET = "shh";
  const { POST } = await import("../src/app/api/slack/actions/route.ts");
  const { sealToken } = await import("../src/lib/slack/app.ts");
  const lead = "5b000000-0000-0000-0000-0000000000a7";
  const calls: Call[] = [];
  g.stubDb = {
    rpc: async (name: string, args: Row) => {
      calls.push({ name, args });
      const data = { slack_install_for: { workspace_id: "second", sealed: sealToken("xoxb-1") }, slack_install_token: { workspace_id: "first", sealed: sealToken("xoxb-1") }, slack_member: "u2", slack_caller: { user_id: "u2" } }[name];
      return { data: data ?? null, error: null };
    },
  };
  const real = globalThis.fetch;
  globalThis.fetch = (async () => Response.json({ ok: true, user: { profile: { email: "rep@acme.com" } } })) as typeof fetch;
  try {
    const body = new URLSearchParams({ payload: JSON.stringify({ type: "block_actions", team: { id: "T1" }, user: { id: "U1" }, actions: [{ action_id: "sla_done", value: lead }] }) }).toString();
    const at = String(Math.floor(Date.now() / 1000));
    const signature = `v0=${createHmac("sha256", "shh").update(`v0:${at}:${body}`).digest("hex")}`;
    await POST(new Request("https://app.test/api/slack/actions", { method: "POST", headers: { "x-slack-request-timestamp": at, "x-slack-signature": signature }, body }));
    await settled();
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(calls.find((c) => c.name === "router_sla_mark")?.args, { p_ws: "second", p_contact: lead, p_user: "u2" });
});

test("a domain someone else added and never pointed here gives way after a day, and no other does", async () => {
  const { addDomain } = await import("../src/lib/domains/server.ts");
  const add = async (other: { status: string; dns_ok: boolean; hours: number }) => {
    let rows: Row[] = [{ workspace_id: "other", hostname: "go.acme.com", status: other.status, dns_ok: other.dns_ok, created_at: new Date(Date.now() - other.hours * 3_600_000).toISOString() }];
    const db = {
      from: () => ({
        insert: (r: Row) => ({ select: () => ({ single: async () => (rows.some((x) => x.hostname === r.hostname) ? { data: null, error: { code: "23505" } } : (rows.push(r), { data: r, error: null })) }) }),
        delete: () => {
          const f: ((r: Row) => boolean)[] = [];
          const q = {
            eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q),
            lt: (k: string, v: string) => (f.push((r) => String(r[k]) < v), q),
            select: async () => {
              const gone = rows.filter((r) => f.every((x) => x(r)));
              rows = rows.filter((r) => !gone.includes(r));
              return { data: gone, error: null };
            },
          };
          return q;
        },
      }),
    };
    const r = await addDomain(db as never, "mine", "go.acme.com", "hostname");
    return r.error ? r.error.code : rows.map((x) => x.workspace_id).join();
  };
  assert.equal(await add({ status: "pending", dns_ok: false, hours: 25 }), "mine");
  assert.equal(await add({ status: "pending", dns_ok: false, hours: 2 }), "23505");
  assert.equal(await add({ status: "pending", dns_ok: true, hours: 48 }), "23505");
  assert.equal(await add({ status: "active", dns_ok: true, hours: 900 }), "23505");
  assert.equal(await add({ status: "failed", dns_ok: false, hours: 900 }), "23505");
});
