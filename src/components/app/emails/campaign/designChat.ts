// The Design tab's chat with Tia (docs/campaign-page-plan.md section 3): which part of the email a click picks, the
// words on its chip, the suggestions over the message box, and the request a turn sends to /api/email/chat (the same
// body the canvas sends for one email, src/components/app/emails/canvas/CanvasChat.tsx). Pure.

import type { EmailDoc } from "../../../../lib/design/email/doc.ts";
import { findEl } from "../../../../lib/design/email/ops.ts";
import type { Scope } from "../../../../lib/design/email/scope.ts";

export type Ask = { question: string; choices: string[] };
/** What a turn answers (src/app/api/email/chat/route.ts). */
export type ChatOut = { doc: EmailDoc; system: unknown; subject: string; reply: string; lines: string[]; ask: Ask | null };
export type ChatLine = { kind: "you"; text: string } | { kind: "tia"; text: string; lines: string[]; note?: string } | { kind: "error"; text: string; message: string; confirmed: boolean; scope: Scope };

const MAX_HISTORY = 10;
const MAX_WORDS = 80;

export const SUGGESTIONS: Record<Scope["kind"], string[]> = {
  email: ["Make it shorter", "Write a stronger subject", "Add a button"],
  parts: ["Make it shorter", "Make it warmer", "Rewrite it"],
};

/**
 * The part a click on `id` picks: a block or a section, or null for the email itself and anything unknown. A column
 * that fills its section picks the section, since they look the same.
 */
export function pickTarget(doc: EmailDoc, id: string | null | undefined): string | null {
  if (!id || id === "email") return null;
  const f = findEl(doc, id);
  if (!f) return null;
  if (f.block || !f.column) return id;
  return f.section.columns.length === 1 ? f.section.id : id;
}

// Tags, for a text block's words. Matches "<p>" and "</strong>"; leaves "a < b" alone.
// https://regex101.com/?flavor=javascript&regex=%3C%5B%5E%3E%5D%2B%3E&testString=%3Cp%3EHi%3C%2Fp%3E%20a%20%3C%20b
const TAG = /<[^>]+>/g;
// Runs of white space. Matches "  " and "\n "; nothing in "Hi".
// https://regex101.com/?flavor=javascript&regex=%5Cs%2B&testString=Hi%20%20there%0A%20you
const SPACE = /\s+/g;

/** A picked part's kind and first words, for its chip: { kind: "Heading", words: "What shipped in December" }. */
export function partLabel(doc: EmailDoc, id: string): { kind: string; words: string } {
  const f = findEl(doc, id);
  if (!f) return { kind: "Part", words: "" };
  if (!f.block) return { kind: f.column ? "Column" : "Section", words: "" };
  const b = f.block;
  const kind = b.type[0]!.toUpperCase() + b.type.slice(1);
  const WORDS: Partial<Record<string, () => string>> = {
    heading: () => (b.type === "heading" ? b.text : ""),
    text: () => (b.type === "text" ? b.html.replace(TAG, " ") : ""),
    button: () => (b.type === "button" ? b.label : ""),
    meeting: () => (b.type === "meeting" ? b.label : ""),
    quote: () => (b.type === "quote" ? b.text : ""),
    product: () => (b.type === "product" ? b.title : ""),
    event: () => (b.type === "event" ? b.title : ""),
    image: () => (b.type === "image" ? b.alt : ""),
  };
  const words = (WORDS[b.type]?.() ?? "").replace(SPACE, " ").trim().slice(0, MAX_WORDS);
  return { kind, words };
}

/** The chat so far as the route reads it: what the person said and what Tia answered, the last ten. */
export function historyOf(log: ChatLine[]): { role: "user" | "assistant"; text: string }[] {
  return log
    .flatMap((l): { role: "user" | "assistant"; text: string }[] => {
      if (l.kind === "you") return [{ role: "user", text: l.text }];
      if (l.kind === "tia") return [{ role: "assistant", text: l.text }];
      return [];
    })
    .slice(-MAX_HISTORY);
}

/** The scope of a turn: the picked part, or the whole email. */
export const scopeOf = (picked: string | null): Scope => (picked ? { kind: "parts", ids: [picked] } : { kind: "email" });

/** One turn's request body: the email as on screen (with its preview text), the ask, and what Tia may change. */
export function chatBody(o: { workspaceId: string; emailId: string; doc: EmailDoc; subject: string; preheader: string; message: string; history: ChatLine[]; confirmed: boolean; scope: Scope }) {
  return {
    workspaceId: o.workspaceId,
    ref: `em:${o.emailId}`,
    doc: { ...o.doc, settings: { ...o.doc.settings, preheader: o.preheader } },
    subject: o.subject,
    message: o.message,
    history: historyOf(o.history),
    confirmed: o.confirmed,
    scope: o.scope,
    turnWith: [],
  };
}

/** What Tia's answer does: the change to apply (only when she changed something), and her line in the chat. */
export function answerOf(out: ChatOut, sent: { doc: EmailDoc; subject: string }): { apply: { doc: EmailDoc; subject: string } | null; line: ChatLine | null } {
  const changed = out.lines.length > 0;
  const brand = changed && out.system !== null && out.system !== undefined;
  const line: ChatLine | null = out.reply || changed ? { kind: "tia", text: out.reply, lines: out.lines, ...(brand ? { note: "The brand's styles change in the full editor." } : {}) } : null;
  if (!changed) return { apply: null, line };
  return { apply: { doc: out.doc, subject: out.subject || sent.subject }, line };
}
