// Readers on a newsletter's site (docs/newsletter-v3-plan.md, Public pages). A reader signs in by a one-time link sent
// to their address, by a click from an issue, or by subscribing; the session is a random token in a cookie scoped to
// that newsletter's pages, and only its hash is stored (191). The pages run no scripts and sit in a sandbox, so their
// forms post from an opaque origin: the cookie is SameSite=None, and every form carries a key made from the session,
// which another site can't read, so a form on another site can't like or comment as the reader.

import { createHash, createHmac, randomBytes } from "node:crypto";
import { same } from "../sign.ts";

export const READER_COOKIE = "clr_reader";
const SESSION_DAYS = 90;
const DAY_SECONDS = 86_400;
const TOKEN_BYTES = 32;
const KEY_BYTES = 16;
// A session token as made here: 43 base64url characters, like "q3Z...". A cookie with anything else is ignored.
// https://regex101.com/?regex=%5E%5BA-Za-z0-9_-%5D%7B43%7D%24&testString=abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
// One cookie in a Cookie header: "clr_reader=abc" in "a=1; clr_reader=abc". https://regex101.com/?regex=(%3F%3A%5E%7C%3B%5Cs*)clr_reader%3D(%5B%5E%3B%5D*)&testString=a%3D1%3B%20clr_reader%3Dabc
const COOKIE = /(?:^|;\s*)clr_reader=([^;]*)/;
// A path inside one newsletter's pages: "/n/field/why-1a2b3c4d#comments" for "field"; "//evil.com" doesn't match.
// https://regex101.com/?regex=%5E%5C%2Fn%5C%2F%5Ba-z0-9-%5D%2B(%5B%5C%2F%3F%23%5D%5B%5E%5Cs%5C%5C%5D*)%3F%24&testString=%2Fn%2Ffield%2Fwhy-1a2b3c4d%23comments
const INSIDE = /^\/n\/[a-z0-9-]+([/?#][^\s\\]*)?$/;

export const newReaderToken = () => randomBytes(TOKEN_BYTES).toString("base64url");

/** The reader's session token from a request's cookies, or "" when there's none or it isn't one of ours. */
export function readerSession(request: Request): string {
  const m = COOKIE.exec(request.headers.get("cookie") ?? "");
  const v = m ? decodeURIComponent(m[1]!.trim()) : "";
  return TOKEN.test(v) ? v : "";
}

/** The cookie that keeps a reader signed in to one newsletter's pages for 90 days. */
export const readerCookie = (slug: string, token: string) => `${READER_COOKIE}=${token}; Path=/n/${slug}; Max-Age=${SESSION_DAYS * DAY_SECONDS}; HttpOnly; Secure; SameSite=None`;
export const clearReaderCookie = (slug: string) => `${READER_COOKIE}=; Path=/n/${slug}; Max-Age=0; HttpOnly; Secure; SameSite=None`;

function formSecret(secret = process.env.SECRETS_KEY): Buffer {
  const s = secret?.trim();
  if (!s || s.length < TOKEN_BYTES) throw new Error("Add SECRETS_KEY (32 or more random characters) on the server.");
  return createHash("sha256").update(`claritia-reader-forms|${s}`).digest();
}

/** The key a page's forms carry for this session. */
export const formKey = (session: string, secret?: string) => createHmac("sha256", formSecret(secret)).update(session).digest().subarray(0, KEY_BYTES).toString("base64url");

/** Whether a posted form's key belongs to the session that posted it. */
export function formKeyOk(session: string, key: string, secret?: string): boolean {
  if (!session || !key) return false;
  return same(Buffer.from(key), Buffer.from(formKey(session, secret)));
}

/** Where to go after signing in: a page of this newsletter, or its home. Never another site. */
export function safeNext(slug: string, next: string | null | undefined): string {
  const home = `/n/${slug}`;
  const n = (next ?? "").trim();
  if (!INSIDE.test(n)) return home;
  return n === home || n.startsWith(`${home}/`) || n.startsWith(`${home}#`) || n.startsWith(`${home}?`) ? n : home;
}

// Right after a signup ---------------------------------------------------------------------------------------------------

const JOINED_MINUTES = 60;
const MINUTE_MS = 60_000;
const UUID_HEX = 32;
// A uuid without dashes, as the joined token carries it: 32 hex characters. https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B32%7D%24&testString=0123456789abcdef0123456789abcdef
const HEX_ID = /^[0-9a-f]{32}$/;
const toHex = (uuid: string) => uuid.replace(/-/g, "").toLowerCase();
const fromHex = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;

export type Joined = { topic: string; contact: string; pending: boolean };

/**
 * The after-signup page's token: who just signed up to which newsletter, for an hour. It lets that page offer the
 * newsletters it recommends and ask its question without signing the person in: typing an address proves nothing,
 * so a signup never starts a session (a confirm link does).
 */
export function makeJoined(j: Joined, now = Date.now(), secret?: string): string {
  const body = `${toHex(j.topic)}.${toHex(j.contact)}.${j.pending ? 1 : 0}.${Math.floor((now + JOINED_MINUTES * MINUTE_MS) / MINUTE_MS).toString(36)}`;
  return `${body}.${createHmac("sha256", formSecret(secret)).update(`joined|${body}`).digest().subarray(0, KEY_BYTES).toString("base64url")}`;
}

export function readJoined(token: string, now = Date.now(), secret?: string): Joined | null {
  const parts = (token ?? "").split(".");
  if (parts.length !== 5) return null;
  const [topic, contact, pending, until, mac] = parts as [string, string, string, string, string];
  if (!HEX_ID.test(topic) || !HEX_ID.test(contact) || topic.length !== UUID_HEX) return null;
  const body = `${topic}.${contact}.${pending}.${until}`;
  const want = createHmac("sha256", formSecret(secret)).update(`joined|${body}`).digest().subarray(0, KEY_BYTES).toString("base64url");
  if (!same(Buffer.from(mac), Buffer.from(want))) return null;
  if (parseInt(until, 36) * MINUTE_MS < now) return null;
  return { topic: fromHex(topic), contact: fromHex(contact), pending: pending === "1" };
}
