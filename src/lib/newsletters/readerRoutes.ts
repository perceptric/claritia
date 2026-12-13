// What the reader routes share (docs/newsletter-v3-plan.md, Public pages): the signed-in reader, form bodies, the
// answer that sends a form back to the page it came from, and the plain notes a page shows after an action.

import type { SupabaseClient } from "@supabase/supabase-js";
import { notePage, PAGE_HEADERS } from "./archive.ts";
import { confirmEmail } from "./confirm.ts";
import { confirmPath } from "./paths.ts";
import { formKeyOk, readerSession } from "./reader.ts";
import type { Reader } from "./postPage.ts";

export const NO_STORE = { ...PAGE_HEADERS, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const MAX_BODY = 20_000;
export const SEE_OTHER = 303;
export const NOT_FOUND = 404;
export const MOVED = 301;
export const BAD = 400;
export const TOO_MANY = 429;
export const SERVER = 500;
// A referral code as 193 makes it: 8 lowercase hex characters, "3f2a9b1c"; "../x" doesn't match.
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D%24&testString=3f2a9b1c
const CODE = /^[0-9a-f]{8}$/;

/** The notes a page shows after an action, by the short code in its address. */
export const NOTES: Record<string, string> = {
  in: "You're signed in.",
  out: "You're signed out.",
  liked: "Thanks for the like.",
  posted: "Your comment is up.",
  paid: "Thanks for subscribing. Paid posts open in a minute.",
};

export const noteFor = (code: string | null) => (code ? NOTES[code] : undefined);
export const cleanCode = (code: string | null | undefined) => (CODE.test((code ?? "").trim().toLowerCase()) ? (code ?? "").trim().toLowerCase() : "");

/** A posted form's fields, read safely (a body too big is read as empty). */
export async function readForm(request: Request): Promise<URLSearchParams> {
  const text = await request.text().catch(() => "");
  return new URLSearchParams(text.length > MAX_BODY ? "" : text);
}

/** A 303 back to a page (after a form), with cookies set when given. */
export function seeOther(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  cookies.forEach((c) => headers.append("Set-Cookie", c));
  return new Response(null, { status: SEE_OTHER, headers });
}

export const notice = (status: number, title: string, words: string, extra = "", pub?: { name: string; logo_url: string | null; home?: string | null } | null) =>
  new Response(notePage(title, words, extra, pub), { status, headers: NO_STORE });

/** The reader signed in to this newsletter's pages, with their session; null when nobody is. */
export async function currentReader(db: SupabaseClient, slug: string, request: Request): Promise<{ session: string; reader: NonNullable<Reader> } | null> {
  const session = readerSession(request);
  if (!session) return null;
  const { data } = await db.rpc("reader_read", { p_slug: slug, p_session: session });
  return data ? { session, reader: data as NonNullable<Reader> } : null;
}

/** The session behind a posted form, when its key matches; "" otherwise. */
export function formSession(request: Request, form: URLSearchParams): string {
  const session = readerSession(request);
  return formKeyOk(session, form.get("k") ?? "") ? session : "";
}

/** Whether the newsletter takes paid subscriptions now. */
export async function paidOn(db: SupabaseClient, topic: string): Promise<boolean> {
  const { data } = await db.from("publication_plans").select("paid_on").eq("topic_id", topic).maybeSingle();
  return !!(data as { paid_on: boolean } | null)?.paid_on;
}

/** A page address with a note code added before its #part: "/n/x/post?n=in#like". */
export function withNote(path: string, code: string): string {
  const [page = "", hash] = path.split("#");
  return `${page}${page.includes("?") ? "&" : "?"}n=${code}${hash === undefined ? "" : `#${hash}`}`;
}

export type SignupInfo = { slug: string; name: string; logo_url: string | null; archive_on: boolean; confirm_subject: string | null; confirm_text: string | null };

/** What a newsletter's own pages show at the top: its name and logo, linked home when its site is on. */
export const pageWho = (base: string, i: SignupInfo) => ({ name: i.name, logo_url: i.logo_url, home: i.archive_on ? `${base}/n/${i.slug}` : null });

export type SubscribeAnswer = { status: "subscribed" | "already" | "pending"; token?: string; send?: boolean; name: string; slug: string; contact_id: string; topic_id: string };

/** Sends the confirm email for a new double opt-in signup; false when it couldn't be queued. */
export async function sendConfirm(db: SupabaseClient, base: string, r: SubscribeAnswer, words: { confirm_subject: string | null; confirm_text: string | null; logo_url: string | null }): Promise<boolean> {
  if (r.status !== "pending" || !r.send || !r.token) return true;
  const mail = confirmEmail(r.name, `${base}${confirmPath(r.token)}`, { subject: words.confirm_subject, text: words.confirm_text, logo_url: words.logo_url });
  const sent = await db.rpc("newsletter_confirm_send", { p_token: r.token, p_subject: mail.subject, p_html: mail.html, p_text: mail.text });
  return !sent.error;
}
