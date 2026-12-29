// Visit tracking (227): what counts as a page view, where it came from, the company behind the address, and what the
// server writes. A wrong company or a page from another site costs more than a missing one, so these check the
// filters as hard as the happy path. MoltSets and the database are fakes; nothing leaves this machine.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { embedScript } from "../src/lib/forms/render.ts";
import { NAV, resolveRoute } from "../src/lib/nav.ts";
import { visitsFrom } from "../src/lib/visitors/feed.ts";
import {
  cleanPath,
  hostOf,
  isBot,
  isCompanyDomain,
  isSiteKey,
  Limiter,
  nameFromDomain,
  publicIp,
  sourceOf,
} from "../src/lib/visitors/track.ts";
import {
  forgetSites,
  ipHash,
  ipToCompany,
  recordFill,
  recordTime,
  recordView,
} from "../src/lib/visitors/trackServer.ts";

const KEY = "0123456789abcdef0123456789abcdef";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, such as Gecko) Chrome/131.0 Safari/537.36";
const NOW = Date.parse("2026-12-20T12:00:00Z");

test("Identity opens on Visitors, with Accounts beside it, from its one sidebar item", () => {
  assert.deepEqual(resolveRoute("identity", ""), { route: "identity", id: "" });
  assert.deepEqual(resolveRoute("identity", "accounts"), { route: "identity", id: "accounts" });
  assert.deepEqual(resolveRoute("identity", "nothing"), { route: "identity", id: "" });
  // Its old name.
  assert.deepEqual(resolveRoute("visitors", ""), { route: "identity", id: "" });
  assert.equal(NAV.filter((n) => n.route === "identity").length, 1);
});

test("a page's path keeps no query, hash or email", () => {
  assert.equal(cleanPath("/pricing?email=a@b.com#top"), "/pricing");
  assert.equal(cleanPath("https://acme.com/docs//start/"), "/docs/start");
  assert.equal(cleanPath("/"), "/");
  assert.equal(cleanPath("/u/jane@acme.com"), null);
  assert.equal(cleanPath("pricing"), null);
  assert.equal(cleanPath(42), null);
  assert.equal(cleanPath(`/${"a".repeat(400)}`)!.length, 200);
});

test("an email in a path is never kept however it's encoded, and a token is masked", () => {
  for (const p of ["/u/jane%40acme.com", "/u/jane%2540acme.com/edit", "/u/100%/jane%40acme.com"]) assert.equal(cleanPath(p), null, p);
  assert.equal(cleanPath("/reset/9f86d081884c7d659a2feaa0c55ad015"), "/reset/…");
  assert.equal(cleanPath("/verify/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJqYW5lIn0.dBjftJeZ4CVP"), "/verify/…");
  assert.equal(cleanPath("/invite/kT9xQ2mZ7pLr4WvB8nYc/join"), "/invite/…/join");
  assert.equal(cleanPath("/o/3f2504e0-4f89-41d3-9a0c-0305e82c3301"), "/o/…");
  assert.equal(cleanPath("/a%3Femail=x"), "/a", "an encoded query is still a query");
  for (const p of ["/blog/how-to-choose-a-crm-in-2026", "/docs/v2/getting-started", "/integrations/internationalization", "/de/preise/größe", "/2026/12/29/launch", "/100%-free"]) assert.equal(cleanPath(p), p);
});

test("bots, scripts and missing browsers don't count", () => {
  assert.equal(isBot(CHROME), false);
  for (const ua of ["", null, "curl/8.4", "Mozilla/5.0 (compatible; Googlebot/2.1)", "Slackbot-LinkExpanding 1.0", "python-requests/2.31"])
    assert.equal(isBot(ua), true, String(ua));
});

test("only public IPv4 addresses are looked up", () => {
  assert.equal(publicIp("8.8.8.8"), "8.8.8.8");
  for (const ip of ["10.0.0.1", "192.168.1.4", "172.20.0.1", "127.0.0.1", "100.64.0.1", "::1", "999.1.1.1", ""])
    assert.equal(publicIp(ip), null, ip);
});

test("clouds, internet providers and the site itself are never a visiting company", () => {
  assert.equal(isCompanyDomain("northwind.io", "acme.com"), true);
  for (const d of ["comcast.net", "ec2.amazonaws.com", "vodafone.co.uk", "acme.com", "eu.acme.com", "", "localhost"])
    assert.equal(isCompanyDomain(d, "acme.com"), false, d);
  assert.equal(nameFromDomain("northwind-labs.io"), "Northwind Labs");
});

test("a visit's source: paid clicks and email tags first, then the site it came from", () => {
  const s = (referrer: string | null, extra: Partial<Parameters<typeof sourceOf>[0]> = {}) =>
    sourceOf({ referrer, site: "acme.com", ...extra });
  assert.equal(s(hostOf("https://www.google.com/search?q=x")), "Search");
  assert.equal(s("chatgpt.com"), "AI");
  assert.equal(s("perplexity.ai"), "AI");
  assert.equal(s("lnkd.in"), "LinkedIn");
  assert.equal(s("news.ycombinator.com"), "Social");
  assert.equal(s("blog.partner.io"), "Referral");
  assert.equal(s(null), "Direct");
  assert.equal(s("docs.acme.com"), "Direct");
  assert.equal(s("google.com", { paid: true }), "Ads");
  assert.equal(s(null, { utmMedium: "email" }), "Email");
  assert.equal(s(null, { utmSource: "linkedin" }), "LinkedIn");
  assert.equal(hostOf("not a url"), null);
});

test("site keys are 32 hex characters, and the limiter holds its window", () => {
  assert.equal(isSiteKey(KEY), true);
  assert.equal(isSiteKey("acme.com"), false);
  const l = new Limiter(2);
  assert.equal(l.take("a", 0), true);
  assert.equal(l.take("a", 1), true);
  assert.equal(l.take("a", 2), false);
  assert.equal(l.take("a", 60_000), true);
});

// MoltSets ---------------------------------------------------------------------------------------------------------

type Reply = { status: number; body: unknown } | Error;
function moltsets(...replies: Reply[]) {
  const calls: { url: string; auth: string; body: unknown }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: String((init.headers as Record<string, string>).Authorization), body: JSON.parse(String(init.body)) });
    const r = replies.shift() ?? { status: 500, body: {} };
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as unknown as typeof fetch;
  return { f, calls };
}
const noWait = async () => {};

test("IP to company: biggest share first, sent the way MoltSets asks", async () => {
  const { f, calls } = moltsets({
    status: 200,
    body: { status: "ok", results: { companies: [{ domain: "https://www.small.co/", percentage: 0.2 }, { domain: "northwind.io", percentage: 0.8, name: "Northwind" }] } },
  });
  const list = await ipToCompany("8.8.8.8", " k ", f, noWait);
  assert.deepEqual(list, [
    { domain: "northwind.io", name: "Northwind", share: 0.8 },
    { domain: "small.co", name: null, share: 0.2 },
  ]);
  assert.equal(calls[0]!.url, "https://api.moltsets.com/api/v1/tools/ip_to_company");
  assert.equal(calls[0]!.auth, "Bearer k");
  assert.deepEqual(calls[0]!.body, { ip_address: "8.8.8.8" });
});

test("IP to company: a miss is empty, hiccups are tried again, and fair use isn't", async () => {
  assert.deepEqual(await ipToCompany("8.8.8.8", "k", moltsets({ status: 200, body: { status: "not_found", results: null } }).f, noWait), []);
  const flaky = moltsets(new Error("socket hang up"), { status: 503, body: {} }, { status: 200, body: { status: "ok", results: { companies: [{ domain: "a.io", percentage: 1 }] } } });
  assert.equal((await ipToCompany("8.8.8.8", "k", flaky.f, noWait))[0]!.domain, "a.io");
  assert.equal(flaky.calls.length, 3);
  const limited = moltsets({ status: 429, body: { error: { code: "fair_use_limit_exceeded" } } });
  await assert.rejects(ipToCompany("8.8.8.8", "k", limited.f, noWait), /429/);
  assert.equal(limited.calls.length, 1);
  const down = moltsets({ status: 502, body: {} }, { status: 502, body: {} }, { status: 502, body: {} });
  await assert.rejects(ipToCompany("8.8.8.8", "k", down.f, noWait), /502/);
});

// The server -------------------------------------------------------------------------------------------------------

type Cache = { domain: string | null; name: string | null; checked_at: string };
function fakeDb(o: { cache?: Cache; capped?: boolean; down?: boolean; today?: boolean } = {}) {
  const rpcs: { name: string; args: Record<string, unknown> }[] = [];
  const none = { select: () => none, eq: () => none, maybeSingle: async () => ({ data: o.today ? { id: "v" } : null, error: null }) };
  const db = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcs.push({ name, args });
      if (o.down && name === "site_visit_add") return { data: null, error: { message: "db down" } };
      if (name === "visitor_site_of")
        return { data: args.p_key === KEY ? { id: "s1", workspace_id: "w1", domain: "acme.com" } : null, error: null };
      if (name === "site_lookup_take") return { data: !o.capped, error: null };
      if (name === "site_visit_link") return { data: true, error: null };
      return { data: null, error: null };
    },
    from: (table: string) => table === "site_visits" ? none : ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: o.cache ?? null, error: null }) }) }),
    }),
  } as unknown as SupabaseClient;
  return { db, rpcs, added: () => rpcs.find((r) => r.name === "site_visit_add")?.args };
}
const view = (extra: Partial<Parameters<typeof recordView>[1]> = {}) => ({
  key: KEY,
  host: "www.acme.com",
  ip: "8.8.8.8",
  ua: CHROME,
  path: "/pricing",
  referrer: "google.com",
  utmSource: null,
  utmMedium: null,
  paid: false,
  country: "US",
  city: null,
  ...extra,
});
const found = (domain: string, share = 0.9) => async () => [{ domain, name: null, share }];

test("a page view on the site is kept with its company, looked up once and remembered", async () => {
  forgetSites();
  const d = fakeDb();
  assert.equal(await recordView(d.db, view(), { lookup: found("northwind.io"), moltsetsKey: "k", now: NOW, secret: "s" }), "recorded");
  const a = d.added()!;
  assert.equal(a.p_company_domain, "northwind.io");
  assert.equal(a.p_company_name, "Northwind");
  assert.equal(a.p_source, "Search");
  assert.equal(a.p_host, "www.acme.com");
  assert.match(String(a.p_visitor), /^[0-9a-f]{32}$/);
  const remembered = d.rpcs.find((r) => r.name === "site_ip_remember")!.args;
  assert.equal(remembered.p_hash, ipHash("8.8.8.8", "s"));
  assert.ok(!JSON.stringify(d.rpcs).includes("8.8.8.8"), "the address itself is never sent to the database");
});

test("the same visitor is one hash all day, and another browser is another", async () => {
  forgetSites();
  const hashOf = async (ua: string, now: number) => {
    const d = fakeDb();
    await recordView(d.db, view({ ua }), { moltsetsKey: null, now, secret: "s" });
    return d.added()!.p_visitor;
  };
  assert.equal(await hashOf(CHROME, NOW), await hashOf(CHROME, NOW + 3_600_000));
  assert.notEqual(await hashOf(CHROME, NOW), await hashOf(`${CHROME} Edg/131`, NOW));
  assert.notEqual(await hashOf(CHROME, NOW), await hashOf(CHROME, NOW + 86_400_000));
});

test("a page from another site, or a made-up key, writes nothing", async () => {
  forgetSites();
  for (const host of ["evilacme.com", "acme.com.evil.io", null]) {
    const d = fakeDb();
    assert.equal(await recordView(d.db, view({ host }), { moltsetsKey: "k", lookup: found("x.io"), now: NOW }), "wrong_host");
    assert.equal(d.added(), undefined);
  }
  const d = fakeDb();
  assert.equal(await recordView(d.db, view({ key: "f".repeat(32) }), { now: NOW }), "no_key");
  assert.equal(await recordView(d.db, view({ key: "acme.com" }), { now: NOW }), "no_key");
  assert.equal(d.added(), undefined);
});

test("no clear company, no key, past the cap or a failed lookup: the visit is kept with no company", async () => {
  const cases: [string, Parameters<typeof fakeDb>[0], Parameters<typeof recordView>[2]][] = [
    ["shared network", {}, { lookup: found("northwind.io", 0.4), moltsetsKey: "k" }],
    ["internet provider", {}, { lookup: found("comcast.net"), moltsetsKey: "k" }],
    ["own company", {}, { lookup: found("acme.com"), moltsetsKey: "k" }],
    ["no MoltSets key", {}, { lookup: found("northwind.io"), moltsetsKey: null }],
    ["month used up", { capped: true }, { lookup: found("northwind.io"), moltsetsKey: "k" }],
    ["lookup fails", {}, { lookup: async () => { throw new Error("MoltSets 429"); }, moltsetsKey: "k" }],
  ];
  for (const [what, db, deps] of cases) {
    forgetSites();
    const d = fakeDb(db);
    assert.equal(await recordView(d.db, view(), { ...deps, now: NOW }), "recorded", what);
    assert.equal(d.added()!.p_company_domain, null, what);
  }
});

test("a lookup that fails is given back, and no more are made for a minute", async () => {
  forgetSites();
  let asked = 0;
  const lookup = async () => {
    asked++;
    throw new Error("MoltSets 503");
  };
  const d = fakeDb();
  for (const at of [0, 1_000, 59_000]) await recordView(d.db, view(), { lookup, moltsetsKey: "k", now: NOW + at });
  const calls = (name: string) => d.rpcs.filter((r) => r.name === name).length;
  assert.deepEqual([asked, calls("site_lookup_take"), calls("site_lookup_give"), calls("site_visit_add")], [1, 1, 1, 3]);
  await recordView(d.db, view(), { lookup, moltsetsKey: "k", now: NOW + 61_000 });
  assert.equal(asked, 2);
  forgetSites();
});

test("time and a fill just past midnight UTC go to the visit that began before it", async () => {
  const midnight = Date.parse("2026-12-21T00:00:00Z");
  const seen = { key: KEY, host: "acme.com", ip: "8.8.8.8", ua: CHROME };
  const submission = "5b000000-0000-0000-0000-0000000000a7";
  const hashes = async (now: number, today = false) => {
    forgetSites();
    const d = fakeDb({ today });
    await recordView(d.db, view(), { moltsetsKey: null, now, secret: "s" });
    await recordTime(d.db, { ...seen, ms: 1000 }, { now, secret: "s" });
    await recordFill(d.db, { ...seen, submission }, { now, secret: "s" });
    return ["site_visit_add", "site_visit_time", "site_visit_link"].map((n) => d.rpcs.find((r) => r.name === n)!.args.p_visitor);
  };
  const [before] = await hashes(midnight - 60_000);
  const [added, time, fill] = await hashes(midnight + 60_000);
  assert.notEqual(added, before);
  assert.deepEqual([time, fill], [before, before]);
  assert.equal(new Set(await hashes(midnight + 60_000, true)).size, 1, "a visit already begun today takes them");
  assert.equal(new Set(await hashes(midnight + 31 * 60_000)).size, 1);
});

test("a fresh cache answer is free; a stale one asks again", async () => {
  forgetSites();
  let asked = 0;
  const lookup = async () => (asked++, [{ domain: "brightline.co", name: "Brightline", share: 1 }]);
  const fresh = fakeDb({ cache: { domain: "northwind.io", name: "Northwind", checked_at: new Date(NOW - 86_400_000).toISOString() } });
  await recordView(fresh.db, view(), { lookup, moltsetsKey: "k", now: NOW });
  assert.equal(asked, 0);
  assert.equal(fresh.added()!.p_company_name, "Northwind");
  assert.ok(!fresh.rpcs.some((r) => r.name === "site_lookup_take"));
  const stale = fakeDb({ cache: { domain: null, name: null, checked_at: new Date(NOW - 31 * 86_400_000).toISOString() } });
  await recordView(stale.db, view(), { lookup, moltsetsKey: "k", now: NOW });
  assert.equal(asked, 1);
  assert.equal(stale.added()!.p_company_name, "Brightline");
});

test("a database that's down throws for the log; time and submissions go to their own calls", async () => {
  forgetSites();
  await assert.rejects(recordView(fakeDb({ down: true }).db, view(), { moltsetsKey: null, now: NOW }), /db down/);
  const d = fakeDb();
  assert.equal(await recordTime(d.db, { key: KEY, host: "acme.com", ip: "8.8.8.8", ua: CHROME, ms: 4200 }, { now: NOW }), true);
  assert.equal(d.rpcs.find((r) => r.name === "site_visit_time")!.args.p_ms, 4200);
  assert.equal(await recordTime(d.db, { key: KEY, host: "acme.com", ip: "8.8.8.8", ua: CHROME, ms: Number.NaN }, { now: NOW }), false);
  assert.equal(await recordFill(d.db, { key: KEY, host: "acme.com", ip: "8.8.8.8", ua: CHROME, submission: "5b000000-0000-0000-0000-0000000000a7" }, { now: NOW }), true);
  assert.equal(await recordFill(d.db, { key: KEY, host: "other.com", ip: "8.8.8.8", ua: CHROME, submission: "5b000000-0000-0000-0000-0000000000a7" }, { now: NOW }), false);
  assert.equal(await recordFill(d.db, { key: KEY, host: "acme.com", ip: "8.8.8.8", ua: CHROME, submission: "x" }, { now: NOW }), false);
});

// The feed and the tag -----------------------------------------------------------------------------------------------

test("the feed's rows read into visits, newest first, and bad rows are left out", () => {
  const v = visitsFrom([
    { id: "a", first_seen: "2026-12-20T10:00:00Z", last_seen: "2026-12-20T10:05:00Z", site: "acme.com", source: "AI", pages: [{ p: "/", t: 1 }, { p: 7 }], active_ms: 61_400, company_domain: null },
    { id: "b", first_seen: "2026-12-20T11:00:00Z", last_seen: "2026-12-20T11:00:00Z", source: "Nope", pages: [], company_domain: "northwind.io", company_name: "Northwind", contact: { email: "jane@northwind.io", name: null, form: "Book a demo", at: "2026-12-20T11:01:00Z" } },
    { id: "", first_seen: "2026-12-20T11:00:00Z" },
    "junk",
  ]);
  assert.deepEqual(v.map((x) => x.id), ["b", "a"]);
  assert.equal(v[0]!.source, "Direct");
  assert.equal(v[0]!.contact!.name, "jane");
  assert.equal(v[0]!.company!.name, "Northwind");
  assert.deepEqual(v[0]!.pages.map((p) => p.path), ["/"]);
  assert.equal(v[1]!.active, 61);
  assert.equal(v[1]!.company, null);
  assert.deepEqual(visitsFrom(null), []);
});

test("the tag is valid JavaScript and sends to /api/visits only with a site key", () => {
  const js = embedScript("https://app.tryclaritia.com");
  assert.doesNotThrow(() => new Function(js));
  assert.ok(js.includes('"/api/visits/"'));
  assert.ok(js.includes("globalPrivacyControl"));
  assert.ok(js.includes('k:"fill"'));
  assert.ok(js.includes("/^[0-9a-f]{32}$/"));
});
