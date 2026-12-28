// What Workflows and its Logs say about an email, a send and the limits (docs/transactional-build.md): pure, so it's
// tested on its own.

import { SKIP_WORDS } from "../email/skipWords.ts";
import { fillData } from "../workflows/merge.ts";

export type Tone = "gray" | "green" | "amber" | "red" | "violet" | "sky";
export type SenderState = null | "no_sender" | "test" | "no_domain";

export type TxUsage = {
  plan: string;
  open: boolean;
  month: string;
  sends: number;
  cap: number;
  per_second: number;
  today: number;
  /** Null once a workspace is past its first weeks. */
  day_cap: number | null;
  next_day_cap: number | null;
  paused: boolean;
  paused_reason: string | null;
  from_name: string | null;
  from_email: string | null;
  reply_to: string | null;
  test_sender: string | null;
};

export type TxLog = {
  id: string;
  to_email: string;
  status: string;
  skip_reason: string | null;
  error: string | null;
  created_at: string;
  send_after: string | null;
  sent_at: string | null;
  first_open_at: string | null;
  first_click_at: string | null;
  bot_open: boolean | null;
  test: boolean;
  email_id: string;
  vars: Record<string, string> | null;
  tx_extra: { hidden?: boolean; finished?: boolean; subject?: string; preheader?: string; cc?: string[]; bcc?: string[]; tags?: { name: string; value: string }[]; attachments?: { filename?: string }[]; scheduled_at?: string } | null;
};
export type TxSend = TxLog & { delivered_at: string | null; complained_at: string | null; bounced: string | null };
export type TxEvent = { id: number; kind: string; data: Record<string, unknown> | null; at: string };

/** Data and "Send again" last this long (tx_clean in 232). */
export const DATA_DAYS = 30;
const DAY_MS = 86_400_000;
const NEAR = 0.8;
const SOON_MS = 60_000;
const PER_MILLE = 1000;

export const num = (x: number) => x.toLocaleString("en-US");
/** 31 of 200 is "15.5%"; nothing sent has no share. */
export const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * PER_MILLE) / 10}%` : "–");

/** Its domain was just lost, so it waits for it (send_claim in 232). */
const held = (m: Pick<TxLog, "status" | "error">) => m.status === "queued" && m.error === "Waiting for the sending domain";
/** Sent with a time still ahead. */
const ahead = (m: Pick<TxLog, "status" | "error" | "send_after">, now: number) => m.status === "queued" && !m.error && !!m.send_after && Date.parse(m.send_after) > now + SOON_MS;

/** A send's state as a tag. A blocked address, a schedule and a wait for the domain say so. */
export function sendState(m: Pick<TxLog, "status" | "skip_reason" | "error" | "send_after">, now: number): { label: string; tone: Tone } {
  if (held(m)) return { label: "Waiting for the domain", tone: "amber" };
  if (ahead(m, now)) return { label: "Scheduled", tone: "sky" };
  if (m.status === "skipped" && m.skip_reason === "canceled") return { label: "Canceled", tone: "gray" };
  if (m.status === "skipped") return m.skip_reason === "suppressed" ? { label: "Blocked", tone: "amber" } : { label: "Not sent", tone: "amber" };
  const all: Record<string, { label: string; tone: Tone }> = {
    queued: { label: "Queued", tone: "gray" },
    sending: { label: "Sending", tone: "gray" },
    sent: { label: "Sent", tone: "green" },
    delivered: { label: "Delivered", tone: "green" },
    bounced: { label: "Bounced", tone: "red" },
    complained: { label: "Marked as spam", tone: "red" },
    rejected: { label: "Rejected", tone: "red" },
    failed: { label: "Failed", tone: "red" },
    unknown: { label: "Possibly sent", tone: "amber" },
  };
  return all[m.status] ?? { label: m.status, tone: "gray" };
}

/** Logs' status filter: each choice as the rows whose tag says it (sendState), in PostgREST's `or` words. */
export const LOG_STATES: { value: string; label: string; where: string }[] = [
  { value: "queued", label: "Queued", where: "status.eq.queued" },
  { value: "sent", label: "Sent", where: "status.eq.sent" },
  { value: "delivered", label: "Delivered", where: "status.eq.delivered" },
  { value: "bounced", label: "Bounced", where: "status.eq.bounced" },
  { value: "complained", label: "Marked as spam", where: "status.eq.complained" },
  { value: "failed", label: "Failed or rejected", where: "status.in.(failed,rejected)" },
  { value: "unknown", label: "Possibly sent", where: "status.eq.unknown" },
  { value: "blocked", label: "Blocked", where: "and(status.eq.skipped,skip_reason.eq.suppressed)" },
  { value: "not_sent", label: "Not sent", where: "and(status.eq.skipped,or(skip_reason.is.null,skip_reason.not.in.(suppressed,canceled)))" },
  { value: "canceled", label: "Canceled", where: "and(status.eq.skipped,skip_reason.eq.canceled)" },
];

/** Logs' tabs: All, and the three that people look for. Scheduled reads the time, so it's a function of now. */
export type LogTab = "all" | "delivered" | "problems" | "scheduled";
export const LOG_TABS: { value: LogTab; label: string }[] = [
  { value: "all", label: "All" },
  { value: "delivered", label: "Delivered" },
  { value: "problems", label: "Problems" },
  { value: "scheduled", label: "Scheduled" },
];
export function tabWhere(tab: LogTab, now: number): string | null {
  if (tab === "delivered") return "status.eq.delivered";
  if (tab === "problems") return "status.in.(bounced,complained,failed,rejected,unknown),and(status.eq.skipped,or(skip_reason.is.null,skip_reason.neq.canceled))";
  return tab === "scheduled" ? `and(status.eq.queued,error.is.null,send_after.gt.${new Date(now + SOON_MS).toISOString()})` : null;
}

/** How far back Logs looks. `words` ends "No sends …". */
export const LOG_RANGES: { value: string; label: string; days: number | null; words: string }[] = [
  { value: "1", label: "Last 24 hours", days: 1, words: "in the last 24 hours" },
  { value: "7", label: "Last 7 days", days: 7, words: "in the last 7 days" },
  { value: "30", label: "Last 30 days", days: 30, words: "in the last 30 days" },
  { value: "all", label: "All time", days: null, words: "yet" },
];

// What a search for text must escape inside a quoted PostgREST value. Matches the quote in 'a"b'; rejects "ab".
// https://regex101.com/?regex=%5B%5C%5C%22%5D&flags=g
const QUOTED = /[\\"]/g;
// The wildcards of ilike, taken as typed. Matches "_" in "ana_1"; rejects "ana1".
// https://regex101.com/?regex=%5B%25_%5C%5C%5D&flags=g
const WILD = /[%_\\]/g;
/** A search of the address and the subject, in PostgREST's `or` words. `emails` are the ones whose own subject has it. */
export function searchWhere(q: string, emails: string[]): string {
  const like = `"%${q.replace(WILD, "\\$&").replace(QUOTED, "\\$&")}%"`;
  return [`to_email.ilike.${like}`, `tx_extra->>subject.ilike.${like}`, ...(emails.length ? [`email_id.in.(${emails.join(",")})`] : [])].join(",");
}

/** What a Resend did, from the new send's state and what it went without. */
export function resentLine(r: { status: string; left?: string[] }): string {
  if (r.status === "skipped") return "Not sent. This address is blocked.";
  return r.left?.length ? `Resent without ${r.left.join(" or ")}` : "Resent";
}

/** Sample data with a stand-in for every field the email needs and the sample leaves out, so the API call runs. */
export function filledSample(sample: Record<string, unknown> | null, needed: string[]): Record<string, unknown> {
  const gone = needed.filter((k) => (sample?.[k] ?? "") === "");
  return { ...sample, ...Object.fromEntries(gone.map((k) => [k, k])) };
}

/** Why it didn't go, one line; empty when it did. */
export function whyNot(m: Pick<TxSend, "status" | "skip_reason" | "bounced" | "error">): string {
  if (m.status === "skipped" && m.skip_reason === "suppressed") return "This address is blocked because of an earlier bounce or an opt-out.";
  if (m.status === "skipped" && m.skip_reason === "canceled") return "";
  if (m.status === "skipped") return SKIP_WORDS[m.skip_reason ?? ""] ?? "";
  if (m.status === "failed" || m.status === "rejected" || m.status === "unknown") return m.error ?? "";
  return m.status === "bounced" ? (m.bounced === "hard" ? "This mailbox doesn't exist." : "The mailbox rejected the email.") : "";
}

/** Whether its data is still here, to look at and to send again. */
export const dataState = (m: Pick<TxLog, "created_at" | "tx_extra">, now: number): "here" | "hidden" | "deleted" | "finished" =>
  m.tx_extra?.finished ? "finished" : m.tx_extra?.hidden ? "hidden" : Date.parse(m.created_at) < now - DATA_DAYS * DAY_MS ? "deleted" : "here";

const MASK = "••••••";
// Words that come with a sign-in code. Matches "Your sign-in code"; rejects "Your order" and "barcode".
// https://regex101.com/?regex=%5Cb%28codes%3F%7Cpasscode%7Cotp%7Cpin%7C2fa%7Cverif%28y%7Cication%29%7Clog%5B%20-%5D%3Fin%7Csign%5B%20-%5D%3Fin%29%5Cb&flags=i
const CODE_WORD = /\b(codes?|passcode|otp|pin|2fa|verif(y|ication)|log[ -]?in|sign[ -]?in)\b/i;
// 4 to 8 digits on their own, or two groups of three. Matches "148214", "148 214" and "G-148214"; rejects "#148214",
// "$1482", "1482%", "12.1482" and "123456789".
// https://regex101.com/?regex=%28%3F%3C%21%5B%5Cd%23%24%E2%82%AC%C2%A3.%2C%2F%5D%29%28%5Cd%7B3%7D%5B%20-%5D%5Cd%7B3%7D%7C%5Cd%7B4%2C8%7D%29%28%3F%21%5Cd%7C%5B.%2C%2F%5D%5Cd%7C%25%29&flags=g
const CODE = /(?<![\d#$€£.,/])(\d{3}[ -]\d{3}|\d{4,8})(?!\d|[.,/]\d|%)/g;
// A number that names a record instead, just before it. Matches "order " and "Invoice no. "; rejects "code ".
// https://regex101.com/?regex=%5Cb%28order%7Cinvoice%7Creceipt%7Cticket%7Cbooking%7Ccase%7Crequest%29%28%20%28no%5C.%3F%7Cnumber%7Cid%29%29%3F%3A%3F%20%2B%24&flags=i
const RECORD = /\b(order|invoice|receipt|ticket|booking|case|request)( (no\.?|number|id))?:? +$/i;
/** A subject with the sign-in code in it covered, so no one who can open Logs can sign in as someone else. */
export const maskCodes = (subject: string): string =>
  CODE_WORD.test(subject) ? subject.replace(CODE, (code: string, _digits: string, at: number) => (RECORD.test(subject.slice(0, at)) ? code : MASK)) : subject;

/**
 * The subject as that person got it: the send's own, else the email's, filled with the send's data. A send that hides
 * its data shows the email's own subject with every value covered, and a sign-in code is covered in any send.
 */
export function subjectOf(m: Pick<TxLog, "tx_extra" | "vars">, subject: string): string {
  if (!m.tx_extra?.hidden) return maskCodes(fillData(m.tx_extra?.subject ?? subject, m.vars ?? {}));
  return fillData(subject, Object.fromEntries(Object.keys(m.vars ?? {}).map((k) => [k, MASK])));
}

const EVENT_LABEL: Record<string, string> = { delivered: "Delivered", bounced: "Bounced", complained: "Marked as spam", rejected: "Rejected", delayed: "Delayed", clicked: "Clicked", unsubscribed: "Unsubscribed", opened: "Opened" };
export type Step = { key: string; label: string; at: string; note?: string; bad?: boolean };

/** Every change of one send with its time: from its own row, then each event that adds something. */
export function timeline(m: TxSend, events: TxEvent[], now: number): Step[] {
  const own: Step[] = [
    ahead(m, now) ? { key: "queued", label: "Scheduled for", at: m.send_after! } : { key: "queued", label: "Queued", at: m.created_at },
    ...(m.sent_at ? [{ key: "sent", label: "Sent", at: m.sent_at }] : []),
    ...(m.delivered_at && Date.parse(m.delivered_at) <= now ? [{ key: "delivered", label: "Delivered", at: m.delivered_at }] : []),
    ...(m.first_open_at && !m.bot_open ? [{ key: "opened", label: "Opened", at: m.first_open_at }] : []),
    ...(m.first_click_at ? [{ key: "clicked", label: "Clicked", at: m.first_click_at }] : []),
    ...(m.complained_at ? [{ key: "complained", label: "Marked as spam", at: m.complained_at, bad: true }] : []),
  ];
  const seen = new Set(own.map((x) => x.key));
  const more = events
    .filter((e) => (e.kind === "clicked" || e.kind === "delayed" || !seen.has(e.kind)) && !(e.kind === "opened" && m.bot_open))
    // The first click is on the row already; an event with its link says more, and takes its place below.
    .filter((e) => !(e.kind === "clicked" && !e.data?.url && seen.has("clicked")))
    .map((e): Step => {
      const note = e.data?.copy === true ? "A cc or bcc address" : [e.data?.url, e.data?.reason].find((x): x is string => typeof x === "string");
      return { key: `ev:${e.id}`, label: EVENT_LABEL[e.kind] ?? e.kind, at: e.at, ...(note ? { note } : {}), ...(["bounced", "rejected", "complained"].includes(e.kind) ? { bad: true } : {}) };
    });
  const named = more.some((e) => e.label === "Clicked");
  return [...own.filter((x) => !(named && x.key === "clicked")), ...more].sort((a, b) => a.at.localeCompare(b.at));
}

/** The usage tag's color: red when the month or the day is full, amber from 80%. */
export function usageTone(u: Pick<TxUsage, "sends" | "cap" | "today" | "day_cap" | "open">): "gray" | "amber" | "red" {
  const day = u.day_cap ? u.today / u.day_cap : 0;
  const share = Math.max(u.cap ? u.sends / u.cap : 1, day);
  return share >= 1 || !u.open ? "red" : share >= NEAR ? "amber" : "gray";
}

/** Under This month: what happens now that it's full, or the plan. `month` is its first day. */
export function monthLine(u: Pick<TxUsage, "sends" | "cap" | "open" | "month">, planName: string): string {
  if (!u.open) return "The free trial has ended.";
  if (u.sends < u.cap) return planName;
  const [y, m] = u.month.split("-").map(Number);
  const next = new Date(Date.UTC(y!, m!, 1)).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  return `Limit reached. New sends are rejected until ${next}.`;
}

/** Under Today: when it opens again, or what it rises to. The day turns at midnight UTC. */
export function dayLine(u: Pick<TxUsage, "today" | "day_cap" | "next_day_cap">): string {
  if (u.day_cap === null) return "";
  if (u.today >= u.day_cap) return "Limit reached. Resets at midnight UTC.";
  return u.next_day_cap === null ? "No daily limit next week" : u.next_day_cap > u.day_cap ? `Rises to ${num(u.next_day_cap)} next week` : "";
}

/** Sample data typed as JSON: an object of plain values, or what's wrong. */
export function readSample(text: string): { data: Record<string, unknown> } | { error: string } {
  if (!text.trim()) return { data: {} };
  try {
    const v: unknown = JSON.parse(text);
    if (!v || typeof v !== "object" || Array.isArray(v)) return { error: 'Use an object, such as { "name": "Ana" }.' };
    if (Object.values(v).some((x) => x !== null && typeof x === "object")) return { error: "Use plain values: words, numbers, true or false." };
    return { data: v as Record<string, unknown> };
  } catch {
    return { error: "This isn't valid JSON." };
  }
}

/** Data as the send takes it: every value as words. */
export const asWords = (data: Record<string, unknown> | null | undefined): Record<string, string> => Object.fromEntries(Object.entries(data ?? {}).flatMap(([k, v]) => (v === null || typeof v === "object" ? [] : [[k, String(v)]])));
