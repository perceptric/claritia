// Campaigns as projects (219, docs/campaigns-notion-plan.md N5 and N6): the plain parts that the server, Tia's tools
// and the worker share. Cleaning a task change, plain text to and from editor JSON, how Tia's run on a task ends, the
// daily check's clock and words, and the alert email. Data only: no database, so the tests and the worker load it.

import { isUuid } from "../uuid.ts";
import { esc, page, type MailParts } from "../forms/notify.ts";
import { docFromText, docText } from "./doc.ts";
import { dayOf, PRIORITIES, TASK_STATUSES, type Alert, type DocJson, type Priority, type TaskStatus } from "./shape.ts";

const TEXT_MAX = 300;
const LABEL_MAX = 40;
const LABELS_MAX = 10;
const WAITS_MAX = 20;
export const TIA_NOTE_MAX = 2000;
export const DOC_BODY_MAX = 100_000;
const TITLE_MAX = 200;

/** A task change from a tool, a route or a screen: only what's given and valid. Assignee is "", "tia" or a user id. */
export type TaskChange = {
  text?: string;
  status?: TaskStatus;
  assignee?: string;
  starts_on?: string | null;
  due?: string | null;
  priority?: Priority;
  labels?: string[];
  item_id?: string | null;
  parent_id?: string | null;
  waits_on?: string[];
  tia_note?: string;
};

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined);
const idOrNull = (v: unknown): string | null | undefined => {
  if (v === null || v === "") return null;
  return typeof v === "string" && isUuid(v.trim()) ? v.trim() : undefined;
};
const words = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);
const NOBODY = new Set(["", "none", "nobody", "unassigned"]);

/** "tia", a user id, or "" for nobody; undefined when it's none of those (an email is looked up by the caller). */
export function assigneeOf(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim().toLowerCase();
  if (NOBODY.has(s)) return "";
  if (s === "tia") return "tia";
  return isUuid(s) ? s : undefined;
}

/** Whether a string looks like an email (one @ with text on both sides and a dot after it). */
export const looksLikeEmail = (s: string) => {
  const at = s.indexOf("@");
  return at > 0 && at === s.lastIndexOf("@") && s.indexOf(".", at) > at + 1 && !s.includes(" ");
};

export function cleanTaskChange(b: Record<string, unknown>): TaskChange {
  const text = words(b.text, TEXT_MAX);
  const labels = Array.isArray(b.labels)
    ? [...new Set(b.labels.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim().slice(0, LABEL_MAX)))].slice(0, LABELS_MAX)
    : undefined;
  const waits = Array.isArray(b.waits_on) ? [...new Set(b.waits_on.filter((x): x is string => typeof x === "string" && isUuid(x)))].slice(0, WAITS_MAX) : undefined;
  const out: TaskChange = {
    text: text || undefined,
    status: oneOf(TASK_STATUSES, b.status),
    assignee: assigneeOf(b.assignee),
    starts_on: dayOf(b.starts_on),
    due: dayOf(b.due),
    priority: oneOf(PRIORITIES, b.priority),
    labels,
    item_id: idOrNull(b.item_id ?? b.piece),
    parent_id: idOrNull(b.parent_id),
    waits_on: waits,
    tia_note: words(b.tia_note, TIA_NOTE_MAX),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as TaskChange;
}

/** A task Tia should pick up: hers and not started. */
export const isTiasTodo = (t: { assignee: string; status: string }) => t.assignee === "tia" && t.status === "todo";
/** One run per task change: a retry of the same change joins the same job. */
export const tiaJobKey = (id: string, rev: number) => `task:${id}:${rev}`;
export const TIA_TASK_JOB = "campaign_task_tia";

// Editor JSON and plain text (the page's own helpers, src/lib/campaigns/doc.ts) -------------------------------------

/** Plain text as a document: one paragraph a line. */
export const textToDoc = (text: string): DocJson => docFromText(text);

/** A document with plain text added at the end, as paragraphs. */
export function appendToDoc(doc: DocJson | null, text: string): DocJson {
  return { type: "doc", content: [...(doc?.content ?? []), ...(docFromText(text).content ?? [])] };
}

/** A document as plain text, for Tia and search: one line a block, the same text the page saves. */
export const docToText = (doc: DocJson | null | undefined): string => docText(doc).slice(0, DOC_BODY_MAX);

export const cleanDocTitle = (v: unknown) => words(v, TITLE_MAX) || "";

// How Tia's run on a task ends ----------------------------------------------------------------------------------------

/** Words that open Tia's last reply when she couldn't do the task ("Blocked: ..."), or when she did ("Done: ..."). */
const BLOCKED_LEADS = ["blocked", "can't", "cannot", "can not"];
const DONE_LEADS = ["done"];
const LEAD_MARKS = [":", "-"];

/** The text after a lead word and its ":" or "-" ("Blocked: needs a logo" → "needs a logo"), or null without one. */
function afterLead(r: string, leads: string[]): string | null {
  const low = r.toLowerCase();
  const lead = leads.find((w) => low.startsWith(w) && LEAD_MARKS.includes(low.slice(w.length).trimStart()[0] ?? ""));
  return lead ? r.slice(lead.length).trimStart().slice(1).trim() : null;
}

export type TiaOutcome = { status: "review" | "blocked"; note: string };
export function tiaOutcome(reply: string): TiaOutcome {
  const r = reply.trim();
  const blocked = afterLead(r, BLOCKED_LEADS);
  if (blocked !== null) return { status: "blocked", note: blocked.slice(0, TIA_NOTE_MAX) || "I couldn't complete this task." };
  return { status: "review", note: (afterLead(r, DONE_LEADS) ?? r).slice(0, TIA_NOTE_MAX) || "Done. Ready for your review." };
}

export type TaskForTia = {
  text: string;
  due: string | null;
  priority: string;
  labels: string[];
  description: string;
  piece: { kind: string; title: string; id: string } | null;
  comments: string[];
};
export type PlanForTia = { id: string; name: string; goal: string; starts_on: string | null; ends_on: string | null; brief: string; tasks: { text: string; status: string; assignee: string }[] };
const BRIEF_FOR_TIA = 6000;
const TASKS_FOR_TIA = 40;

/** What Tia reads when a task is given to her: the campaign, the task, and how to end. */
export function tiaTaskPrompt(plan: PlanForTia, task: TaskForTia, today: string): string {
  const others = plan.tasks.slice(0, TASKS_FOR_TIA).map((t) => `- [${t.status}] ${t.text}${t.assignee === "tia" ? " (you)" : ""}`);
  return [
    `Today is ${today}. A teammate gave you a task on the campaign ${plan.name} (${plan.id}). Do it now with your tools.`,
    `Campaign: ${plan.name}${plan.goal ? `, goal: ${plan.goal}` : ""}${plan.starts_on ? `, ${plan.starts_on} to ${plan.ends_on ?? "?"}` : ""}.`,
    plan.brief ? `Brief:\n${plan.brief.slice(0, BRIEF_FOR_TIA)}` : "No brief yet.",
    others.length ? `The campaign's tasks:\n${others.join("\n")}` : "",
    `Your task: ${task.text}${task.due ? ` (due ${task.due})` : ""}${task.priority ? `, priority ${task.priority}` : ""}${task.labels.length ? `, labels ${task.labels.join(", ")}` : ""}.`,
    task.piece ? `It's for the piece ${task.piece.title} (${task.piece.kind}, ${task.piece.id}).` : "",
    task.description ? `Details:\n${task.description.slice(0, BRIEF_FOR_TIA)}` : "",
    task.comments.length ? `Comments on the task:\n${task.comments.join("\n")}` : "",
    "Make drafts only: never send, schedule or publish. Don't change this task's status yourself, and don't mark anyone's task done.",
    "When you're finished, reply with one short note for the team that starts with \"Done:\" and says what you made and what they should check.",
    "If you can't do it (it needs a person, a decision, or access you don't have), reply starting with \"Blocked:\" and say in one line what a person must do.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// The daily check ----------------------------------------------------------------------------------------------------

const DAILY_HOUR = 7;
const DAILY_MINUTE = 40;
const MINUTES_IN_HOUR = 60;
/** The check runs once in the hour from 7:40 local, and the loop looks every hour. */
const DAILY_WINDOW_MIN = 60;
const DAILY_AT = DAILY_HOUR * MINUTES_IN_HOUR + DAILY_MINUTE;

/** The date and minutes past midnight in a time zone (UTC when the zone isn't known). */
export function localClock(tz: string | null | undefined, now: Date): { date: string; minutes: number } {
  const zone = tz && tz.trim() ? tz.trim() : "UTC";
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  } catch {
    return localClock("UTC", now);
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * MINUTES_IN_HOUR + Number(get("minute")) };
}

/** The workspace's local date when its daily check is due now (7:40 to 8:39 local), else null. */
export function dailyDue(tz: string | null | undefined, now: Date): string | null {
  const c = localClock(tz, now);
  return c.minutes >= DAILY_AT && c.minutes < DAILY_AT + DAILY_WINDOW_MIN ? c.date : null;
}

export type LateTask = { id: string; text: string; assignee: string; due: string };
export type LatePlan = { workspace_id: string; plan_id: string; name: string; owner: string | null; late: LateTask[] };

/** Who hears about each late task: its assignee, or the campaign's owner when it's Tia's or nobody's. */
export function lateAlerts(p: LatePlan): { user_id: string; task: LateTask; href: string }[] {
  return p.late.flatMap((t) => {
    const user = isUuid(t.assignee) ? t.assignee : p.owner;
    return user ? [{ user_id: user, task: t, href: `/campaigns/${p.plan_id}/task/${t.id}` }] : [];
  });
}

const LATE_SHOWN = 5;
export const LATE_PREFIX = "Overdue:";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-12" → "Dec 12". */
const shortDay = (d: string) => {
  const [, month, day] = d.split("-");
  return `${MONTHS[Number(month) - 1] ?? ""} ${Number(day)}`;
};
const whoOf = (assignee: string, names: Record<string, string>) => {
  if (assignee === "tia") return "Tia";
  return names[assignee] ?? "";
};

/** Tia's one comment on a campaign with late tasks: "Late: Write the invite (due Dec 12, Ana), …". */
export function lateComment(p: LatePlan, names: Record<string, string> = {}): string {
  const sorted = [...p.late].sort((a, b) => (a.due < b.due ? -1 : 1));
  const shown = sorted.slice(0, LATE_SHOWN).map((t) => {
    const who = whoOf(t.assignee, names);
    return `${t.text} (due ${shortDay(t.due)}${who ? `, ${who}` : ""})`;
  });
  const more = sorted.length > LATE_SHOWN ? `, and ${sorted.length - LATE_SHOWN} more` : "";
  return `${LATE_PREFIX} ${shown.join(", ")}${more}.`;
}

// The alert email ----------------------------------------------------------------------------------------------------

export type AlertGroup = { user_id: string; workspace_id: string; email: string; alerts: Pick<Alert, "kind" | "title" | "href">[] };
export type Digest = { user_id: string; email: string; alerts: (Pick<Alert, "kind" | "title" | "href"> & { workspace_id: string })[] };

/** One email per person: their alerts from every workspace together. */
export function digestsOf(groups: AlertGroup[]): Digest[] {
  const by = groups.reduce((m, g) => {
    const d = m.get(g.user_id) ?? { user_id: g.user_id, email: g.email, alerts: [] };
    d.alerts.push(...g.alerts.map((a) => ({ ...a, workspace_id: g.workspace_id })));
    return m.set(g.user_id, d);
  }, new Map<string, Digest>());
  return [...by.values()].filter((d) => d.email && looksLikeEmail(d.email) && d.alerts.length);
}

const KIND_WORDS: Record<Alert["kind"], string> = { mention: "You were mentioned on", assigned: "Assigned to you:", approve: "Waiting for your approval:", review: "Completed by Tia, ready for review:", late: "Overdue:" };
const ALERTS_SHOWN = 20;
/** "https://app.tryclaritia.com//" → "https://app.tryclaritia.com". */
const trimSlashes = (s: string): string => (s.endsWith("/") ? trimSlashes(s.slice(0, -1)) : s);

/** The email for one person's alerts, with each one linked into the app. */
export function alertEmail(d: Digest, base: string): MailParts {
  const root = trimSlashes(base);
  const first = d.alerts[0]!;
  const subject = (d.alerts.length === 1 ? `${KIND_WORDS[first.kind]} ${first.title}` : `${d.alerts.length} updates on your campaigns`).slice(0, TITLE_MAX);
  const shown = d.alerts.slice(0, ALERTS_SHOWN);
  const more = d.alerts.length - shown.length;
  const link = (href: string) => `${root}${href.startsWith("/") ? href : `/${href}`}`;
  const html = page(
    `<p style="margin:0 0 14px;font-size:18px;font-weight:600">${esc(d.alerts.length === 1 ? "An update on your campaigns" : `${d.alerts.length} updates on your campaigns`)}</p>` +
      shown.map((a) => `<p style="margin:0 0 10px">${esc(KIND_WORDS[a.kind])} <a href="${esc(link(a.href || "/campaigns"))}" style="color:#0a0a0a;font-weight:600">${esc(a.title)}</a></p>`).join("") +
      (more > 0 ? `<p style="margin:0 0 10px;color:#666666">And ${more} more.</p>` : "") +
      `<p style="margin:18px 0 0"><a href="${esc(`${root}/campaigns`)}" style="display:inline-block;background:#333333;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600">Open Campaigns</a></p>`,
    subject,
  );
  const text = [
    d.alerts.length === 1 ? "An update on your campaigns" : `${d.alerts.length} updates on your campaigns`,
    "",
    ...shown.map((a) => `${KIND_WORDS[a.kind]} ${a.title}\n${link(a.href || "/campaigns")}`),
    ...(more > 0 ? [`And ${more} more.`] : []),
    "",
    `Open Campaigns: ${root}/campaigns`,
  ].join("\n");
  return { subject, html, text };
}
