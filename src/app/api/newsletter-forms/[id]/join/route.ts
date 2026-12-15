import { linkBase } from "@/lib/email/render";
import { allowed, clientIp, cors, json } from "@/lib/forms/server";
import { esc, notePage, PAGE_HEADERS } from "@/lib/newsletters/archive";
import { joinForm, loadForm, type JoinInput } from "@/lib/newsletters/formJoin";
import { makeJoined } from "@/lib/newsletters/reader";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// Joining a newsletter through one of its forms (docs/v4-kd.md). The forms script posts JSON and gets JSON; a plain
// form (a landing page's Newsletter signup block) posts a form and gets a page or goes on to the next one. 5 signups a
// minute from one address and 300 a minute to one form at most.

const PER_IP = 5;
const PER_FORM = 300;
const TOO_MANY = 429;
const NOT_FOUND = 404;
const SEE_OTHER = 303;
const TEXT_MAX = 500;

type Raw = Record<string, unknown>;
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, TEXT_MAX) : "");

async function readInput(request: Request): Promise<{ input: Omit<JoinInput, "ip">; asJson: boolean }> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const r = ((await request.json().catch(() => ({}))) ?? {}) as Raw;
    const f = r.fields && typeof r.fields === "object" ? (r.fields as Raw) : {};
    const fields = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, text(v)]));
    return { asJson: true, input: { email: text(r.email), first_name: text(r.first_name), fields, consent: r.consent === true, stamp: text(r.stamp), website: text(r.website), turnstile: text(r.turnstile) } };
  }
  const form = new URLSearchParams(await request.text().catch(() => ""));
  const fields = Object.fromEntries([...form.entries()].filter(([k]) => k.startsWith("f_")).map(([k, v]) => [k.slice(2), v.slice(0, TEXT_MAX)]));
  return {
    asJson: false,
    input: { email: form.get("email") ?? "", first_name: form.get("first_name") ?? "", fields, consent: form.get("consent") === "1", stamp: form.get("stamp") ?? "", website: form.get("website") ?? "", turnstile: form.get("cf-turnstile-response") ?? "" },
  };
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { input, asJson } = await readInput(request);
  const page = (status: number, title: string, words: string, extra = "") => new Response(notePage(title, words, extra), { status, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });
  const ip = clientIp(request);
  if (!allowed(`nlf:${ip}`, PER_IP) || !allowed(`nlf-form:${id}`, PER_FORM)) {
    return asJson ? json({ error: "Too many signups at once. Try again in a minute." }, TOO_MANY) : page(TOO_MANY, "Try again in a minute", "Too many signups at once.");
  }
  const db = serviceClient();
  const form = db && isUuid(id) ? await loadForm(db, id) : null;
  if (!db || !form) return asJson ? json({ error: "This form isn't here." }, NOT_FOUND) : page(NOT_FOUND, "Not found", "This form isn't here.");
  const base = linkBase();
  const r = await joinForm(db, base, form, { ...input, ip });
  if (!r.ok) return asJson ? json({ error: r.error, ...(r.suggestion ? { suggestion: r.suggestion } : {}) }, r.status) : page(r.status, "Check the form", r.error);
  if (asJson) return json({ ok: true, status: r.status, message: r.message, ...(r.redirect ? { redirect: r.redirect } : {}), ...(r.download ? { download: r.download } : {}) });
  if (r.redirect) return new Response(null, { status: SEE_OTHER, headers: { Location: r.redirect, "Cache-Control": "no-store" } });
  // A plain form goes on to the page after signup, where the download (once confirmed) and recommendations are.
  if (r.contact_id && r.status !== "already") {
    const j = makeJoined({ topic: r.topic_id, contact: r.contact_id, pending: r.status === "pending" });
    return new Response(null, { status: SEE_OTHER, headers: { Location: `${base}/n/${r.slug}/joined?j=${j}`, "Cache-Control": "no-store" } });
  }
  const link = r.download ? `<a class="btn" href="${esc(r.download)}">Download</a>` : "";
  return page(200, r.status === "already" ? "You're already in" : "Thanks for joining", r.message, link);
}
