// Signed tokens for newsletter signup forms (docs/v4-kd.md). Server only: they're made with SECRETS_KEY.
//   stamp: when a form was drawn, so a fill in under 2 seconds is refused (a bot that posts straight away).
//   download: which form's file a reader may fetch, good for 7 days, carried in the joined page and the address.

import { createHash } from "node:crypto";
import { readToken, signToken } from "../sign.ts";
import { DOWNLOAD_DAYS, MIN_FILL_MS } from "./forms.ts";

const DAY_MS = 86_400_000;
const SECRET_MIN = 32;
/** A stamp older than this is refused too: the page sat open for a day. */
const STAMP_MAX_MS = DAY_MS;

function key(purpose: string, secret = process.env.SECRETS_KEY): Buffer {
  const s = secret?.trim();
  if (!s || s.length < SECRET_MIN) throw new Error("Add SECRETS_KEY (32 or more random characters) on the server.");
  return createHash("sha256").update(`claritia-newsletter-${purpose}|${s}`).digest();
}

/** A stamp for a form drawn now. */
export const makeStamp = (form: string, now = Date.now(), secret?: string) => signToken({ f: form, t: now }, key("stamp", secret));

/** Whether a stamp is this form's and old enough (2 seconds) but not stale (a day). */
export function stampOk(stamp: string | null | undefined, form: string, now = Date.now(), secret?: string): boolean {
  const b = readToken(stamp ?? "", key("stamp", secret));
  if (!b || b.f !== form || typeof b.t !== "number") return false;
  const age = now - b.t;
  return age >= MIN_FILL_MS && age <= STAMP_MAX_MS;
}

export type Download = { form: string; topic: string; contact: string };

/** The download token: this reader, this form, for 7 days. */
export const makeDownload = (d: Download, now = Date.now(), secret?: string) =>
  signToken({ f: d.form, p: d.topic, c: d.contact, e: now + DOWNLOAD_DAYS * DAY_MS }, key("download", secret));

export function readDownload(token: string | null | undefined, now = Date.now(), secret?: string): Download | null {
  const b = readToken(token ?? "", key("download", secret));
  if (!b || typeof b.f !== "string" || typeof b.p !== "string" || typeof b.c !== "string" || typeof b.e !== "number") return null;
  return b.e < now ? null : { form: b.f, topic: b.p, contact: b.c };
}
