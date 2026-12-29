// What stops a workflow from going live, in words (like src/lib/router/check.ts). The editor shows these as you
// build; Make live refuses while any is left. `cleanBody` makes stored or sent JSON safe to use.

import { mergeGaps, unknownFields } from "./merge.ts";
import { linksWork, placeholdersIn } from "../emails/sendCheck.ts";
import { isContentSid, TEXT_MAX } from "../texts/words.ts";
import { emailText } from "../design/email/compile.ts";
import { readEmailDoc, type EmailDoc } from "../design/email/doc.ts";
import { cleanTo, DEFAULT_NOTIFY } from "../forms/notify.ts";
import { countSteps, maxDepth, pathsOf, walk } from "./tree.ts";
import { brokenFields, emailWords, isTx, txEmails } from "./tx.ts";
import type { Cond } from "../router/types.ts";
import { dateMissed } from "./times.ts";
import { APP_EVENTS, LIMITS, OLD_TRIGGERS, STOP_SIGNALS, emptyBody, type AppEvent, type Body, type Step, type WaitEvent } from "./types.ts";

export type Problem = { step: string | null; text: string };

const https = (u: string) => {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && !x.username && !x.password;
  } catch {
    return false;
  }
};

/** A button's link: an https:// address, or in a transactional email one detail the app sends, like {{event.reset_link}}. */
const DETAIL_LINK = /^\{\{\s*(event\.)?[a-z_][a-z0-9_]{0,60}\s*\}\}$/i;
const opens = (u: string, tx: boolean) => https(u) || (tx && DETAIL_LINK.test(u.trim()));

export const LATE_REPLY = "Move this before the delay, or use a follow-up email";

/** The thank-you emails that come after a delay. */
export function lateReplies(steps: Step[]): string[] {
  const out: string[] = [];
  const visit = (list: Step[], waited: boolean): boolean => {
    let w = waited;
    for (const s of list) {
      if (s.kind === "reply" && w) out.push(s.id);
      const inside = pathsOf(s).map(([, l]) => visit(l, w || s.kind === "wait_until"));
      w = w || s.kind === "wait" || s.kind === "wait_until" || inside.some(Boolean);
    }
    return w;
  };
  visit(steps, false);
  return out;
}

export function problems(body: Body): Problem[] {
  const out: Problem[] = [];
  const t = body.trigger;
  const need = (ok: boolean, text: string) => {
    if (!ok) out.push({ step: null, text });
  };
  if (t.kind === "product") need(t.events.length > 0, "Select the trigger events");
  if (t.kind === "event") need(!!t.name, "Enter the trigger event name");
  if (!body.steps.length) out.push({ step: null, text: "Add a step" });
  if (countSteps(body.steps) > LIMITS.steps) out.push({ step: null, text: `Up to ${LIMITS.steps} steps` });
  if (maxDepth(body.steps) > LIMITS.depth) out.push({ step: null, text: `Paths can be nested up to ${LIMITS.depth} levels` });
  const tx = txEmails(body);
  if (isTx(body) && !tx.size && body.steps.length) out.push({ step: null, text: "Add an email that sends immediately, or turn off Transactional" });
  const ids = new Set<string>();
  walk(body.steps, (s) => {
    if (ids.has(s.id)) out.push({ step: s.id, text: "Two steps have the same ID" });
    ids.add(s.id);
    for (const text of stepProblems(s, tx.has(s.id))) out.push({ step: s.id, text });
  });
  // A thank-you answers what the person just did. After a delay it's a follow-up, and those carry an unsubscribe link.
  for (const id of lateReplies(body.steps)) out.push({ step: id, text: LATE_REPLY });
  return out;
}

/**
 * What the trigger points at that's gone (docs/email-unify-plan.md, E1): a form that was deleted. The engine never
 * matches a deleted id, so the workflow would wait forever; the editor keeps Publish off until it's fixed.
 */
export function goneProblems(body: Body, known: { forms?: Record<string, string> }): Problem[] {
  const t = body.trigger;
  const gone = (ids: string[], by?: Record<string, string>) => (by ? ids.filter((id) => !by[id]) : []);
  if (t.kind === "form") {
    const n = gone(t.forms, known.forms).length;
    if (n) return [{ step: null, text: n === t.forms.length ? (n === 1 ? "The trigger form was deleted. Select a form." : "The trigger forms were deleted. Select a form.") : "A trigger form was deleted. Remove it." }];
  }
  return [];
}

/** What stops an email built with blocks from going out (the parts of the design check that don't need its styles). */
export function docProblems(doc: EmailDoc, tx = false): string[] {
  const out: string[] = [];
  const blocks = doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));
  const says = (b: (typeof blocks)[number]) => (b.type === "text" ? !!b.html.replace(/<[^>]*>|&nbsp;/g, "").trim() : b.type !== "footer" && b.type !== "divider" && b.type !== "spacer");
  if (!blocks.some(says)) out.push("Write the email");
  for (const b of blocks) {
    if ((b.type === "button" || b.type === "product" || b.type === "event") && !opens(b.url, tx)) out.push("The button needs an https:// link");
    if (b.type === "text" && !linksWork(b.html)) out.push("A link in the text has no valid URL");
    if ((b.type === "image" || b.type === "video") && !(b.type === "image" ? b.src : b.thumb)) out.push("Add the image or remove its block");
  }
  // The Footer block is added for you when there's none (withFooter in stepEmails.ts).
  return [...new Set(out)];
}

const HALF_DAY_MS = 43_200_000;

/** `tx`: the email is transactional, so a field without a fallback is a detail the app must send, not a gap. */
export function stepProblems(s: Step, tx = false): string[] {
  const out: string[] = [];
  switch (s.kind) {
    case "email": {
      const e = s.email;
      if (!e.subject.trim()) out.push("Write a subject");
      if (e.doc) out.push(...docProblems(e.doc, tx));
      else {
        if (!e.paragraphs.some((p) => p.trim())) out.push("Write the email");
        if (e.cta_label.trim() && !opens(e.cta_url, tx)) out.push("The button needs an https:// link");
      }
      const said = tx ? [] : [e.subject, e.preheader, ...(e.doc ? [e.doc.settings.preheader, emailText(e.doc)] : [...e.paragraphs, e.cta_label])];
      const unknown = said.flatMap(unknownFields);
      if (unknown.length) out.push(`${unknown[0]} isn't a field. Use one such as {{first_name|there}}`);
      const gaps = said.flatMap(mergeGaps).filter((g) => !unknown.includes(g) && !/\{\{\s*(unsubscribe_url|company_address)\s*\}\}/.test(g));
      if (gaps.length) out.push(`Add a fallback to ${gaps[0]}, such as {{first_name|there}}`);
      const broken = tx ? brokenFields(emailWords(e)) : [];
      if (broken.length) out.push(`${broken[0]} can't be filled. Use letters, numbers and _, such as {{order_id}}`);
      // A blank a template or Tia left, like "[date]": the same stop a one-time send has.
      const left = placeholdersIn([e.subject, e.preheader, ...(e.doc ? [emailText(e.doc)] : [...e.paragraphs, e.cta_label])].join("\n"));
      if (left.length) out.push(`Fill in ${left.slice(0, 3).join(", ")}${left.length > 3 ? ` and ${left.length - 3} more` : ""}`);
      // No Approve: Publish shows every email once, and that's the look before anything goes.
      break;
    }
    case "reply":
      if (!s.subject.trim()) out.push("Write a subject");
      if (!s.body.trim()) out.push("Write the message");
      break;
    case "team":
      if (!s.to.length) out.push("Add an address");
      break;
    case "wait":
      if (s.date === "") out.push("Select the event date");
      // Half a day of slack: it may still be that day further west.
      else if (dateMissed(s, Date.now() - HALF_DAY_MS, null)) out.push("The event date has passed. Select a new date.");
      else if (s.date === undefined && s.days <= 0 && s.hours <= 0 && !s.at && !s.weekday?.length) out.push("Set the wait time");
      break;
    case "wait_until":
      if (s.days <= 0) out.push("Set the maximum wait");
      break;
    case "branch":
      if (!s.conds.length) out.push("Add a condition");
      break;
    case "split":
      if (s.percent <= 0 || s.percent >= 100) out.push("Select a split between 1 and 99%");
      break;
    case "slack":
      if (!s.text.trim()) out.push("Write the message");
      break;
    case "webhook":
      if (!https(s.url)) out.push("Webhooks need an https:// address");
      break;
    case "sms": {
      if (!s.text.trim()) out.push("Write the text");
      if (s.text.length > TEXT_MAX) out.push(`Text must be under ${TEXT_MAX} characters`);
      const unknown = unknownFields(s.text);
      if (unknown.length) out.push(`${unknown[0]} isn't a field. Use one such as {{first_name|there}}`);
      const gaps = mergeGaps(s.text).filter((g) => !unknown.includes(g));
      if (gaps.length) out.push(`Add a fallback to ${gaps[0]}, such as {{first_name|there}}`);
      if (s.fallback && !s.fallback.subject.trim()) out.push("Write the email's subject");
      break;
    }
    case "chat":
      if (!s.source) out.push("Select Teams or Discord");
      if (!s.text.trim()) out.push("Write the message");
      break;
    case "event":
      if (!s.source) out.push("Select Segment, PostHog, Mixpanel or Amplitude");
      if (!s.name.trim()) out.push("Enter the event name");
      break;
    case "whatsapp":
      if (!isContentSid(s.template)) out.push("Paste the template's Content SID (HX and 32 characters)");
      if (s.vars.some((v) => mergeGaps(v).length)) out.push("Add a fallback to each variable, such as {{first_name|there}}");
      break;
  }
  return out;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), lo), hi) : dflt;
};
// A calendar date, or "" for one still to pick. Matches "2027-03-04", rejects "2027-3-4" and "2027-02-31".
// https://regex101.com/?regex=%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24&testString=2027-03-04
const isDate = (v: unknown): v is string => v === "" || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v));
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 80)).slice(0, 50) : []);

/**
 * Whether a stored body starts on a trigger of a removed part (a meeting, a form with no booking): such a workflow is
 * hidden from the lists and never runs.
 */
export function removedTrigger(raw: unknown): boolean {
  const t = raw && typeof raw === "object" ? (raw as { trigger?: { kind?: unknown } }).trigger : null;
  return OLD_TRIGGERS.includes(String(t?.kind ?? ""));
}

/** A stored or sent body, made safe: unknown kinds dropped, strings and numbers held to their limits. */
export function cleanBody(raw: unknown): Body {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const base = emptyBody();
  const t = (r.trigger && typeof r.trigger === "object" ? r.trigger : base.trigger) as Record<string, unknown>;
  const trigger = cleanTrigger(t) ?? base.trigger;
  const entry = (r.entry && typeof r.entry === "object" ? r.entry : {}) as Record<string, unknown>;
  const tx = trigger.kind === "event" && r.tx && typeof r.tx === "object" ? { hide: (r.tx as { hide?: unknown }).hide !== false } : null;
  const only = !tx && r.only && typeof r.only === "object" ? (r.only as Record<string, unknown>) : null;
  return {
    trigger,
    steps: cleanSteps(r.steps, 0),
    // The one exit condition, "meeting booked", went with Scheduling: a saved one is dropped.
    goals: [],
    entry: { mode: entry.mode === "repeat" ? "repeat" : "once", gapDays: num(entry.gapDays, 1, 365, 30) },
    ...(only && Array.isArray(only.conds) && only.conds.length ? { only: { match: only.match === "any" ? "any" : "all", conds: (only.conds as Cond[]).slice(0, 10) } } : {}),
    // A transactional workflow answers someone's own action, so nothing ends it early. An empty list is kept: it says
    // this is a complete workflow that runs to its last email.
    ...(!tx && Array.isArray(r.stopOn) ? { stopOn: STOP_SIGNALS.filter((x) => (r.stopOn as unknown[]).includes(x)) } : {}),
    ...(tx ? { tx } : {}),
  } as Body;
}

function cleanTrigger(t: Record<string, unknown>): Body["trigger"] | null {
  switch (t.kind) {
    case "form":
      return { kind: "form", forms: ids(t.forms) };
    case "routed":
      return { kind: "routed", result: t.result === "unassigned" ? "unassigned" : t.result === "routed" ? "routed" : "any" };
    case "clicked":
      return { kind: "clicked", emails: ids(t.emails) };
    case "list":
      return { kind: "list", lists: ids(t.lists).slice(0, 20) };
    case "product": {
      const known = new Set<string>(APP_EVENTS.map((e) => e.id));
      return { kind: "product", events: ids(t.events).filter((e) => known.has(e)) as AppEvent[] };
    }
    case "event": {
      const name = typeof t.name === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(t.name.trim()) ? t.name.trim() : "";
      const where = (Array.isArray(t.where) ? t.where : [])
        .slice(0, 10)
        .filter((c): c is Cond => !!c && typeof c === "object" && typeof (c as Cond).field === "string" && /^[A-Za-z0-9_]{1,60}$/.test((c as Cond).field) && typeof (c as Cond).op === "string");
      return { kind: "event", name, ...(where.length ? { where } : {}) };
    }
    default:
      return null;
  }
}

// Steps of removed parts (Enrich, Qualify, Update field, Add to list, Create task, Push to CRM, and Scheduling's
// meeting emails) are dropped.
const KINDS = new Set(["email", "reply", "team", "wait", "wait_until", "branch", "split", "route", "slack", "webhook", "sms", "whatsapp", "chat", "event", "exit"]);
const WAIT_EVENTS = new Set(["email.clicked", "form.submitted"]);
/**
 * A saved "Wait for a booked meeting" (Scheduling was removed) keeps its event: no meeting is booked any more, so it
 * takes its No path when the time is up.
 */
const OLD_WAIT_EVENT = "meeting.booked";

function cleanSteps(raw: unknown, depth: number): Step[] {
  if (!Array.isArray(raw) || depth > 4) return [];
  return raw
    .slice(0, 60)
    .map((x) => cleanStep(x, depth))
    .filter((s): s is Step => !!s);
}

function cleanStep(x: unknown, depth: number): Step | null {
  const s = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const id = typeof s.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(s.id) ? s.id : null;
  if (!id || !KINDS.has(String(s.kind))) return null;
  switch (s.kind) {
    case "email": {
      const e = (s.email && typeof s.email === "object" ? s.email : {}) as Record<string, unknown>;
      return {
        id,
        kind: "email",
        email: {
          subject: str(e.subject, 200),
          preheader: str(e.preheader, 200),
          paragraphs: (Array.isArray(e.paragraphs) ? e.paragraphs : []).map((p) => str(p, 2000)).slice(0, 12),
          cta_label: str(e.cta_label, 60),
          cta_url: str(e.cta_url, 1000),
          // Built with blocks: read safely. HTML blocks stay here; publishing allows them from owners only.
          ...(e.doc && typeof e.doc === "object" ? { doc: readEmailDoc(e.doc, { allowHtml: true }) } : {}),
        },
        from: s.from === "owner" ? "owner" : "team",
        approved: s.approved === true,
        ...(s.ai === true ? { ai: true } : {}),
        ...(Array.isArray(s.notes) ? { notes: s.notes.map((n) => str(n, 300)).slice(0, 10) } : {}),
        ...(typeof s.tx === "boolean" ? { tx: s.tx } : {}),
      };
    }
    // What someone typed stays as typed while they write; the emails fill an empty subject in.
    case "reply":
      return { id, kind: "reply", from: s.from === "owner" ? "owner" : "team", subject: str(s.subject, 200), body: str(s.body, 5000), workOnly: s.workOnly === true };
    case "team":
      return { id, kind: "team", to: cleanTo(s.to), subject: str(s.subject, 200) || DEFAULT_NOTIFY.subject, answers: s.answers !== false };
    case "wait":
      // A saved "before the meeting" wait (Scheduling was removed) waits its days and hours from the step before.
      return { id, kind: "wait", days: num(s.days, 0, 365, 1), hours: num(s.hours, 0, 23, 0), ...(Array.isArray(s.weekday) && s.weekday.length ? { weekday: s.weekday.map(Number).filter((d) => d >= 0 && d <= 6) } : {}), ...(typeof s.at === "string" && /^\d{2}:\d{2}$/.test(s.at) ? { at: s.at } : {}), ...(isDate(s.date) ? { date: s.date, ...(s.late === "skip" ? { late: "skip" as const } : {}) } : {}) };
    case "wait_until":
      return {
        id,
        kind: "wait_until",
        event: (WAIT_EVENTS.has(String(s.event)) || s.event === OLD_WAIT_EVENT ? s.event : "email.clicked") as WaitEvent,
        days: num(s.days, 0, 90, 3),
        yes: cleanSteps(s.yes, depth + 1),
        no: cleanSteps(s.no, depth + 1),
      };
    case "branch":
      return { id, kind: "branch", match: s.match === "any" ? "any" : "all", conds: (Array.isArray(s.conds) ? (s.conds as Cond[]) : []).slice(0, 10), yes: cleanSteps(s.yes, depth + 1), no: cleanSteps(s.no, depth + 1) };
    case "split":
      return { id, kind: "split", percent: num(s.percent, 1, 99, 50), a: cleanSteps(s.a, depth + 1), b: cleanSteps(s.b, depth + 1) };
    case "slack":
      return { id, kind: "slack", to: str(s.to, 40) || "owner", text: str(s.text, 1000) };
    case "webhook":
      return { id, kind: "webhook", url: str(s.url, 1000) };
    case "sms": {
      const fb = s.fallback && typeof s.fallback === "object" ? (s.fallback as Record<string, unknown>) : null;
      return { id, kind: "sms", text: str(s.text, TEXT_MAX + 100), ...(fb ? { fallback: { subject: str(fb.subject, 200) } } : {}) };
    }
    case "event":
      return { id, kind: "event", source: str(s.source, 40), name: str(s.name, 120).trim() };
    case "chat": {
      const t = s.target && typeof s.target === "object" ? (s.target as Record<string, unknown>) : null;
      return { id, kind: "chat", source: str(s.source, 40), ...(t && str(t.id, 300) ? { target: { id: str(t.id, 300), name: str(t.name, 200) } } : {}), text: str(s.text, 1000) };
    }
    case "whatsapp":
      return { id, kind: "whatsapp", template: str(s.template, 40).trim(), vars: (Array.isArray(s.vars) ? s.vars : []).slice(0, 10).map((v) => str(v, 300)) };
    default:
      return { id, kind: s.kind } as Step;
  }
}

/** The steps an approved email change unapproves: an email whose words changed since it was approved. */
export function emailChanged(before: Step | undefined, after: Step): boolean {
  if (after.kind !== "email" || !before || before.kind !== "email") return false;
  return JSON.stringify(before.email) !== JSON.stringify(after.email);
}

export { pathsOf };
