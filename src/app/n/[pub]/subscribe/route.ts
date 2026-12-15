import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { cleanEmail } from "@/lib/email/address";
import { checkDomain, systemLookup, typoFix } from "@/lib/email/check";
import { allowed, clientIp, cors, json } from "@/lib/forms/server";
import { notePage, PAGE_HEADERS, esc } from "@/lib/newsletters/archive";
import { homePath, subscribePath } from "@/lib/newsletters/paths";
import { makeJoined } from "@/lib/newsletters/reader";
import { cleanCode, seeOther, sendConfirm, type SubscribeAnswer } from "@/lib/newsletters/readerRoutes";
import { cameFrom } from "@/lib/newsletters/cameFrom";
import { isUuid } from "@/lib/uuid";

// Signing up to a newsletter (docs/newsletter-plan.md N3, docs/newsletter-v2-plan.md W2.2), from the archive's box,
// the embed on any site, or as an API (POST JSON { email, first_name? }). A plain form gets a page back (or goes to
// the owner's page, when "After signup" says so); JSON gets JSON.
//   Spam: 5 signups a minute from one address and 300 to one newsletter, a hidden field only bots fill (they're told
//   it worked and nothing happens), throwaway addresses refused, and a domain that can't take mail refused.
//   Typos: "ana@gmial.com" subscribes nobody; the answer asks "Did you mean ana@gmail.com?" with a button that sends
//   the fixed address.
//   Double opt-in: the confirm email goes once a day per address at most (180), in the owner's words (182).

const PER_IP = 5;
const PER_NEWSLETTER = 300;
const MAX_NAME = 100;
type Info = { slug: string; name: string; logo_url: string | null; archive_on: boolean; after_signup: { kind: "message"; text?: string } | { kind: "redirect"; url: string }; confirm_subject: string | null; confirm_text: string | null };

async function readBody(request: Request): Promise<{ fields: Record<string, string>; asJson: boolean }> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const raw = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    return { fields: Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string") as [string, string][]), asJson: true };
  }
  const form = new URLSearchParams(await request.text().catch(() => ""));
  return { fields: Object.fromEntries(form.entries()), asJson: false };
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

export async function POST(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const { fields, asJson } = await readBody(request);
  const base = linkBase();
  const db = serviceClient();
  const info = db ? ((await db.rpc("newsletter_signup_info", { p_slug: pub })).data as Info | null) : null;
  const home = `${base}${homePath(pub)}`;
  const who = info ? { name: info.name, logo_url: info.logo_url, home: info.archive_on ? home : null } : null;
  const back = info?.archive_on ? `<a class="btn" href="${esc(home)}">Back</a>` : "";
  const page = (status: number, title: string, words: string, extra = "") => new Response(notePage(title, words, extra, who), { status, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });
  const reply = (status: number, title: string, words: string, ok: boolean) => (asJson ? json(ok ? { ok: true, status: title } : { error: words }, status) : page(status, title, words, ok ? "" : back));

  const ip = clientIp(request);
  if (!allowed(`nl:${ip}`, PER_IP) || !allowed(`nl-pub:${pub}`, PER_NEWSLETTER)) return reply(429, "Try again in a minute", "Too many signups at once. Try again in a minute.", false);
  // Bots fill the hidden field: they're told it worked.
  if (fields.website) return reply(200, "Check your inbox", "Thanks for signing up.", true);
  if (!db) return reply(500, "Something went wrong", "Try again in a minute.", false);
  if (!info) return reply(404, "Not found", "This newsletter isn't here.", false);

  // A misspelled big provider is caught first: some misspellings (gmial.com) are also on the throwaway list.
  const typed = (fields.email ?? "").trim().toLowerCase();
  const fixed = typoFix(typed);
  if (fixed) {
    if (asJson) return json({ error: `Did you mean ${fixed}?`, suggestion: fixed }, 400);
    const source = fields.source === "archive" ? "archive" : "embed";
    const form = `<form method="post" action="${esc(`${base}${subscribePath(pub)}`)}" class="row"><input type="hidden" name="email" value="${esc(fixed)}"><input type="hidden" name="source" value="${source}"><input type="hidden" name="first_name" value="${esc((fields.first_name ?? "").slice(0, MAX_NAME))}"><button type="submit">Use ${esc(fixed)}</button>${back}</form>`;
    return page(400, `Did you mean ${fixed}?`, `${typed} looks like a typo.`, form);
  }
  const email = cleanEmail(typed);
  if ("rejected" in email) return reply(400, "Check the address", email.rejected === "disposable" ? "Use an address you keep." : "Enter a valid email address.", false);
  const domain = email.domain ? await checkDomain(email.domain, systemLookup()) : "unknown";
  if (domain !== "ok" && domain !== "unknown") return reply(400, "Check the address", "That address can't get email.", false);

  // Where it came from: a post's page (its id), a friend's referral code, or the box itself.
  const ref = cleanCode(fields.ref);
  const referrer = ref ? ((await db.rpc("referral_referrer", { p_slug: pub, p_code: ref })).data as string | null) : null;
  const post = isUuid(fields.post ?? "") ? fields.post! : null;
  const boxSource = fields.source === "archive" ? "archive" : "embed";
  const source = asJson ? "api" : referrer ? "referral" : post ? "post" : boxSource;
  const { data, error } = await db.rpc("newsletter_subscribe", {
    p_slug: pub,
    p_email: { email: email.raw, email_clean: email.clean, email_class: email.class, first_name: (fields.first_name ?? "").trim().slice(0, MAX_NAME) || null },
    p_source: source,
    p_from: { ...(post ? { email_id: post } : {}), ...(referrer ? { referrer } : {}) },
  });
  if (error) return error.message.includes("not found") ? reply(404, "Not found", "This newsletter isn't here.", false) : reply(500, "Something went wrong", "Try again in a minute.", false);
  const r = data as SubscribeAnswer;
  // Where they came from (Stats): the form's page address, else the Referer; our own host isn't a site. Best effort.
  const from = cameFrom(fields.page || request.headers.get("referer"));
  if (r.contact_id && (from.site || Object.keys(from.utm).length)) {
    const site = from.site && from.site !== new URL(base).hostname ? from.site : null;
    await db.rpc("newsletter_came_from", { p_slug: pub, p_contact: r.contact_id, p_site: site, p_utm: from.utm });
  }
  if (!(await sendConfirm(db, base, r, info))) return reply(500, "Something went wrong", "Try again in a minute.", false);
  // After signup: the owner's page, for a form on a site (the JSON answer names it for scripts).
  const after = info.after_signup;
  if (after.kind === "redirect") {
    if (asJson) return json({ ok: true, status: r.status, redirect: after.url });
    return new Response(null, { status: 303, headers: { Location: after.url, "Cache-Control": "no-store" } });
  }
  // A plain form with the newsletter's own message goes to the page after signup: recommendations and its question.
  if (!asJson && r.status !== "already" && !after.text && r.contact_id && r.topic_id) {
    const j = makeJoined({ topic: r.topic_id, contact: r.contact_id, pending: r.status === "pending" });
    return seeOther(`${base}/n/${r.slug}/joined?j=${j}`);
  }
  if (r.status === "pending") return reply(200, "Check your inbox", after.text || `Click the link we sent to confirm your subscription to ${r.name}.`, true);
  return reply(200, r.status === "already" ? "You're already subscribed" : "You're subscribed", after.text || `You'll get ${r.name} by email.`, true);
}
