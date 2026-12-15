import { createHmac, randomBytes } from "node:crypto";

// Who opened a landing page, for counting a visit once a day (landing_page_visit, 197). The server makes a one-way
// hash from the visitor's address, browser, the page and the day, keyed with SECRETS_KEY, so the same person counts
// once a day and nothing kept names anyone. Without SECRETS_KEY a key made when the server starts is used, so a
// restart may count someone twice that day.

const HASH_LENGTH = 32;
const KEY_BYTES = 32;
let fallback = "";

const secret = () => {
  const k = process.env.SECRETS_KEY?.trim();
  if (k) return k;
  if (!fallback) fallback = randomBytes(KEY_BYTES).toString("hex");
  return fallback;
};

/** The day as YYYY-MM-DD in UTC. */
export const dayOf = (at: Date) => at.toISOString().slice(0, "yyyy-mm-dd".length);

/** A visitor's hash for one page on one day: 32 hex characters. */
export function visitorHash(ip: string, userAgent: string, slug: string, day: string, key = secret()): string {
  return createHmac("sha256", key).update(`${ip}|${userAgent}|${slug}|${day}`).digest("hex").slice(0, HASH_LENGTH);
}

/** Whether a request is a browser or app loading the page ahead of a click, which isn't a visit. */
export function isPrefetch(h: Headers): boolean {
  const purpose = `${h.get("sec-purpose") ?? ""} ${h.get("purpose") ?? ""} ${h.get("x-purpose") ?? ""}`.toLowerCase();
  return purpose.includes("prefetch") || purpose.includes("preview") || h.has("next-router-prefetch");
}

/** The visitor's address from the headers our proxy and Cloudflare set (same order as clientIp in forms/server). */
export function ipOf(h: Headers): string {
  const first = (h.get("x-forwarded-for") ?? "").split(",")[0];
  return (h.get("cf-connecting-ip") || first || h.get("x-real-ip") || "").trim();
}
