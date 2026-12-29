import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Ctx, PublicForm } from "./submit.ts";
import { studioPublic } from "../studio/liveForm.ts";
import { dbError } from "../errors.ts";
import { trustedIp } from "../authLimits.ts";
import { countryOfIp } from "../visitors/geo.ts";

// What the public form routes share (docs/form-builder.md Part 6): the live form with a short cache (always a Form
// Studio page: a version from before the Studio is turned into one as it's read), a per-visitor rate limit, the
// Turnstile check, the visitor's country from the edge, and CORS for any site.

export type { PublicForm };

const CACHE_MS = 10_000;
const cache = new Map<string, { at: number; form: PublicForm | null }>();

export async function loadPublic(db: SupabaseClient, id: string, fresh = false): Promise<PublicForm | null> {
  const hit = cache.get(id);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.form;
  const { data, error } = await db.rpc("form_public", { p_id: id });
  if (error) throw dbError(error);
  const form = data ? studioPublic(data as PublicForm) : null;
  if (cache.size > 5000) cache.clear();
  cache.set(id, { at: Date.now(), form });
  return form;
}

/** Drop a form's cached copy (after a publish on this server). */
export function forgetPublic(id: string): void {
  cache.delete(id);
}

/**
 * The live form for a send: the cached copy when it's live and on the version the browser sent, else a fresh read
 * (the form was just published, paused or resumed). A send is always checked against what's live now.
 */
export async function loadForSend(db: SupabaseClient, id: string, version: unknown): Promise<PublicForm | null> {
  const f = await loadPublic(db, id);
  if (f && f.status === "live" && f.version === version) return f;
  return loadPublic(db, id, true);
}

// The workspace's cleaning lists (custom fields, own and partner domains) for sends, kept a minute per workspace.
// A change shows within CTX_MS. One read at a time per workspace; a failed read is never kept.
const CTX_MS = 60_000;
const ctxCache = new Map<string, { at: number; value: Promise<Ctx> }>();

export function sendCtx(ws: string, load: (ws: string) => Promise<Ctx>, now = Date.now()): Promise<Ctx> {
  const hit = ctxCache.get(ws);
  if (hit && now - hit.at < CTX_MS) return hit.value;
  const value = load(ws);
  const entry = { at: now, value };
  if (ctxCache.size > 5000) ctxCache.clear();
  ctxCache.set(ws, entry);
  value.catch(() => {
    if (ctxCache.get(ws) === entry) ctxCache.delete(ws);
  });
  return value;
}

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Max-Age": "86400",
};

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => Response.json(body, { status, headers: { ...cors, ...headers } });

/** The visitor's address as our own proxy saw it, never one the visitor sent (trustedIp). */
export const clientIp = (req: Request): string => trustedIp(req.headers);

/** The visitor's country, when the edge in front of us says it (Cloudflare, Vercel, or our own proxy). */
export function edgeCountry(req: Request): string | null {
  const c = (req.headers.get("cf-ipcountry") || req.headers.get("x-vercel-ip-country") || req.headers.get("x-country-code") || "").toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== "XX" && c !== "T1" ? c : null;
}

/** The visitor's country: the edge's when it says one, else DB-IP's database on this server (visitors/geo.ts). */
export const visitorCountry = (req: Request): string | null => edgeCountry(req) ?? countryOfIp(clientIp(req));

// 10 fills a minute from one address to one form, and 600 a minute to one form from everywhere. Per machine.
const buckets = new Map<string, { n: number; reset: number }>();
export function allowed(key: string, max: number, now = Date.now()): boolean {
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    if (buckets.size > 50_000) buckets.clear();
    buckets.set(key, { n: 1, reset: now + 60_000 });
    return true;
  }
  b.n++;
  return b.n <= max;
}

export const turnstileSiteKey = () => process.env.TURNSTILE_SITE_KEY?.trim() || "";

/**
 * True when the Turnstile token checks out, or when Turnstile isn't set up on the server. A token counts once, so a
 * send tried again (corrected, or after our own error) says it's the same check: `key` is the submission's own.
 */
export async function turnstileOk(token: unknown, ip: string, key: unknown, fetcher: typeof fetch = fetch): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const id = createHash("sha256").update(`${String(key)}|${token}`).digest("hex");
  const again = `${id.slice(0, 8)}-${id.slice(8, 12)}-4${id.slice(13, 16)}-8${id.slice(17, 20)}-${id.slice(20, 32)}`;
  try {
    const res = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token, idempotency_key: again, ...(ip ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(5000),
    });
    const j = (await res.json()) as { success?: boolean };
    return j.success === true;
  } catch {
    // Cloudflare down: let the fill through rather than lose a lead; the trap and timing checks still ran.
    return true;
  }
}
