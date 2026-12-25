// What a workflow's emails still leave open (docs/b2b-workflows.md): words in square brackets, like "[Price]", and
// buttons with no link. Filled in once, a blank changes in every email that has it. Browser and server.

import type { Block, EmailDoc } from "../design/email/doc.ts";
import { emailText } from "../design/email/compile.ts";
import { placeholdersIn } from "../emails/sendCheck.ts";
import { linkAll } from "./recipes/make.ts";
import { emailSteps } from "./stepEmails.ts";
import { walk } from "./tree.ts";
import type { Body, EmailBody, Step } from "./types.ts";

export type Blank = { /** "Price", as its brackets hold it. */ name: string; /** How many emails have it. */ emails: number };

const wordsOf = (e: EmailBody) => [e.subject, e.preheader, ...(e.doc ? [e.doc.settings.preheader, emailText(e.doc)] : [...e.paragraphs, e.cta_label])].join("\n");

/** The blanks in the order the emails show them. */
export function blanksIn(body: Body): Blank[] {
  const by = new Map<string, number>();
  for (const s of emailSteps(body)) for (const p of placeholdersIn(wordsOf(s.email))) by.set(p.slice(1, -1), (by.get(p.slice(1, -1)) ?? 0) + 1);
  return [...by].map(([name, emails]) => ({ name, emails }));
}

const openLink = (b: Block) => (b.type === "button" && b.url.trim() === "https://") || (b.type === "text" && /href="https:\/\/"/.test(b.html));
/** How many emails have a button or link that opens nothing yet. */
export const openLinks = (body: Body): number => emailSteps(body).filter((s) => s.email.doc?.sections.some((x) => x.columns.some((c) => c.blocks.some(openLink)))).length;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function mapEmails(body: Body, fn: (e: EmailBody) => EmailBody): Body {
  const go = (steps: Step[]): Step[] =>
    steps.map((s) =>
      s.kind === "email" ? { ...s, email: fn(s.email) } : s.kind === "branch" || s.kind === "wait_until" ? { ...s, yes: go(s.yes), no: go(s.no) } : s.kind === "split" ? { ...s, a: go(s.a), b: go(s.b) } : s,
    );
  return { ...body, steps: go(body.steps) };
}

/** The blank for an event's date: picked once with the date of the workflow's waits, never typed. */
export const EVENT_DATE = "Event date";
/** "Thursday, March 4". */
export const dateWords = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
/** The date its waits count back from, "" while there's none, or null for a workflow with no such wait. */
export function eventDate(body: Body): string | null {
  let date: string | null = null;
  walk(body.steps, (s) => {
    if (s.kind === "wait" && s.date !== undefined) date ??= s.date;
  });
  return date;
}
/** The workflow moved to another date: its waits, and the words for it in every email. */
export function setEventDate(body: Body, iso: string): Body {
  const was = eventDate(body);
  const next = JSON.parse(JSON.stringify(body)) as Body;
  walk(next.steps, (s) => {
    if (s.kind === "wait" && s.date !== undefined) s.date = iso;
  });
  return swapWords(next, [[`[${EVENT_DATE}]`, dateWords(iso)], ...(was ? [[dateWords(was), dateWords(iso)] as [string, string]] : [])]);
}

/** The workflow with these blanks filled in everywhere. An empty value leaves its blank. */
export function fillBlanks(body: Body, values: Record<string, string>): Body {
  const filled = Object.entries(values).filter(([, v]) => v.trim());
  return filled.length ? swapWords(body, filled.map(([k, v]) => [`[${k}]`, v.trim()])) : body;
}

function swapWords(body: Body, pairs: [from: string, to: string][]): Body {
  const put = (s: string, html = false) => pairs.reduce((t, [from, to]) => t.split(from).join(html ? escape(to) : to), s);
  /** Every word of a block, wherever its type keeps it. */
  const block = (b: Block): Block =>
    Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === "string" && !["id", "type", "url", "src"].includes(k) ? put(v, k === "html") : Array.isArray(v) ? v.map((x) => (typeof x === "string" ? put(x) : x)) : v])) as unknown as Block;
  const doc = (d: EmailDoc): EmailDoc => ({
    ...d,
    settings: { ...d.settings, preheader: put(d.settings.preheader) },
    sections: d.sections.map((s) => ({ ...s, columns: s.columns.map((c) => ({ ...c, blocks: c.blocks.map(block) })) })),
  });
  return mapEmails(body, (e) => ({ ...e, subject: put(e.subject), preheader: put(e.preheader), paragraphs: e.paragraphs.map((p) => put(p)), cta_label: put(e.cta_label), ...(e.doc ? { doc: doc(e.doc) } : {}) }));
}

/** The workflow with every open button and link on one address. */
export const fillLinks = (body: Body, url: string): Body => mapEmails(body, (e) => (e.doc ? { ...e, doc: linkAll(e.doc, url) } : e));
