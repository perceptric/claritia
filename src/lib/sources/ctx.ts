// What a connector gets to talk to its tool: JSON calls with retries, one call at a time with a gap between
// calls (half the tool's limit), a token refreshed before it expires and once more on a 401, and a stop when
// the job loses its lease. A Composio connection (src/lib/sources/composio.ts) sends the same calls through Composio's
// proxy, which signs them; everything else here (retries, backoff, the gap, time limits, error words) is the same.

import { readUpTo } from "../readUpTo.ts";
import { safeFetch } from "../safeFetch.ts";
import { composioFetch } from "./composio.ts";
import { OAUTH, OauthError, oauthRefresh } from "./oauth.ts";
import { AuthError, RateLimited, Unclear, type Creds, type Ctx, type SourceRow } from "./types.ts";
import { setTimeout as wait } from "node:timers/promises";

export type CtxOpts = {
  source: SourceRow;
  creds: Creds;
  /** Save refreshed tokens (sealed by the caller). */
  saveCreds?: (c: Creds) => Promise<void>;
  /** Take (true) or give back (false) the right to renew the sign-in, so two jobs never do it at once (264). */
  claim?: (on: boolean) => Promise<boolean>;
  /** The sign-in as it's saved now: another job may have renewed it. */
  savedCreds?: () => Promise<Creds | null>;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
  gapMs?: number;
  /** Tests only: reach local databases without TLS. */
  local?: boolean;
  /** Refresh a token; defaults to the tool's OAuth app. */
  refresh?: (refresh: string) => Promise<{ access: string; refresh: string | null; expiresAt: number }>;
  /** How long one call may take before it's dropped (and tried again). Default 15 s; a call can pass its own. */
  callTimeoutMs?: number;
};

const BACKOFF_S = [1, 5, 30];
// A rate limit that asks for a longer wait than this isn't slept on here: RateLimited goes up with the wait, so a job
// is put back in line for then (worker-intel/jobs/sources.ts) and a person's request answers at once.
const MAX_429_SLEEP_S = 5;
const CALL_TIMEOUT_MS = 15_000;
/** The most one answer may hold: a page of a few thousand records is a few MB, and some addresses are the team's own. */
const MAX_ANSWER = 64_000_000;
/** How long to wait for another job renewing the same sign-in: longer than its claim lasts (source_refresh_claim). */
const RENEW_TRIES = 35;
const RENEW_WAIT_MS = 1000;
/** How long a sync waits once Salesforce's daily calls are used up. */
const DAY_LIMIT_WAIT_S = 3600;

export function makeCtx(o: CtxOpts): Ctx {
  const fetcher = o.fetcher ?? (o.local ? fetch : safeFetch);
  const sleep = o.sleep ?? ((ms: number) => wait(ms));
  let creds = o.creds;
  let last = 0;
  // A call with the sign-in goes through Composio for a Composio connection; one with `auth: false` (a pre-signed
  // upload address, a webhook) goes straight to its address as before.
  const proxied = creds.type === "composio" ? composioFetch({ account: creds.account, user: creds.user, fetcher }) : null;
  const via = (auth: boolean) => (auth && proxied ? proxied : fetcher);

  /** Takes the sign-in another job renewed since this one read it. */
  async function renewed(): Promise<boolean> {
    const now = await o.savedCreds?.();
    if (now?.type !== "oauth" || creds.type !== "oauth" || now.access === creds.access) return false;
    creds = now;
    return true;
  }

  async function renew() {
    if (creds.type !== "oauth" || !creds.refresh) throw new AuthError("Sign in again. The tool rejected the connection.");
    try {
      const t = o.refresh ? await o.refresh(creds.refresh) : await oauthRefresh(o.source.kind, creds.refresh, fetcher, { server: creds.extra?.server });
      creds = { ...creds, access: t.access, refresh: t.refresh ?? creds.refresh, expiresAt: t.expiresAt };
    } catch (e) {
      if (!(e instanceof OauthError) || e.code !== "invalid_grant") throw e;
      // Revoked or expired, unless someone signed in again a moment ago.
      if (await renewed()) return;
      throw new AuthError("Sign in again. The tool rejected the connection.");
    }
    await o.saveCreds?.(creds);
  }

  // One job renews at a time, and the rest take what it saved: some tools' refresh tokens work once.
  async function refreshNow() {
    if (!o.claim) return renew();
    for (let i = 0; (await o.claim(true)) === false; i++) {
      if (o.signal?.aborted) throw new Error("Stopped");
      if (i >= RENEW_TRIES) throw new Error("The sign-in is being renewed; trying again later.");
      await sleep(RENEW_WAIT_MS);
      if (await renewed()) return;
    }
    try {
      if (!(await renewed())) await renew();
    } finally {
      await o.claim(false).catch(() => false);
    }
  }

  async function token() {
    if (creds.type === "oauth") {
      if (creds.refresh && creds.expiresAt - 60_000 < Date.now()) await refreshNow();
      return (creds as { access: string }).access;
    }
    if (creds.type === "key") return creds.values.api_key ?? creds.values.token ?? "";
    // Composio holds the token and adds it to each call itself.
    return "";
  }

  async function api<T>(url: string, init: RequestInit & { auth?: boolean; timeoutMs?: number; once?: boolean } = {}): Promise<T> {
    const { auth = true, timeoutMs, once, ...rest } = init;
    const limit = timeoutMs ?? o.callTimeoutMs ?? CALL_TIMEOUT_MS;
    let refreshed = false;
    for (let attempt = 0; ; attempt++) {
      if (o.signal?.aborted) throw new Error("Stopped");
      const gap = (o.gapMs ?? 0) - (Date.now() - last);
      if (gap > 0) await sleep(gap);
      last = Date.now();
      const headers = new Headers(rest.headers);
      if (auth && !proxied && !headers.has("authorization")) headers.set("authorization", `${OAUTH[o.source.kind]?.scheme ?? "Bearer"} ${await token()}`);
      if (rest.body && typeof rest.body === "string" && !headers.has("content-type")) headers.set("content-type", "application/json");
      headers.set("accept", headers.get("accept") ?? "application/json");
      let res: Response;
      try {
        // The job's stop and this call's own time limit, whichever comes first. A call that runs out is tried again.
        const timer = AbortSignal.timeout(limit);
        res = await via(auth)(url, { ...rest, headers, signal: o.signal ? AbortSignal.any([o.signal, timer]) : timer });
      } catch (e) {
        if (o.signal?.aborted) throw new Error("Stopped");
        // It may have landed: sending a create again could make a second record.
        if (once) throw new Unclear("The tool didn't answer; trying again later.");
        if (attempt >= BACKOFF_S.length) throw e;
        await sleep(BACKOFF_S[attempt] * 1000);
        continue;
      }
      if (res.status === 401 && auth && creds.type === "oauth" && !refreshed) {
        refreshed = true;
        await refreshNow();
        continue;
      }
      if (once && res.status >= 500) throw new Unclear(`The tool answered ${res.status}; trying again later.`);
      if (res.status === 429 || res.status >= 500) {
        const after = Number(res.headers.get("retry-after"));
        const asked = Number.isFinite(after) && after > 0 ? after : 0;
        // A long rate-limit wait (or the third one) goes up instead of holding this call open.
        if (res.status === 429 && (asked > MAX_429_SLEEP_S || attempt >= 2)) throw new RateLimited("The tool's rate limit was hit; trying again later.", asked || 60);
        if (attempt >= BACKOFF_S.length) {
          if (res.status === 429) throw new RateLimited("The tool's rate limit was hit; trying again later.", Number.isFinite(after) && after > 0 ? after : 60);
          throw new Error(`The tool answered ${res.status}; trying again later.`);
        }
        await sleep((Number.isFinite(after) && after > 0 ? Math.min(after, 60) : BACKOFF_S[attempt]) * 1000);
        continue;
      }
      const got = await readUpTo(res, MAX_ANSWER).catch((e) => {
        if (once && !o.signal?.aborted) throw new Unclear("The tool stopped answering; trying again later.");
        throw e;
      });
      if (got.cut) throw new Error("The tool sent back more than Claritia can read.");
      const text = new TextDecoder().decode(got.bytes);
      let data: unknown = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      // Salesforce answers 403 when the org's daily calls run out: that's a wait, not a refused sign-in.
      if (res.status === 403 && text.includes("REQUEST_LIMIT_EXCEEDED")) throw new RateLimited("Salesforce's daily API limit is used up; trying again later.", DAY_LIMIT_WAIT_S);
      if (res.status === 401 || res.status === 403) throw new AuthError(messageOf(data) ?? "Sign in again. The tool rejected the connection.");
      // The status rides along, so a caller can tell "gone" (404, 410) from a refusal.
      if (!res.ok) throw Object.assign(new Error(messageOf(data) ?? `The tool answered ${res.status}.`), { status: res.status });
      return data as T;
    }
  }

  async function raw(url: string, init: RequestInit & { auth?: boolean; timeoutMs?: number } = {}): Promise<Response> {
    const { auth = true, timeoutMs, ...rest } = init;
    for (let attempt = 0; ; attempt++) {
      if (o.signal?.aborted) throw new Error("Stopped");
      const headers = new Headers(rest.headers);
      if (auth && !proxied && !headers.has("authorization")) headers.set("authorization", `${OAUTH[o.source.kind]?.scheme ?? "Bearer"} ${await token()}`);
      const timer = AbortSignal.timeout(timeoutMs ?? o.callTimeoutMs ?? CALL_TIMEOUT_MS * 4);
      const res = await via(auth)(url, { ...rest, headers, signal: o.signal ? AbortSignal.any([o.signal, timer]) : timer });
      if (res.status === 401 && auth && creds.type === "oauth" && attempt === 0) {
        await refreshNow();
        continue;
      }
      return res;
    }
  }

  return {
    source: o.source,
    get creds() {
      return creds;
    },
    api,
    raw,
    token,
    wait: sleep,
    secret: (name) => (creds.type === "key" ? (creds.values[name] ?? "") : creds.type === "oauth" || creds.type === "composio" ? (creds.extra?.[name] ?? "") : ""),
    signal: o.signal,
    local: o.local,
  };
}

function messageOf(d: unknown): string | null {
  if (!d || typeof d !== "object") return typeof d === "string" && d.length < 300 ? d : null;
  if (Array.isArray(d)) return messageOf(d[0]);
  const o = d as Record<string, unknown>;
  for (const k of ["message", "detail", "error_description", "title", "error"]) {
    const v = o[k];
    if (typeof v === "string" && v) return v.slice(0, 300);
    if (v && typeof v === "object") {
      const m = messageOf(v);
      if (m) return m;
    }
  }
  if (Array.isArray(o.errors)) return messageOf(o.errors[0]);
  return null;
}

/** Query string from an object, dropping empty values. */
export const qs = (o: Record<string, string | number | boolean | null | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v != null && v !== "") p.set(k, String(v));
  return p.toString();
};

/** A cursor saved as JSON. */
export const readCursor = <T>(c: string | null, empty: T): T => {
  if (!c) return empty;
  try {
    return { ...empty, ...(JSON.parse(c) as T) };
  } catch {
    return empty;
  }
};
