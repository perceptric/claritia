// Each ad platform's requests and answers (src/lib/ads/google.ts, meta.ts, linkedin.ts), read from saved answers in the
// shape each API sends (tests/fixtures/ads), and the calls they make through a connection's context
// (src/lib/ads/platforms.ts): a refused account is skipped while an outage stops the run, making an audience is sent
// once, and a LinkedIn answer at its row cap is never saved as if it were whole.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as G from "../src/lib/ads/google.ts";
import * as L from "../src/lib/ads/linkedin.ts";
import * as M from "../src/lib/ads/meta.ts";
import { PLATFORMS } from "../src/lib/ads/platforms.ts";
import type { StatRow } from "../src/lib/ads/types.ts";
import { makeCtx } from "../src/lib/sources/ctx.ts";
import type { Creds, SourceRow } from "../src/lib/sources/types.ts";

const saved = <T = unknown>(name: string): T => JSON.parse(readFileSync(new URL(`./fixtures/ads/${name}.json`, import.meta.url), "utf8")) as T;

const GOOGLE_STATS = saved("google-stats");
const GOOGLE_CLIENTS = saved("google-clients");
const META_INSIGHTS = saved<{ data: unknown[]; paging: { next: string } }>("meta-insights");
const META_ACCOUNTS = saved("meta-accounts");
const LINKEDIN_STATS = saved<{ elements: unknown[] }>("linkedin-stats");
const LINKEDIN_ACCOUNTS = saved("linkedin-accounts");
const EXPECTED = saved<Record<"google" | "meta" | "linkedin", StatRow[]>>("expected");

const WINDOW = { from: "2026-11-16", to: "2026-12-15" };
const LONG_WINDOW = { from: "2026-09-17", to: "2026-12-15" };
const TAG = "Claritia 7f3a9c2e";
const AUDIENCE = "7f3a9c2e-1b4d-4e8f-9a0b-c1d2e3f4a5b6";
/** A SHA-256 in hex. */
const HEX_CHARS = 64;
const HASH_A = "a".repeat(HEX_CHARS);
const HASH_B = "b".repeat(HEX_CHARS);
const FAR = Date.parse("2030-01-01T00:00:00Z");
const OK = 200;
const CREATED = 201;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const SERVER_DOWN = 500;
/** The context's tries for a 5xx: the first and three more. */
const TRIES_5XX = 4;
const PIECES_90_DAYS = 3;
const SEGMENT_WAIT_MS = 5_000;

test("Google: the accounts under each customer, and each campaign's day from searchStream", () => {
  assert.deepEqual(G.parseGoogleTop({ resourceNames: ["customers/999", "customers/1234567890", "nonsense"] }), ["999", "1234567890"]);
  assert.deepEqual(G.parseGoogleClients(GOOGLE_CLIENTS, "999"), [{ id: "1234567890", name: "Acme", currency: "USD", login: "999" }]);
  assert.equal(G.parseGoogleClients(GOOGLE_CLIENTS, "1234567890")[0]?.login, null);
  assert.deepEqual(G.parseGoogleStats(GOOGLE_STATS), EXPECTED.google);
  assert.deepEqual(G.parseGoogleStats(null), []);
  assert.deepEqual(G.parseGoogleStats({ error: { message: "x" } }), []);
  assert.equal(
    G.googleStatsQuery(WINDOW),
    "SELECT campaign.id, campaign.name, segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions FROM campaign WHERE segments.date BETWEEN '2026-11-16' AND '2026-12-15'",
  );
  assert.deepEqual(G.googleHeaders("999", ""), { "login-customer-id": "999" });
  assert.deepEqual(G.googleHeaders(null, "dev"), { "developer-token": "dev" });
});

test("Google: Customer Match lists through the Data Manager API", () => {
  assert.equal(G.googleListUrl("1234567890"), "https://datamanager.googleapis.com/v1/accountTypes/GOOGLE_ADS/accounts/1234567890/userLists");
  assert.equal(G.parseGoogleList({ name: "accountTypes/GOOGLE_ADS/accounts/1234567890/userLists/456", displayName: "x" }), "456");
  assert.equal(G.parseGoogleList({ id: "789" }), "789");
  assert.equal(G.parseGoogleList({}), null);
  assert.equal(G.parseGoogleListFind([{ results: [{ userList: { id: "1", name: "Other" } }, { userList: { id: "456", name: `Leads (${TAG})` } }] }], TAG), "456");
  assert.equal(G.parseGoogleListFind([], TAG), null);
  assert.deepEqual(G.dataManagerHeaders("999"), { "login-account": "accountTypes/GOOGLE_ADS/accounts/999" });
  const body = G.googleIngestBody("1234567890", "999", "456", [HASH_A, HASH_B]);
  assert.deepEqual(body.destinations, [{ operatingAccount: { accountType: "GOOGLE_ADS", accountId: "1234567890" }, loginAccount: { accountType: "GOOGLE_ADS", accountId: "999" }, productDestinationId: "456" }]);
  assert.deepEqual(body.audienceMembers[1], { compositeData: { userData: { userIdentifiers: [{ emailAddress: HASH_B }] } } });
  assert.equal(body.encoding, "HEX");
  assert.equal(body.termsOfService.customerMatchTermsOfServiceStatus, "ACCEPTED");
  assert.ok(!("loginAccount" in (G.googleIngestBody("1", null, "2", []).destinations[0] ?? {})));
});

test("Meta: insights by campaign and day, leads from actions, pages only on Meta's own address", () => {
  const page = M.parseMetaInsights(META_INSIGHTS);
  assert.deepEqual(page.items, EXPECTED.meta);
  assert.equal(page.next, META_INSIGHTS.paging.next);
  assert.equal(M.parseMetaInsights({ data: [], paging: { next: "https://evil.example/steal" } }).next, null);
  const url = new URL(M.metaInsightsUrl("123", WINDOW, "tok"));
  assert.equal(url.pathname, "/v25.0/act_123/insights");
  assert.equal(url.searchParams.get("level"), "campaign");
  assert.equal(url.searchParams.get("time_increment"), "1");
  assert.deepEqual(JSON.parse(url.searchParams.get("time_range") ?? ""), { since: "2026-11-16", until: "2026-12-15" });
  assert.equal(url.searchParams.get("access_token"), "tok");
});

test("Meta: accounts, the token's permissions, and Custom Audience calls", () => {
  assert.deepEqual(M.parseMetaAccounts(META_ACCOUNTS), { items: [{ id: "123", name: "Acme", currency: "USD", login: null }], next: null });
  const granted = (names: string[]) => M.parseMetaPermissions({ data: [...names.map((permission) => ({ permission, status: "granted" })), { permission: "ads_management", status: "declined" }] });
  assert.deepEqual(M.metaMissing(granted(["ads_read"])), ["ads_management"]);
  assert.deepEqual(M.metaMissing(granted([])), ["ads_read", "ads_management"]);
  assert.deepEqual(M.metaMissing(new Set(["ads_management"])), []);
  assert.deepEqual(M.parseMetaAudiences({ data: [{ id: "1", name: "Other" }, { id: "2", name: `Leads (${TAG})` }] }, TAG), { found: "2", next: null });
  assert.deepEqual(JSON.parse(M.metaUsersBody([HASH_A, HASH_B]).get("payload") ?? ""), { schema: "EMAIL_SHA256", data: [HASH_A, HASH_B] });
  const create = M.metaCreateBody(`Leads (${TAG})`);
  assert.equal(create.get("subtype"), "CUSTOM");
  assert.equal(create.get("customer_file_source"), "USER_PROVIDED_ONLY");
});

test("LinkedIn: analytics by campaign and day, with names from the campaigns", () => {
  assert.deepEqual(L.parseLinkedinStats(LINKEDIN_STATS, new Map([["600111", "Decision makers"]])), EXPECTED.linkedin);
  assert.equal(
    L.linkedinStatsUrl("507404993", WINDOW),
    "https://api.linkedin.com/rest/adAnalytics?q=analytics&pivot=CAMPAIGN&timeGranularity=DAILY&dateRange=(start:(year:2026,month:11,day:16),end:(year:2026,month:12,day:15))" +
      "&accounts=List(urn%3Ali%3AsponsoredAccount%3A507404993)&fields=dateRange,pivotValues,costInLocalCurrency,impressions,clicks,externalWebsiteConversions,oneClickLeads",
  );
  assert.deepEqual(L.parseLinkedinAccounts(LINKEDIN_ACCOUNTS), { items: [{ id: "507404993", name: "Acme", currency: "USD", login: null }], next: "t2" });
  assert.equal(L.linkedinAccountsUrl("t2"), "https://api.linkedin.com/rest/adAccounts?q=search&pageSize=1000&pageToken=t2");
});

test("LinkedIn: matched audiences as DMP segments", () => {
  assert.equal(L.parseLinkedinSegmentId("urn:li:dmpSegment:123"), "123");
  assert.equal(L.parseLinkedinSegmentId("456"), "456");
  assert.equal(L.parseLinkedinSegmentId(null), null);
  assert.equal(L.parseLinkedinSegmentFind({ elements: [{ id: "9", sourceSegmentId: "other" }, { id: "123", sourceSegmentId: AUDIENCE }] }, AUDIENCE), "123");
  assert.deepEqual(L.linkedinSegmentBody("507404993", AUDIENCE, "Leads"), {
    name: "Leads",
    sourcePlatform: "PARTNER_API",
    sourceSegmentId: AUDIENCE,
    account: "urn:li:sponsoredAccount:507404993",
    type: "USER",
    destinations: [{ destination: "LINKEDIN" }],
  });
  assert.deepEqual(L.linkedinUsersBody([HASH_A]), { elements: [{ action: "ADD", userIds: [{ idType: "SHA256_EMAIL", idValue: HASH_A }] }] });
});

// Calls through a context ---------------------------------------------------------------------------------------------

type Reply = { status: number; body?: unknown; headers?: Record<string, string> };
type Seen = { url: string; method: string; body: string; headers: Headers };

/** A fake platform: each call gets the reply of the first route whose test matches its address. */
function fakeFetch(routes: [(url: string) => boolean, () => Reply][]) {
  const seen: Seen[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, method: init?.method ?? "GET", body: init?.body ? String(init.body) : "", headers: new Headers(init?.headers) });
    const route = routes.find(([match]) => match(url));
    const r = route ? route[1]() : { status: NOT_FOUND, body: { message: "no route" } };
    return new Response(r.body === undefined ? "" : JSON.stringify(r.body), { status: r.status, headers: r.headers });
  }) as typeof fetch;
  return { fetcher, seen };
}

const has = (part: string) => (url: string) => url.includes(part);
const source = (kind: string): SourceRow => ({ id: "s1", workspace_id: "w1", kind, name: kind, account: null, status: "active", settings: {}, cursors: {}, push_cursor: null });
const noSleep = async () => {};
const ctxFor = (kind: string, creds: Creds, fetcher: typeof fetch) => makeCtx({ source: source(kind), creds, fetcher, sleep: noSleep });
const oauth = (scope?: string): Creds => ({ type: "oauth", access: "tok", refresh: null, expiresAt: FAR, extra: scope ? { scope } : {} });

test("Google: a customer that turns the sign-in down is skipped; one that's down stops the run", async () => {
  const top = () => ({ status: OK, body: { resourceNames: ["customers/999", "customers/777"] } });
  const clients = () => ({ status: OK, body: GOOGLE_CLIENTS });
  const refused = fakeFetch([
    [has("customers:listAccessibleCustomers"), top],
    [has("/customers/999/"), clients],
    [has("/customers/777/"), () => ({ status: FORBIDDEN, body: { error: { message: "The customer account can't be accessed because it is not yet enabled or has been deactivated." } } })],
  ]);
  assert.deepEqual(await PLATFORMS.google_ads.accounts(ctxFor("google_ads", oauth(), refused.fetcher)), [{ id: "1234567890", name: "Acme", currency: "USD", login: "999" }]);
  assert.equal(refused.seen.find((s) => s.url.includes("/customers/999/"))?.headers.get("login-customer-id"), "999");

  const down = fakeFetch([
    [has("customers:listAccessibleCustomers"), top],
    [has("/customers/999/"), clients],
    [has("/customers/777/"), () => ({ status: SERVER_DOWN, body: { error: { message: "Internal error" } } })],
  ]);
  await assert.rejects(PLATFORMS.google_ads.accounts(ctxFor("google_ads", oauth(), down.fetcher)), (e: Error) => e.message.includes(String(SERVER_DOWN)));
  assert.equal(down.seen.filter((s) => s.url.includes("/customers/777/")).length, TRIES_5XX);
});

test("Google and LinkedIn: what a sign-in lacks, from the scopes it was granted", async () => {
  const { fetcher } = fakeFetch([]);
  assert.deepEqual(await PLATFORMS.google_ads.missing(ctxFor("google_ads", oauth(), fetcher)), ["datamanager"]);
  assert.deepEqual(await PLATFORMS.google_ads.missing(ctxFor("google_ads", oauth(`${G.ADWORDS_SCOPE} ${G.DATA_MANAGER_SCOPE} openid`), fetcher)), []);
  assert.deepEqual(await PLATFORMS.google_ads.missing(ctxFor("google_ads", oauth(G.DATA_MANAGER_SCOPE), fetcher)), ["adwords"]);
  assert.deepEqual(await PLATFORMS.linkedin_ads.missing(ctxFor("linkedin_ads", oauth("r_ads,r_ads_reporting"), fetcher)), ["rw_dmp_segments"]);
  assert.deepEqual(await PLATFORMS.linkedin_ads.missing(ctxFor("linkedin_ads", oauth(), fetcher)), []);
});

test("Meta: reads with the pasted token in the address; making an audience is sent once, even after a 500", async () => {
  const meta: Creds = { type: "key", values: { access_token: "pasted" } };
  const reads = fakeFetch([
    [has("/me/permissions"), () => ({ status: OK, body: { data: [{ permission: "ads_read", status: "granted" }] } })],
    [has("after=b"), () => ({ status: OK, body: { data: [] } })],
    [has("/insights"), () => ({ status: OK, body: META_INSIGHTS })],
  ]);
  const ctx = ctxFor("meta_ads", meta, reads.fetcher);
  assert.deepEqual(await PLATFORMS.meta_ads.missing(ctx), ["ads_management"]);
  const rows = await PLATFORMS.meta_ads.stats(ctx, { id: "123", name: "Acme", currency: "USD", login: null }, WINDOW);
  assert.deepEqual(rows, EXPECTED.meta);
  assert.ok(reads.seen.every((s) => !s.headers.has("authorization") && s.url.includes("access_token=")));

  const create = fakeFetch([[has("/customaudiences"), () => ({ status: SERVER_DOWN, body: { error: { message: "Please try again" } } })]]);
  await assert.rejects(PLATFORMS.meta_ads.createAudience(ctxFor("meta_ads", meta, create.fetcher), { id: "123", name: "", currency: null, login: null }, AUDIENCE, "Leads", noSleep), (e: Error) => e.message.includes("try again"));
  assert.equal(create.seen.length, 1);
});

test("LinkedIn: 90 days read in three pieces with campaign names; an answer at the row cap is read in halves", async () => {
  const account = { id: "507404993", name: "Acme", currency: "USD", login: null };
  const live = fakeFetch([
    [has("pageToken=p2"), () => ({ status: OK, body: { elements: [{ id: "600222", name: "Retargeting" }], metadata: {} } })],
    [has("/adCampaigns"), () => ({ status: OK, body: { elements: [{ id: "600111", name: "Decision makers" }], metadata: { nextPageToken: "p2" } } })],
    [has("/adAnalytics"), () => ({ status: OK, body: LINKEDIN_STATS })],
  ]);
  const rows = await PLATFORMS.linkedin_ads.stats(ctxFor("linkedin_ads", oauth(L.LINKEDIN_SCOPE), live.fetcher), account, LONG_WINDOW);
  const reports = live.seen.filter((s) => s.url.includes("/adAnalytics"));
  assert.equal(reports.length, PIECES_90_DAYS);
  assert.equal(rows.length, PIECES_90_DAYS * LINKEDIN_STATS.elements.length);
  assert.equal(rows[1]?.campaign_name, "Retargeting");
  assert.ok(reports.every((s) => s.headers.get("linkedin-version") === L.LINKEDIN_VERSION && s.headers.get("x-restli-protocol-version") === "2.0.0"));

  const full = { elements: Array.from({ length: L.LINKEDIN_ROW_CAP }, () => LINKEDIN_STATS.elements[0]) };
  const capped = fakeFetch([
    [has("/adCampaigns"), () => ({ status: OK, body: { elements: [] } })],
    [has("/adAnalytics"), () => ({ status: OK, body: full })],
  ]);
  await assert.rejects(PLATFORMS.linkedin_ads.stats(ctxFor("linkedin_ads", oauth(L.LINKEDIN_SCOPE), capped.fetcher), account, WINDOW), (e: Error) => e.message.includes("too many rows"));

  // Full for the whole piece, and not for half of it: read in halves, each day once.
  const asked: string[] = [];
  const halves = fakeFetch([
    [has("/adCampaigns"), () => ({ status: OK, body: { elements: [] } })],
    [has("/adAnalytics"), () => (asked.push("x"), { status: OK, body: asked.length === 1 ? full : LINKEDIN_STATS })],
  ]);
  const two = await PLATFORMS.linkedin_ads.stats(ctxFor("linkedin_ads", oauth(L.LINKEDIN_SCOPE), halves.fetcher), account, WINDOW);
  assert.deepEqual([asked.length, two.length], [3, 2 * LINKEDIN_STATS.elements.length]);
});

test("LinkedIn: a new segment's id comes from its header, then a short wait before people go up", async () => {
  const waits: number[] = [];
  const made = fakeFetch([
    [has("/dmpSegments/321/users"), () => ({ status: CREATED, body: { elements: [{ status: CREATED }] } })],
    [has("/dmpSegments"), () => ({ status: CREATED, headers: { "x-restli-id": "urn:li:dmpSegment:321" } })],
  ]);
  const ctx = ctxFor("linkedin_ads", oauth(L.LINKEDIN_SCOPE), made.fetcher);
  const account = { id: "507404993", name: "", currency: null, login: null };
  const id = await PLATFORMS.linkedin_ads.createAudience(ctx, account, AUDIENCE, `Leads (${TAG})`, async (ms) => void waits.push(ms));
  assert.equal(id, "321");
  assert.deepEqual(waits, [SEGMENT_WAIT_MS]);
  await PLATFORMS.linkedin_ads.send(ctx, account, id, [HASH_A]);
  const send = made.seen.find((s) => s.url.includes("/users"));
  assert.equal(send?.headers.get("x-restli-method"), "BATCH_CREATE");
  assert.deepEqual(JSON.parse(send?.body ?? ""), L.linkedinUsersBody([HASH_A]));
});
