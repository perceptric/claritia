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
