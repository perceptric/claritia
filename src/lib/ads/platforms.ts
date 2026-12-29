// Each ad platform's calls, made through a connection's context (src/lib/sources/ctx.ts): retries on 429 and 5xx,
// the token refreshed on a 401. The ads_sync and ads_audience_sync jobs (worker-intel/jobs/ads.ts) use these.
// Making a remote audience is the one call that isn't safe to repeat, so it goes once (no retries) and a job looks
// for the audience it made, by the tag in its name or LinkedIn's source id, before it makes one.

import { AuthError, type Ctx } from "../sources/types.ts";
import * as G from "./google.ts";
import * as L from "./linkedin.ts";
import * as M from "./meta.ts";
import { windowPieces } from "./numbers.ts";
import { audienceTag, NEEDS, tooMany, type AdAccount, type AdPlatform, type StatRow, type Window } from "./types.ts";

export type Sleep = (ms: number) => Promise<void>;

export type AdsPlatform = {
  /** Hashed emails one call sends. */
  batch: number;
  /** Missing permissions that stop reading the numbers, and ones that stop sending audiences. */
  readNeeds: readonly string[];
  audienceNeeds: readonly string[];
  /** The permissions the sign-in lacks, as the platform names them. */
  missing(ctx: Ctx): Promise<string[]>;
  accounts(ctx: Ctx): Promise<AdAccount[]>;
  stats(ctx: Ctx, account: AdAccount, w: Window): Promise<StatRow[]>;
  findAudience(ctx: Ctx, account: AdAccount, audienceId: string): Promise<string | null>;
  createAudience(ctx: Ctx, account: AdAccount, audienceId: string, name: string, sleep: Sleep): Promise<string>;
  send(ctx: Ctx, account: AdAccount, remote: string, hashes: readonly string[]): Promise<void>;
};

/** Most pages one listing reads. A listing longer than that is an error, so a list cut short never replaces a full one. */
const MAX_PAGES = 200;
/** The most customers a Google sign-in's accounts are read from. */
const MAX_GOOGLE_TOP = 50;
/** A report or a batch of 10,000 people can take a while. */
const LONG_CALL_MS = 60_000;
const SERVER_ERROR = 500;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const SIGNED_OUT: ReadonlySet<number> = new Set([UNAUTHORIZED, FORBIDDEN]);
const ERROR_CHARS = 300;

/** A refusal about one account (closed, no access to it) skips it; anything else (the platform down) stops the run. */
export function refusedOnly(e: unknown): string {
  const status = (e as { status?: unknown } | null)?.status;
  const refused = e instanceof AuthError || (typeof status === "number" && status < SERVER_ERROR);
  if (!refused) throw e;
  return e instanceof Error ? e.message : "The platform rejected this account.";
}

async function allPages<T>(first: string, read: (url: string) => Promise<{ items: T[]; next: string | null }>): Promise<T[]> {
  const step = async (url: string, left: number, acc: T[]): Promise<T[]> => {
    if (left <= 0) throw tooMany("Too many pages to read at once.");
    const page = await read(url);
    const all = acc.concat(page.items);
    return page.next ? step(page.next, left - 1, all) : all;
  };
  return step(first, MAX_PAGES, []);
}

function errorText(body: unknown): string | null {
  if (typeof body === "string") return body.trim().slice(0, ERROR_CHARS) || null;
  const b = (body ?? {}) as { message?: unknown; error?: { message?: unknown } | string };
  const inner = typeof b.error === "object" ? b.error?.message : b.error;
  const text = typeof inner === "string" ? inner : b.message;
  return typeof text === "string" && text ? text.slice(0, ERROR_CHARS) : null;
}

/** One call with no retries, for what isn't safe to send twice. A failure goes up; the next run looks before it makes. */
async function once(ctx: Ctx, url: string, init: RequestInit & { auth?: boolean }): Promise<{ body: unknown; headers: Headers }> {
  if (!ctx.raw) throw new Error("This connection can't create audiences.");
  const res = await ctx.raw(url, init);
  const text = await res.text();
  const body = parseJson(text);
  if (SIGNED_OUT.has(res.status)) throw new AuthError(errorText(body) ?? "Sign in again. The platform rejected the connection.");
  if (!res.ok) throw Object.assign(new Error(errorText(body) ?? `The platform answered ${res.status}.`), { status: res.status });
  return { body, headers: res.headers };
}

function parseJson(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

/** The scopes an OAuth sign-in was granted (kept from the token answer), or null when the sign-in didn't say. */
function scopesOf(ctx: Ctx): Set<string> | null {
  const raw = ctx.creds.type === "oauth" ? ctx.creds.extra?.scope : undefined;
  return raw ? new Set(raw.replaceAll(",", " ").split(" ").filter(Boolean)) : null;
}

const developerToken = () => process.env.GOOGLE_ADS_DEVELOPER_TOKEN?.trim() ?? "";

const gaql = (ctx: Ctx, customer: string, login: string | null, query: string) =>
  ctx.api<unknown>(G.googleSearchUrl(customer), { method: "POST", headers: G.googleHeaders(login, developerToken()), body: JSON.stringify({ query }), timeoutMs: LONG_CALL_MS });

const google: AdsPlatform = {
  batch: G.GOOGLE_BATCH,
  readNeeds: NEEDS.google_ads.read,
  audienceNeeds: NEEDS.google_ads.audience,
  async missing(ctx) {
    const s = scopesOf(ctx);
    // Signed in before audiences: the sign-in asked for reports only.
    if (!s) return ["datamanager"];
    return [...(s.has(G.ADWORDS_SCOPE) ? [] : ["adwords"]), ...(s.has(G.DATA_MANAGER_SCOPE) ? [] : ["datamanager"])];
  },
  async accounts(ctx) {
    const top = G.parseGoogleTop(await ctx.api(G.GOOGLE_TOP_URL, { headers: G.googleHeaders(null, developerToken()) })).slice(0, MAX_GOOGLE_TOP);
    const found = await top.reduce(async (prev, id) => {
      const acc = await prev;
      try {
        return acc.concat(G.parseGoogleClients(await gaql(ctx, id, id, G.GOOGLE_CLIENTS_QUERY), id));
      } catch (e) {
        refusedOnly(e);
        return acc;
      }
    }, Promise.resolve([] as AdAccount[]));
    return [...new Map(found.map((a) => [a.id, a])).values()];
  },
  async stats(ctx, account, w) {
    return G.parseGoogleStats(await gaql(ctx, account.id, account.login ?? account.id, G.googleStatsQuery(w)));
  },
  async findAudience(ctx, account, audienceId) {
    const tag = audienceTag(audienceId);
    return G.parseGoogleListFind(await gaql(ctx, account.id, account.login ?? account.id, G.googleListQuery(tag)), tag);
  },
  async createAudience(ctx, account, _audienceId, name) {
    const r = await once(ctx, G.googleListUrl(account.id), {
      method: "POST",
      headers: { ...G.dataManagerHeaders(account.login), "content-type": "application/json" },
      body: JSON.stringify(G.googleListBody(name)),
    });
    const id = G.parseGoogleList(r.body);
    if (!id) throw new Error("Google didn't return the new list.");
    return id;
  },
  async send(ctx, account, remote, hashes) {
    await ctx.api(G.GOOGLE_INGEST_URL, { method: "POST", body: JSON.stringify(G.googleIngestBody(account.id, account.login, remote, hashes)), timeoutMs: LONG_CALL_MS });
  },
};

/** Meta's token (kept as access_token by the sign-in, or a key pasted before); it rides in the address (auth: false). */
const metaToken = (ctx: Ctx) => ctx.secret("access_token");

const meta: AdsPlatform = {
  batch: M.META_BATCH,
  readNeeds: NEEDS.meta_ads.read,
  audienceNeeds: NEEDS.meta_ads.audience,
  async missing(ctx) {
    try {
      return M.metaMissing(M.parseMetaPermissions(await ctx.api(M.metaPermissionsUrl(metaToken(ctx)), { auth: false })));
    } catch (e) {
      // A token Meta turned down goes up; when Meta can't list the permissions, the calls themselves say.
      if (e instanceof AuthError) throw e;
      return [];
    }
  },
  accounts: (ctx) => allPages(M.metaAccountsUrl(metaToken(ctx)), async (url) => M.parseMetaAccounts(await ctx.api(url, { auth: false }))),
  stats: (ctx, account, w) => allPages(M.metaInsightsUrl(account.id, w, metaToken(ctx)), async (url) => M.parseMetaInsights(await ctx.api(url, { auth: false, timeoutMs: LONG_CALL_MS }))),
  async findAudience(ctx, account, audienceId) {
    const tag = audienceTag(audienceId);
    const step = async (url: string | null, left: number): Promise<string | null> => {
      if (!url || left <= 0) return null;
      const page = M.parseMetaAudiences(await ctx.api(url, { auth: false }), tag);
      return page.found ?? step(page.next, left - 1);
    };
    return step(M.metaAudiencesUrl(account.id, metaToken(ctx)), MAX_PAGES);
  },
  async createAudience(ctx, account, _audienceId, name) {
    const r = await once(ctx, M.metaCreateUrl(account.id, metaToken(ctx)), { method: "POST", auth: false, body: M.metaCreateBody(name) });
    const id = M.parseMetaId(r.body);
    if (!id) throw new Error("Meta didn't return the new audience.");
    return id;
  },
  async send(ctx, _account, remote, hashes) {
    await ctx.api(M.metaUsersUrl(remote, metaToken(ctx)), { method: "POST", auth: false, body: M.metaUsersBody(hashes), timeoutMs: LONG_CALL_MS });
  },
};

const li = (more?: Record<string, string>) => ({ headers: L.linkedinHeaders(more) });

const linkedin: AdsPlatform = {
  batch: L.LINKEDIN_BATCH,
  readNeeds: NEEDS.linkedin_ads.read,
  audienceNeeds: NEEDS.linkedin_ads.audience,
  async missing(ctx) {
    const s = scopesOf(ctx);
    return s ? [...NEEDS.linkedin_ads.read, ...NEEDS.linkedin_ads.audience].filter((x) => !s.has(x)) : [];
  },
  accounts: (ctx) =>
    allPages(L.linkedinAccountsUrl(null), async (url) => {
      const p = L.parseLinkedinAccounts(await ctx.api(url, li()));
      return { items: p.items, next: p.next ? L.linkedinAccountsUrl(p.next) : null };
    }),
  async stats(ctx, account, w) {
    const names = new Map(
      await allPages(L.linkedinCampaignsUrl(account.id, null), async (url) => {
        const p = L.parseLinkedinCampaigns(await ctx.api(url, li()));
        return { items: p.items, next: p.next ? L.linkedinCampaignsUrl(account.id, p.next) : null };
      }),
    );
    const read = async (piece: Window): Promise<StatRow[]> => {
      const answer = await ctx.api(L.linkedinStatsUrl(account.id, piece), { ...li(), timeoutMs: LONG_CALL_MS });
      if (L.linkedinCount(answer) < L.LINKEDIN_ROW_CAP) return L.parseLinkedinStats(answer, names);
      // A full answer may be cut short; saving it would drop real days, so it's read again in halves.
      const days = windowPieces(piece, 1).length;
      if (days < 2) throw tooMany("LinkedIn has too many rows for this account to read at once.");
      return each(windowPieces(piece, Math.ceil(days / 2)));
    };
    const each = (pieces: Window[]) => pieces.reduce(async (prev, p) => (await prev).concat(await read(p)), Promise.resolve([] as StatRow[]));
    return each(windowPieces(w, L.LINKEDIN_PIECE_DAYS));
  },
  async findAudience(ctx, account, audienceId) {
    return L.parseLinkedinSegmentFind(await ctx.api(L.linkedinSegmentFindUrl(account.id, audienceId), li()), audienceId);
  },
  async createAudience(ctx, account, audienceId, name, sleep) {
    const r = await once(ctx, L.LINKEDIN_SEGMENTS_URL, {
      method: "POST",
      headers: { ...L.linkedinHeaders(), "content-type": "application/json" },
      body: JSON.stringify(L.linkedinSegmentBody(account.id, audienceId, name)),
    });
    const id = L.parseLinkedinSegmentId(r.headers.get("x-restli-id"));
    if (!id) throw new Error("LinkedIn didn't return the new audience.");
    await sleep(L.LINKEDIN_SEGMENT_WAIT_MS);
    return id;
  },
  async send(ctx, _account, remote, hashes) {
    await ctx.api(L.linkedinUsersUrl(remote), { ...li({ "X-RestLi-Method": "BATCH_CREATE" }), method: "POST", body: JSON.stringify(L.linkedinUsersBody(hashes)), timeoutMs: LONG_CALL_MS });
  },
};

export const PLATFORMS: Record<AdPlatform, AdsPlatform> = { google_ads: google, meta_ads: meta, linkedin_ads: linkedin };
