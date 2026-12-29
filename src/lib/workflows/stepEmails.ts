// An automation's emails and their editing copies on the Emails canvas (docs/email-unify-plan.md, E3;
// 163_automation_emails.sql). The copy is where the email is edited; the workflow's draft keeps the same words in each
// email step, which Approve and Publish read. Opening the editor brings newer words from the canvas into the draft
// (and asks for approval again); edits made in the editor go to the copy; Publish refuses while the two differ, so
// what goes live is always what was looked at. Runs in the browser and on the server.

import { docFromBody, newEmailId, readEmailDoc, type EmailDoc } from "../design/email/doc.ts";
import { walk } from "./tree.ts";
import type { Body, EmailBody, Step } from "./types.ts";

export type EmailStep = Extract<Step, { kind: "email" }>;
/** An editing copy as the database gives it (workflow_email_ensure). */
export type EmailCopy = { id: string; step: string; subject: string; preheader: string; doc: unknown; rev?: number; made?: boolean };

/** The email steps, in the order the flow shows them. */
export function emailSteps(body: Body): EmailStep[] {
  const out: EmailStep[] = [];
  walk(body.steps, (s: Step) => {
    if (s.kind === "email") out.push(s);
  });
  return out;
}

/** The step's email as a design: its own, or one made from its subject, paragraphs and button. */
export const designOf = (e: EmailBody): EmailDoc => e.doc ?? docFromBody(e);

/** What workflow_email_ensure takes for each step. */
export const ensurePayload = (body: Body) => emailSteps(body).map((s) => ({ step: s.id, subject: s.email.subject, preheader: s.email.preheader, doc: designOf(s.email) }));

/** JSON with its keys sorted, so a design read back from the database (which reorders keys) compares equal. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

const docKey = (doc: unknown) => stable(readEmailDoc(doc, { allowHtml: true }));

/** Whether a step's email and its copy say the same thing: subject and design. */
export function sameEmail(e: EmailBody, c: Pick<EmailCopy, "subject" | "doc">): boolean {
  return e.subject.trim() === (c.subject ?? "").trim() && docKey(designOf(e)) === docKey(c.doc);
}

/**
 * The draft with the copies' words in its email steps. A copy made just now from the step keeps the step's approval
 * (only its form changed, from paragraphs to a design); a copy with different words loses it.
 */
export function mergeCopies(body: Body, copies: EmailCopy[]): { body: Body; changed: string[] } {
  const by = new Map(copies.map((c) => [c.step, c]));
  const changed: string[] = [];
  const fix = (steps: Step[]): Step[] =>
    steps.map((s) => {
      const kids = (k: Step[]) => fix(k);
      if (s.kind === "branch" || s.kind === "wait_until") return { ...s, yes: kids(s.yes), no: kids(s.no) };
      if (s.kind === "split") return { ...s, a: kids(s.a), b: kids(s.b) };
      if (s.kind !== "email") return s;
      const c = by.get(s.id);
      if (!c) return s;
      const doc = readEmailDoc(c.doc, { allowHtml: true });
      const same = sameEmail(s.email, c);
      if (same && s.email.doc) return s;
      if (!same && !c.made) changed.push(s.id);
      return { ...s, email: { ...s.email, subject: c.subject ?? "", preheader: c.preheader ?? "", doc }, approved: same || c.made ? s.approved : false };
    });
  const steps = fix(body.steps);
  return { body: { ...body, steps }, changed };
}

/**
 * Copies just read again, for a draft with edits not sent to them yet. `base`: the copies as last read. The subject,
 * preview text and design each come from the side that changed; `lost` names the steps where both did, and there the
 * copy wins: a teammate's work is never replaced.
 */
export function takeCopies(body: Body, base: Map<string, EmailCopy>, copies: EmailCopy[]): { copies: EmailCopy[]; lost: string[] } {
  const steps = new Map(emailSteps(body).map((s) => [s.id, s.email]));
  const lost = new Set<string>();
  const next = copies.map((c) => {
    const [e, b] = [steps.get(c.step), base.get(c.step)];
    if (!e || !b) return c;
    const pick = <T>(mine: T, was: T, theirs: T, key: (v: T) => string): T => {
      if (key(mine) === key(was) || key(mine) === key(theirs)) return theirs;
      if (key(theirs) === key(was)) return mine;
      lost.add(c.step);
      return theirs;
    };
    const words = (v: string) => (v ?? "").trim();
    return { ...c, subject: pick(e.subject, b.subject, c.subject, words), preheader: pick(e.preheader, b.preheader, c.preheader, words), doc: e.doc ? pick<unknown>(e.doc, b.doc, c.doc, docKey) : c.doc };
  });
  return { copies: next, lost: [...lost] };
}

/** The first email step whose copy says something else, for Publish; null when they all match (or have no copy). */
export function firstMismatch(body: Body, copies: EmailCopy[]): EmailStep | null {
  const by = new Map(copies.map((c) => [c.step, c]));
  return emailSteps(body).find((s) => by.has(s.id) && !sameEmail(s.email, by.get(s.id)!)) ?? null;
}

const isFooter = (b: { type: string }) => b.type === "footer";
/** A design without its Footer block, for a transactional email: a template's comes with one. */
export function withoutFooter(doc: EmailDoc): EmailDoc {
  const sections = doc.sections
    .map((s) => ({ ...s, columns: s.columns.map((c) => ({ ...c, blocks: c.blocks.filter((b) => !isFooter(b)) })) }))
    .filter((s, i) => s.columns.some((c) => c.blocks.length) || !doc.sections[i]!.columns.some((c) => c.blocks.some(isFooter)));
  return { ...doc, sections };
}

/**
 * The email with a Footer block (the sender's address and the unsubscribe link) at the end, added for you when it
 * has none: the panel shows it and Publish builds with it, so no email goes out without one.
 */
export function withFooter(doc: EmailDoc): EmailDoc {
  if (doc.sections.some((s) => s.columns.some((c) => c.blocks.some((b) => b.type === "footer")))) return doc;
  return { ...doc, sections: [...doc.sections, { id: `ft${newEmailId().slice(0, 6)}`, stackOnPhone: true, columns: [{ id: `fc${newEmailId().slice(0, 6)}`, width: 100, blocks: [{ id: `fb${newEmailId().slice(0, 6)}`, type: "footer" }] }] }] };
}
