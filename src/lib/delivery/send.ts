// Sending one delivery (docs/form-builder.md Part 7): a form submission to one destination. Connected tools go
// through the sources push (the same mapping, links and sync log as the two-way sync), so a lead lands once and a
// retry after a timeout updates the record it made. Slack gets a message; a webhook gets a signed POST.
//   The answer says what the jobs queue should do: done, skipped, failed for good (a refusal that won't change), or
//   retry (the other side was down, slow or rate limited).
//   CRMs are on Growth and up, Salesforce on Scale (docs/pricing.md): on a lower plan the delivery is
//   skipped with the line, so the fill stays in Claritia and Send again works after an upgrade. Everything else goes
//   on every plan, and a plan that can't be read sends as before.

import { safeFetch } from "../safeFetch.ts";
import { createHmac } from "node:crypto";
import { hostIsPrivate } from "../privateNet.ts";
import { unseal } from "../seal.ts";
import { crmPlan, isCrmVendor, listProperties, sendCrmFields } from "../sources/properties.ts";
import { deps, type RunOpts } from "../sources/run.ts";
import { call } from "../jobs.ts";
import { push, type Deps, type PushOutcome } from "../sources/sync.ts";
import { AuthError, RateLimited } from "../sources/types.ts";
import { answerText } from "../forms/results.ts";
import { allFields, isContent, type Field, type Form } from "../forms/schema.ts";
import { DUPLICATE, listOf, pushOptions, rulesOf, targetOf } from "./rules.ts";
import { fillRow } from "./fillRow.ts";
import { isRefusal } from "../sources/chat.ts";
import type { DocFill } from "../documents/tags.ts";
import type { AnalyticsEvent } from "../sources/types.ts";
import { APP_URL } from "../site.ts";
import { fillFolder, readUpload, type CopyFile } from "../sources/files.ts";
import { uploadIds } from "../forms/files.ts";
import { lockFor, type PlanRead } from "../planGate.ts";
import { toolFeature } from "../plans.ts";

export type Taken = {
  /** allow_duplicate: Create anyway was clicked on a possible duplicate. */
  delivery: { id: string; attempts: number; external_id: string | null; allow_duplicate?: boolean };
  destination: { id: string; workspace_id?: string; kind: "source" | "slack" | "webhook"; source_id: string | null; name: string; config: Record<string, unknown>; mode: string };
  sealed: string | null;
  submission: { id: string; created_at: string; values: Record<string, unknown>; hidden: Record<string, unknown>; consent?: { given?: boolean }; test: boolean; form_version: number; contact_id: string | null };
  form: { id: string | null; name: string | null; body: Form | null } | null;
  contact: { id: string; email: string | null; first_name: string | null; last_name: string | null; title: string | null; phone: string | null; country: string | null; company: string | null; company_domain: string | null } | null;
};

/** notes: linked CRM fields that didn't go, with why (also in the source's sync log). */
export type Result = { status: "done"; externalId?: string; externalUrl?: string; notes?: string[] } | { status: "skipped"; reason: string } | { status: "failed"; error: string } | { status: "retry"; error: string; retryAfterS?: number };

export type SendDeps = { run: RunOpts; fetcher?: typeof fetch; resolve?: Parameters<typeof hostIsPrivate>[1]; plan?: PlanRead };

/** The plan's line when this tool isn't on the workspace's plan, else null. */
async function planSkip(t: Taken, d: SendDeps, sourceKind: string): Promise<Result | null> {
  const ws = t.destination.workspace_id;
  if (!ws) return null;
  const line = await lockFor(d.run.rpc, ws, toolFeature(sourceKind), { ...d.plan, cached: true });
  return line ? { status: "skipped", reason: line } : null;
}

const TIMEOUT_MS = 15_000;

/** The answers with their labels, in the form's order, for messages people read. */
export function labeled(t: Taken): { label: string; key: string; value: string }[] {
  const fields = t.form?.body ? allFields(t.form.body) : [];
  const out: { label: string; key: string; value: string }[] = [];
  const seen = new Set<string>();
  // Answers with parts (an address, products) read as on the Submissions screen; plain ones stay the values receivers know.
  const plain = (v: unknown) => !v || typeof v !== "object";
  const show = (v: unknown, f?: Field) => (Array.isArray(v) && v.every(plain) ? v.join(", ") : typeof v === "boolean" ? (v ? "Yes" : "No") : plain(v) ? String(v) : answerText({ key: f?.key ?? "", label: "", field: f }, v));
  for (const f of fields) {
    const v = t.submission.values[f.key];
    if (v === undefined || v === null || v === "") continue;
    out.push({ label: f.label || f.key, key: f.key, value: show(v, f) });
    seen.add(f.key);
  }
  // Answers to fields removed since keep their key as the label.
  for (const [k, v] of Object.entries(t.submission.values)) if (!seen.has(k) && v !== undefined && v !== null && v !== "") out.push({ label: k, key: k, value: show(v) });
  return out;
}

/** The JSON a webhook gets. Stable: receivers build on it. */
export function webhookBody(t: Taken) {
  return {
    event: "form.submitted",
    delivery_id: t.delivery.id,
    submission_id: t.submission.id,
    submitted_at: t.submission.created_at,
    test: t.submission.test,
    form: { id: t.form?.id ?? null, name: t.form?.name ?? null, version: t.submission.form_version },
    answers: t.submission.values,
    fields: labeled(t),
    meta: t.submission.hidden,
    contact: t.contact,
  };
}

/** Header value for a webhook: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">. */
export function signature(secret: string, body: string, at = Math.floor(Date.now() / 1000)): string {
  return `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${body}`).digest("hex")}`;
}

// Connectors turn a failed call into the contact's error message; these mean the tool was down, slow or busy.
const TRANSIENT = /trying again later|answered (5\d\d|429|408)|rate limit|socket|ECONN|ETIMEDOUT|EAI_AGAIN|fetch failed|network|timed? ?out|Stopped/i;

const transient = (status: number) => status === 408 || status === 425 || status === 429 || status >= 500;
const retryAfter = (res: Response) => {
  const n = Number(res.headers.get("retry-after"));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 21_600) : undefined;
};

async function post(url: string, body: string, headers: Record<string, string>, fetcher: typeof fetch): Promise<Result | Response> {
  try {
    return await fetcher(url, { method: "POST", headers: { "content-type": "application/json", "user-agent": "Claritia-Forms/1", ...headers }, body, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    return { status: "retry", error: (e as Error).name === "TimeoutError" ? "No response within 15 seconds." : `Couldn't reach it: ${(e as Error).message}`.slice(0, 300) };
  }
}

function recordUrl(kind: string, account: string | null, externalId: string, secret: (k: string) => string): string | undefined {
  if (kind === "hubspot" && account && /^\d+$/.test(account)) return `https://app.hubspot.com/contacts/${account}/record/0-1/${externalId}`;
  if (kind === "salesforce") {
    const u = secret("instance_url");
    if (/^https:\/\/[a-z0-9.-]+\.(salesforce|force)\.com$/i.test(u) && /^[A-Za-z0-9]{15,18}$/.test(externalId)) return `${u}/${externalId}`;
  }
  return undefined;
}

async function toSource(t: Taken, d: SendDeps): Promise<Result> {
  const dep = await deps(d.run, t.destination.source_id!);
  // CRMs are on Growth and up, Salesforce on Scale.
  const skip = dep && (await planSkip(t, d, dep.ctx.source.kind));
  if (skip) return skip;
  // Sheets and databases take every fill, with or without an email (docs/integrations-plan.md step 2).
  if (dep?.connector.append) return toRow(t, dep);
  // Chat tools alert on every fill too (Next step 5).
  if (dep?.connector.alert) return toAlert(t, dep);
  // Documents: one per fill from the picked template (Next step 11).
  if (dep?.connector.document) return toDocument(t, dep);
  // Product analytics get every fill as an event (Next step 8).
  if (dep?.connector.event) return toEvent(t, dep);
  // File tools copy every fill's uploads (Next step 9).
  if (dep?.connector.copy) return toCopy(t, dep, d);
  // A sheet whose sign-in is gone still owes this fill a row, contact or not.
  if (!dep && (t.contact || targetOf(t.destination.config))) return { status: "failed", error: `Connect ${t.destination.name} again.` };
  if (!t.contact || !dep) return { status: "skipped", reason: "No contact to send." };
  if (!dep.connector.push) return { status: "failed", error: `${t.destination.name} doesn't accept new contacts from Claritia yet.` };
  if (dep.ctx.source.status === "paused") return { status: "retry", error: `${t.destination.name} is paused in Settings › Tools.`, retryAfterS: 1800 };
  const outcome = new Map<string, PushOutcome>();
  try {
    const linked = linkedFields(t, dep.ctx.source.id);
    // "Never" may still fill a record this delivery makes: was the contact linked to one before?
    const rules = rulesOf(t.destination.config);
    // Email tools join the destination's list, with its tags (docs/integrations-plan.md step 1).
    const pick = listOf(t.destination.config);
    if (dep.connector.audiences && !pick.list) return { status: "failed", error: "Select a list in the form's Sync tab." };
    const base = pushOptions(rules, t.submission.consent?.given === true);
    const options = dep.connector.audiences ? { ...(base ?? { marketing: t.submission.consent?.given === true }), list: pick.list!.id, tags: pick.tags } : base;
    const checkDuplicate = rules?.match === "email_name" && !t.delivery.allow_duplicate && !!dep.connector.similar && !!t.contact.first_name && !!t.contact.last_name && !!t.contact.company_domain;
    const wasLinked = linked.some((f) => (f.overwrite ?? rules?.exists) === "never") || checkDuplicate
      ? !!(await call<{ external_id: string | null }[]>(dep.rpc, "push_candidates", { p_source: dep.ctx.source.id, p_after: null, p_limit: 1, p_ids: [t.contact.id] }))[0]?.external_id
      : true;
    // Not linked yet: someone with the same name at the same company domain may already be there under another email.
    if (checkDuplicate && !wasLinked) {
      const email = (t.contact.email ?? "").toLowerCase();
      const hits = (await dep.connector.similar!(dep.ctx, { first: t.contact.first_name!, last: t.contact.last_name!, domain: t.contact.company_domain! })).filter((x) => (x.email ?? "").toLowerCase() !== email);
      if (hits.length) {
        const h = hits[0]!;
        return { status: "failed", error: `${DUPLICATE} in ${t.destination.name}: ${h.name}${h.email ? ` (${h.email})` : ""}. Create anyway, or update that record in ${t.destination.name}.`.slice(0, 500) };
      }
    }
    await push(dep, { ids: [t.contact.id], force: true, outcome, options });
    let o = outcome.get(t.contact.id);
    let gone = false;
    // Deleted on their side since we last linked it: the link is gone now, so this sends it again as new.
    if (o?.gone) {
      gone = true;
      outcome.clear();
      await push(dep, { ids: [t.contact.id], force: true, outcome, options });
      o = outcome.get(t.contact.id);
    }
    if (!o) return { status: "retry", error: "The contact wasn't ready to send." };
    if (o.skipped) return { status: "skipped", reason: o.skipped };
    if (o.error) return TRANSIENT.test(o.error) ? { status: "retry", error: o.error } : { status: "failed", error: o.error };
    const notes = linked.length && o.externalId ? await toCrmFields(t, dep, o.externalId, !wasLinked || gone) : [];
    return {
      status: "done",
      externalId: o.externalId,
      externalUrl: o.externalId ? (dep.connector.link?.(dep.ctx.source, o.externalId, dep.ctx.secret) ?? recordUrl(dep.ctx.source.kind, dep.ctx.source.account, o.externalId, dep.ctx.secret)) : undefined,
      ...(notes.length ? { notes } : {}),
    };
  } catch (e) {
    if (e instanceof AuthError) return { status: "failed", error: `Sign in to ${t.destination.name} again: ${e.message}`.slice(0, 500) };
    if (e instanceof RateLimited) return { status: "retry", error: e.message, retryAfterS: e.retryAfterS };
    return { status: "retry", error: String((e as Error).message ?? e).slice(0, 500) };
  }
}

/** The alert a chat tool gets for a fill: the Slack alert's line and rows, and a link to the form in Claritia. */
export function fillNote(t: Taken) {
  const name = t.form?.name ?? "A form";
  const who = t.contact ? [t.contact.first_name, t.contact.last_name].filter(Boolean).join(" ") || t.contact.email : null;
  return { title: `${t.submission.test ? "[Test] " : ""}New submission on ${name}${who ? `: ${who}` : ""}`, rows: labeled(t), ...(t.form?.id ? { link: `${APP_URL}/forms/${t.form.id}` } : {}) };
}

/** One alert to a Teams channel or a Discord channel. A refusal that won't change says what to do; the rest retries. */
/**
 * A fill's uploads, copied into a folder named after the fill in the destination's folder. A run again finds what's
 * there by name first; a file that's gone from Claritia or a folder that's gone there fails with what to do.
 */
async function toCopy(t: Taken, dep: Deps, d: SendDeps): Promise<Result> {
  const ids = new Set(uploadIds(Object.values(t.submission.values).flat()));
  if (!ids.size) return { status: "skipped", reason: "No files on this submission." };
  try {
    const ups = ((await call<{ id: string; path: string; name: string; kind: string }[] | null>(dep.rpc, "form_uploads_of", { p_sid: t.submission.id })) ?? []).filter((u) => ids.has(u.id));
    if (!ups.length) return { status: "skipped", reason: "No files on this submission." };
    const files: CopyFile[] = [];
    for (const u of ups) files.push({ name: u.name, type: u.kind, bytes: await readUpload(u.path, d.fetcher) });
    // Two files with one name each keep theirs: the second gets its upload's first characters.
    const seen = new Set<string>();
    for (const f of files) {
      if (seen.has(f.name)) f.name = f.name.replace(/(\.[^.]*)?$/, (ext) => ` ${ups[files.indexOf(f)]!.id.slice(0, 6)}${ext}`);
      seen.add(f.name);
    }
    const r = await dep.connector.copy!(dep.ctx, targetOf(t.destination.config), { folder: fillFolder(t.form?.name ?? "Form", t.submission.created_at, t.submission.id), files });
    return { status: "done", externalId: r.id.slice(0, 200), ...(r.url ? { externalUrl: r.url } : {}) };
  } catch (e) {
    if (isRefusal(e)) return { status: "failed", error: `${(e as Error).message}${dep.ctx.source.kind === "s3" ? " Check it in Settings › Integrations." : " Select another folder in the form's Sync tab."}`.slice(0, 500) };
    if (e instanceof AuthError) return { status: "failed", error: `Sign in to ${t.destination.name} again: ${e.message}`.slice(0, 500) };
    if (e instanceof RateLimited) return { status: "retry", error: e.message, retryAfterS: e.retryAfterS };
    const status = (e as { status?: number }).status;
    if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) return { status: "failed", error: String((e as Error).message).slice(0, 500) };
    return { status: "retry", error: String((e as Error).message ?? e).slice(0, 500) };
  }
}

async function toAlert(t: Taken, dep: Deps): Promise<Result> {
  const target = targetOf(t.destination.config);
  try {
    await dep.connector.alert!(dep.ctx, target, fillNote(t));
    return { status: "done" };
  } catch (e) {
    if (isRefusal(e)) return { status: "failed", error: `${(e as Error).message}${dep.ctx.source.kind === "teams" ? " Select it in the form's Sync tab." : ""}`.slice(0, 500) };
    if (e instanceof AuthError) return { status: "failed", error: `Sign in to ${t.destination.name} again: ${e.message}`.slice(0, 500) };
    if (e instanceof RateLimited) return { status: "retry", error: e.message, retryAfterS: e.retryAfterS };
    return { status: "retry", error: String((e as Error).message ?? e).slice(0, 500) };
  }
}

/** The fill as a document gets it: the person and each answer by its label. */
export function docFill(t: Taken): DocFill {
  const c = t.contact;
  return {
    id: t.submission.id,
    at: t.submission.created_at,
    form: t.form?.name ?? "Form",
    email: c?.email ?? null,
    name: c ? [c.first_name, c.last_name].filter(Boolean).join(" ") || null : null,
    fields: labeled(t),
  };
}

/** One document from the template; a tool still making it is tried again shortly; a refusal says what to do. */
async function toDocument(t: Taken, dep: Deps): Promise<Result> {
  const target = targetOf(t.destination.config);
  if (!target) return { status: "failed", error: "Select the template in the form's Sync tab." };
  if (dep.ctx.source.status === "paused") return { status: "retry", error: `${t.destination.name} is paused in Settings › Tools.`, retryAfterS: 1800 };
  try {
    const r = await dep.connector.document!(dep.ctx, target, docFill(t), { retry: t.delivery.attempts > 1 });
    if ("wait" in r) return { status: "retry", error: r.reason, retryAfterS: r.wait };
    return { status: "done", externalId: r.externalId, ...(r.url ? { externalUrl: r.url } : {}), ...(r.notes?.length ? { notes: r.notes } : {}) };
  } catch (e) {
    if (isRefusal(e)) return { status: "failed", error: String((e as Error).message).slice(0, 500) };
    if (e instanceof AuthError) return { status: "failed", error: `Sign in to ${t.destination.name} again: ${e.message}`.slice(0, 500) };
    if (e instanceof RateLimited) return { status: "retry", error: e.message, retryAfterS: e.retryAfterS };
    const msg = String((e as Error).message ?? e).slice(0, 500);
    return TRANSIENT.test(msg) ? { status: "retry", error: msg } : { status: "failed", error: msg };
  }
}

/** A fill as an analytics event: its id to dedupe on, the person's email as their id, answers by label and where it came from. */
export function fillEvent(t: Taken): AnalyticsEvent {
  const c = t.contact;
  const traits = c ? Object.fromEntries(Object.entries({ first_name: c.first_name, last_name: c.last_name, title: c.title, company: c.company, country: c.country }).filter(([, v]) => !!v)) as Record<string, string> : undefined;
  const from = Object.fromEntries(Object.entries(t.submission.hidden ?? {}).filter(([k, v]) => /^(utm_[a-z]+|page|referrer|gclid|fbclid)$/.test(k) && typeof v === "string"));
  return {
    id: t.submission.id,
    name: "Form Submitted",
    userId: c?.email ?? null,
    at: t.submission.created_at,
    props: { form_id: t.form?.id ?? null, form_name: t.form?.name ?? null, ...(t.submission.test ? { test: true } : {}), ...from, answers: Object.fromEntries(labeled(t).map((r) => [r.label, r.value])) },
    ...(traits && Object.keys(traits).length ? { traits } : {}),
  };
}

/** One event to Segment, PostHog, Mixpanel or Amplitude. A wrong key stops; down, slow or rate limited tries again. */
async function toEvent(t: Taken, dep: Deps): Promise<Result> {
  try {
    await dep.connector.event!(dep.ctx, fillEvent(t));
    return { status: "done" };
  } catch (e) {
    const status = (e as { status?: number }).status ?? 0;
    if (e instanceof AuthError || status === 401 || status === 403) return { status: "failed", error: `Sign in to ${t.destination.name} again: check its key in Settings › Integrations.` };
    if (e instanceof RateLimited) return { status: "retry", error: e.message, retryAfterS: e.retryAfterS };
    if (status >= 400 && status < 500 && status !== 408 && status !== 429) return { status: "failed", error: `${t.destination.name}: ${(e as Error).message}`.slice(0, 500) };
    return { status: "retry", error: String((e as Error).message ?? e).slice(0, 500) };
  }
}

/** A row per fill in a spreadsheet, table or database; a run after a timeout finds its row instead of adding one. */
async function toRow(t: Taken, dep: Deps): Promise<Result> {
  const target = targetOf(t.destination.config);
  if (!target) return { status: "failed", error: "Select where rows go in the form's Sync tab." };
  if (dep.ctx.source.status === "paused") return { status: "retry", error: `${t.destination.name} is paused in Settings › Tools.`, retryAfterS: 1800 };
  try {
    const row = fillRow({ id: t.submission.id, created_at: t.submission.created_at, values: t.submission.values ?? {}, hidden: (t.submission.hidden ?? {}) as Record<string, string> }, { name: t.form?.name ?? "Form", body: t.form?.body ?? null });
    // Work tools (Next step 10) name the person and link back to the fill's form.
    const person = t.contact ? { email: t.contact.email, name: [t.contact.first_name, t.contact.last_name].filter(Boolean).join(" ") || null } : null;
    const r = await dep.connector.append!(dep.ctx, target, row, { retry: t.delivery.attempts > 1, person, ...(t.form?.id ? { link: `${APP_URL}/forms/${t.form.id}` } : {}) });
    const url = r.url ?? dep.connector.link?.(dep.ctx.source, r.externalId, dep.ctx.secret) ?? target.url;
    return { status: "done", externalId: r.externalId, ...(url ? { externalUrl: url } : {}) };
  } catch (e) {
    if (e instanceof AuthError) return { status: "failed", error: `Sign in to ${t.destination.name} again: ${e.message}`.slice(0, 500) };
    if (e instanceof RateLimited) return { status: "retry", error: e.message, retryAfterS: e.retryAfterS };
    const msg = String((e as Error).message ?? e).slice(0, 500);
    return TRANSIENT.test(msg) ? { status: "retry", error: msg } : { status: "failed", error: msg };
  }
}

/** The form's fields linked to a property on this CRM source. */
function linkedFields(t: Taken, sourceId: string) {
  return t.form?.body ? allFields(t.form.body).filter((f) => !isContent(f.type) && f.crm?.source === sourceId) : [];
}

/**
 * Answers linked to CRM properties, after the contact landed (src/lib/sources/properties.ts). What the CRM can't
 * take is skipped and logged with why, and the delivery still counts as done: the contact is there. A CRM that's
 * down or busy throws, so the whole delivery tries again (the contact push is skipped then: nothing changed).
 */
async function toCrmFields(t: Taken, dep: Deps, externalId: string, isNew: boolean): Promise<string[]> {
  const src = dep.ctx.source;
  if (!isCrmVendor(src.kind) || !t.form?.body || !t.contact) return [];
  // The field list tells a deleted property from a bad value; when it can't be read, the CRM's answer decides.
  const props = await listProperties(dep.ctx).catch((e) => {
    if (e instanceof AuthError) throw e;
    return null;
  });
  const plan = crmPlan(t.form.body, t.submission.values, src.id, src.kind, props, rulesOf(t.destination.config));
  const r = await sendCrmFields(dep.ctx, src.kind, { id: externalId, localId: t.contact.id, email: t.contact.email, isNew }, plan.send, props);
  const skipped = [...plan.skip, ...r.skip];
  if (skipped.length)
    await call(dep.rpc, "sync_log_add", {
      p_source: src.id,
      p_rows: skipped.map((s) => ({ direction: "out", object: "contact", local_id: t.contact!.id, external_id: externalId, action: "error", fields: [s.property], error: `${s.label}: ${s.reason}`.slice(0, 1000) })),
    });
  return skipped.map((s) => `${s.label}: ${s.reason}`);
}

async function toSlack(t: Taken, d: SendDeps): Promise<Result> {
  const name = t.form?.name ?? "A form";
  const who = t.contact ? [t.contact.first_name, t.contact.last_name].filter(Boolean).join(" ") || t.contact.email : null;
  return slackNote(t.sealed, `${t.submission.test ? "[Test] " : ""}New submission on ${name}${who ? `: ${who}` : ""}`, labeled(t), d.fetcher);
}

/** One message to a form's Slack destination: a bold line and up to 20 labeled rows. */
export async function slackNote(sealed: string | null, text: string, rows: { label: string; value: string }[], fetcher: typeof fetch = fetch): Promise<Result> {
  const { url } = JSON.parse(unseal(sealed ?? "")) as { url?: string };
  if (!url || !/^https:\/\/hooks\.slack\.com\/services\//.test(url)) return { status: "failed", error: "Add the Slack webhook address again." };
  const r = rows.slice(0, 20);
  const body = JSON.stringify({
    text,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: `*${esc(text)}*` } },
      ...(r.length ? [{ type: "section", fields: r.slice(0, 10).map((x) => ({ type: "mrkdwn", text: `*${esc(x.label)}*\n${esc(x.value).slice(0, 500)}` })) }] : []),
      ...(r.length > 10 ? [{ type: "section", fields: r.slice(10, 20).map((x) => ({ type: "mrkdwn", text: `*${esc(x.label)}*\n${esc(x.value).slice(0, 500)}` })) }] : []),
    ],
  });
  const res = await post(url, body, {}, fetcher);
  if (!(res instanceof Response)) return res;
  if (res.ok) return { status: "done" };
  const why = (await res.text().catch(() => "")).slice(0, 200);
  if (transient(res.status)) return { status: "retry", error: `Slack answered ${res.status}.`, retryAfterS: retryAfter(res) };
  return { status: "failed", error: /no_service|invalid_token|channel_not_found|action_prohibited/.test(why) ? "The Slack webhook was removed. Add it again." : `Slack answered ${res.status}: ${why}` };
}

/** Slack mrkdwn: the three characters it reads as control text. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function toWebhook(t: Taken, d: SendDeps): Promise<Result> {
  const { url, secret } = JSON.parse(unseal(t.sealed ?? "")) as { url?: string; secret?: string };
  let u: URL;
  try {
    u = new URL(url ?? "");
  } catch {
    return { status: "failed", error: "Add the webhook address again." };
  }
  if (u.protocol !== "https:" || u.username || u.password) return { status: "failed", error: "Webhooks need an https:// address." };
  if (await hostIsPrivate(u.hostname, d.resolve)) return { status: "failed", error: "That address is on a private network." };
  const body = JSON.stringify(webhookBody(t));
  const res = await post(u.href, body, { "x-claritia-delivery": t.delivery.id, "x-claritia-event": "form.submitted", ...(secret ? { "x-claritia-signature": signature(secret, body) } : {}) }, d.fetcher ?? safeFetch);
  if (!(res instanceof Response)) return res;
  if (res.ok) return { status: "done" };
  if (res.status >= 300 && res.status < 400) return { status: "failed", error: `It answered ${res.status} (a redirect). Use the final address.` };
  if (transient(res.status)) return { status: "retry", error: `It answered ${res.status}.`, retryAfterS: retryAfter(res) };
  return { status: "failed", error: `It answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}` };
}

export async function sendDelivery(t: Taken, d: SendDeps): Promise<Result> {
  try {
    if (t.destination.kind === "source") return await toSource(t, d);
    if (t.destination.kind === "slack") return await toSlack(t, d);
    if (t.destination.kind === "webhook") return await toWebhook(t, d);
    return { status: "failed", error: "Unknown destination." };
  } catch (e) {
    // A secret that won't unseal won't unseal next time either.
    if (/secret is not in a format|Unsupported state|unable to authenticate/i.test(String((e as Error).message))) return { status: "failed", error: "Add this destination's address again." };
    return { status: "retry", error: String((e as Error).message ?? e).slice(0, 500) };
  }
}
