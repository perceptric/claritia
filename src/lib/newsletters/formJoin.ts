import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanEmail } from "../email/address.ts";
import { checkDomain, systemLookup, typoFix } from "../email/check.ts";
import { cleanFormSettings, isShape, redirectTo, type FormSettings, type FormShape } from "./forms.ts";
import { makeDownload, stampOk } from "./formSign.ts";
import { sendConfirm, type SubscribeAnswer } from "./readerRoutes.ts";

// A signup through a newsletter's form (docs/v4-kd.md), for the forms script (JSON) and a plain form on a landing
// page. In order: the hidden field (a bot is told it worked and nothing happens), the stamp (under 2 seconds or a
// day old is refused), Turnstile when the form has it on, the consent box and required fields, a typo in the address,
// a throwaway or dead address; then newsletter_form_join (203), the confirm email, and what the form does next.

export type PublicForm = { id: string; shape: FormShape; settings: FormSettings; slug: string; name: string; topic_id: string; has_file: boolean; double_opt_in: boolean };
export type JoinInput = { email: string; first_name: string; fields: Record<string, string>; consent: boolean; stamp: string; website: string; turnstile: string; ip: string };
export type JoinResult =
  | { ok: true; status: SubscribeAnswer["status"]; message: string; redirect?: string; download?: string; slug: string; contact_id: string; topic_id: string }
  | { ok: false; status: number; error: string; suggestion?: string };

const NAME_MAX = 100;
const VALUE_MAX = 500;
const BAD = 400;
const NOT_FOUND = 404;
const SERVER = 500;
const TURNSTILE_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function loadForm(db: SupabaseClient, id: string): Promise<PublicForm | null> {
  const { data } = await db.rpc("newsletter_form_public", { p_id: id });
  const f = data as (Omit<PublicForm, "settings" | "shape"> & { settings: unknown; shape: unknown }) | null;
  if (!f || !isShape(f.shape)) return null;
  return { ...f, shape: f.shape, settings: cleanFormSettings(f.settings, f.shape, f.name) };
}

/** Cloudflare's answer for a Turnstile token. Without TURNSTILE_SECRET the check is off (docs/v4-kd.md). */
export async function turnstileOk(token: string, ip: string, secret = process.env.TURNSTILE_SECRET?.trim()): Promise<boolean> {
  if (!secret) return true;
  if (!token) return false;
  const body = new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) });
  const r = await fetch(TURNSTILE_URL, { method: "POST", body }).then((x) => x.json() as Promise<{ success?: boolean }>, () => ({ success: false }));
  return r.success === true;
}

const fail = (status: number, error: string, suggestion?: string): JoinResult => ({ ok: false, status, error, ...(suggestion ? { suggestion } : {}) });

export async function joinForm(db: SupabaseClient, base: string, form: PublicForm, input: JoinInput): Promise<JoinResult> {
  const s = form.settings;
  if (input.website) return { ok: true, status: "pending", message: s.after.kind === "message" ? s.after.text : "Thanks for joining.", slug: form.slug, contact_id: "", topic_id: form.topic_id };
  if (!stampOk(input.stamp, form.id)) return fail(BAD, "Try again in a moment.");
  if (s.turnstile && !(await turnstileOk(input.turnstile, input.ip))) return fail(BAD, "Check the box to show you're a person.");
  if (s.consent.on && !input.consent) return fail(BAD, "Tick the box to agree.");
  const missing = s.fields.find((f) => f.required && !(input.fields[f.key] ?? "").trim());
  if (missing) return fail(BAD, `Fill in ${missing.label}.`);
  const typed = input.email.trim().toLowerCase();
  const fixed = typoFix(typed);
  if (fixed) return fail(BAD, `Did you mean ${fixed}?`, fixed);
  const email = cleanEmail(typed);
  if ("rejected" in email) return fail(BAD, email.rejected === "disposable" ? "Use an address you keep." : "Enter a valid email address.");
  const domain = email.domain ? await checkDomain(email.domain, systemLookup()) : "unknown";
  if (domain !== "ok" && domain !== "unknown") return fail(BAD, "That address can't get email.");

  const firstName = (input.first_name || input.fields.first_name || "").trim().slice(0, NAME_MAX);
  const fields = Object.fromEntries(s.fields.map((f) => [f.key, (input.fields[f.key] ?? "").trim().slice(0, VALUE_MAX)]));
  const { data, error } = await db.rpc("newsletter_form_join", {
    p_id: form.id,
    p_email: { email: email.raw, email_clean: email.clean, email_class: email.class, first_name: firstName || null },
    p_fields: fields,
  });
  if (error) return error.message.includes("not found") ? fail(NOT_FOUND, "This form isn't here.") : fail(SERVER, "Try again in a minute.");
  const r = data as SubscribeAnswer & { has_file: boolean };
  const info = (await db.rpc("newsletter_signup_info", { p_slug: form.slug })).data as { confirm_subject: string | null; confirm_text: string | null; logo_url: string | null } | null;
  if (!info || !(await sendConfirm(db, base, r, info))) return fail(SERVER, "Try again in a minute.");
  const done = { ok: true as const, status: r.status, slug: r.slug, contact_id: r.contact_id, topic_id: r.topic_id };
  const pending = r.status === "pending";
  if (s.after.kind === "redirect") return { ...done, message: "", redirect: redirectTo(s.after, { email: email.raw, first_name: firstName }) ?? undefined };
  if (s.after.kind === "download") {
    if (pending) return { ...done, message: "Check your inbox. Your download is on the page after you confirm." };
    const token = r.has_file ? makeDownload({ form: form.id, topic: r.topic_id, contact: r.contact_id }) : "";
    return { ...done, message: s.after.text, ...(token ? { download: `${base}/n/${r.slug}/download?t=${encodeURIComponent(token)}` } : {}) };
  }
  if (pending) return { ...done, message: `Check your inbox to confirm. ${s.after.text}`.trim() };
  return { ...done, message: r.status === "already" ? s.returningText : s.after.text };
}
