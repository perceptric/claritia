// A gallery email's words, apart from its design (docs/email-templates-plan.md, "In the app"): the slots Tia fills for a
// business, and the checks on what comes back. The samples are made up, so nothing made up may go out: a number, day or
// name that the person or their brand didn't give becomes a blank like [date], and the send check stops an email with a
// blank left in it (src/lib/emails/sendCheck.ts). Runs in the browser and on the server.

import { readEmailDoc, type Block, type Column, type EmailDoc } from "../doc.ts";
import { cleanHtml } from "../html.ts";

export type SlotKind = "heading" | "text" | "button" | "footer";
export type Slot = { id: string; kind: SlotKind; now: string; /** The most characters that still fit the design. */ max: number; quote?: true; credit?: true };
export type NewWord = { id: string; words: string; /** A button's address, already checked. */ url?: string };

const TODO = "https://";
const plain = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const wordsOf = (b: Block): { kind: SlotKind; now: string } | null =>
  b.type === "heading" ? { kind: "heading", now: b.text } : b.type === "text" ? { kind: "text", now: b.html } : b.type === "button" ? { kind: "button", now: b.label } : b.type === "footer" ? { kind: "footer", now: b.text ?? "" } : null;
/** Words that are part of the drawing: a check mark, a bar's fill, a step's number. */
const drawn = (now: string, c: Column) => /^[✓\s]*$/.test(plain(now)) || (c.width === 12 && /^\d$/.test(plain(now)));
const ROOM = 1.35;
const room = (n: number) => (n <= 3 ? 5 : Math.max(12, Math.ceil(n * ROOM)));
const isQuote = (now: string) => /^<p>“/.test(now);

/** Every piece of writing in the email, in reading order. */
export function slotsOf(doc: EmailDoc): Slot[] {
  const out: Slot[] = [];
  for (const s of doc.sections)
    for (const c of s.columns) {
      let credit = false;
      for (const b of c.blocks) {
        const w = wordsOf(b);
        if (!w || !w.now || drawn(w.now, c)) continue;
        const quote = w.kind === "text" && isQuote(w.now);
        out.push({ id: b.id, ...w, max: room(plain(w.now).length), ...(quote ? { quote } : {}), ...(credit ? { credit } : {}) } as Slot);
        credit = quote;
      }
    }
  return out;
}

// What's true ------------------------------------------------------------------------------------------------------------

const NUMBER = /(?<![A-Za-z0-9])\d(?:[\d,.:/]*\d)?/g;
const DAYS = "Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec";
/** May is a month only beside a number or on its own; "May we" isn't. */
const DAY = new RegExp(`\\b(?:${DAYS})s?\\b|\\bMay\\b(?=\\s*(?:\\d|$))`, "g");
const TAG = /\{\{[^}]*\}\}/g;
const BLANK = /\[[^\[\]\n]{1,60}\]/g;
const said = (s: string) => plain(s).replace(TAG, " ").replace(BLANK, " ");
const norm = (s: string) => s.toLowerCase().replace(/,/g, "");
/** The sample's own names: words with a capital inside a sentence. */
/** A slot that is only a discount code: "HELLO10". */
const CODE = /^[A-Z][A-Z0-9]{3,19}$/;
const NAME = /(?<=[a-z,;:] )(?:Dr\. |Mrs?\. )?[A-Z][a-z]{2,}(?: [A-Z][a-z]{2,})*/g;

export type Facts = { text: string; numbers: Set<string>; names: Set<string> };
/** What the person and their brand said, to check the new words against. `doc` is the sample, for its made-up names. */
export function factsFrom(given: string, doc: EmailDoc): Facts {
  const names = new Set<string>();
  for (const s of slotsOf(doc)) {
    if (CODE.test(plain(s.now))) names.add(plain(s.now));
    for (const m of said(s.now).matchAll(NAME)) names.add(m[0]);
    const who = signer(s.now) ?? (s.credit ? plain(s.now).split(",")[0]! : null);
    if (who) names.add(who.trim());
  }
  return { text: norm(given), numbers: new Set((given.match(NUMBER) ?? []).map(norm)), names: new Set([...names].filter((n) => !norm(given).includes(norm(n)) && !new RegExp(`^(?:${DAYS})`).test(n))) };
}

/** The numbers, days and sample names in some words that nobody gave. */
export function unknownIn(words: string, f: Facts): string[] {
  const t = said(words);
  const out = [...(t.match(NUMBER) ?? []).filter((n) => !f.numbers.has(norm(n))), ...(t.match(DAY) ?? []).filter((d) => !f.text.includes(norm(d).replace(/s$/, ""))), ...[...f.names].filter((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t))];
  return [...new Set(out)];
}

/** Swap what nobody gave for a blank to fill in, leaving tags, merge tags and blanks alone. */
function blankOut(words: string, f: Facts): string {
  const bad = unknownIn(words, f).sort((a, b) => b.length - a.length);
  if (!bad.length) return words;
  return words.replace(/<[^>]*>|\{\{[^}]*\}\}|\[[^\[\]\n]{1,60}\]|&#?\w+;|[^<{[&]+|[<{[&]/g, (part) => {
    if (/^(?:<|\{\{|\[|&#?\w+;)/.test(part)) return part;
    // One pass over the piece, so a blank's own word is never replaced again.
    const re = new RegExp(bad.map((x) => `(?<![\\w.])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[ \u00a0]")}${/^\d/.test(x) ? "(?!\\d)" : "(?!\\w)"}`).join("|"), "g");
    return part.replace(re, (x) => (/^\d/.test(x) ? "[X]" : new RegExp(`^(?:${DAYS}|May)s?$`).test(x) ? "[date]" : CODE.test(x) ? "[your code]" : "[name]"));
  });
}

const SIGNED = /<p><strong>([^<]+)<\/strong>(?:<br\s*\/?>[^<]*)?<\/p>$/;
/** The name an email is signed with: a last paragraph that is a bold name, after at least one other. */
const signer = (html: string) => ((html.match(/<p>/g) ?? []).length > 1 ? (SIGNED.exec(html)?.[1] ?? null) : null);

const QUOTE_BLANK = "<p>“[What a customer told you]”</p>";
const CREDIT_BLANK = "<p>[Their name]</p>";
const signedBlank = (html: string) => html.replace(SIGNED, "<p><strong>[Your name]</strong></p>");

/** A quote and its credit are only ever a real person's: kept when the person gave them, a blank otherwise. */
function realPeople(s: Slot, words: string, f: Facts): string {
  if (s.quote) return f.text.includes(norm(plain(words).replace(/[“”]/g, "")).slice(0, 40)) ? words : QUOTE_BLANK;
  if (s.credit) return f.text.includes(norm(plain(words).split(",")[0]!)) ? words : CREDIT_BLANK;
  const who = signer(words);
  return who && !who.includes("[") && !f.text.includes(norm(who)) ? signedBlank(words) : words;
}

// Putting words in -------------------------------------------------------------------------------------------------------

const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

/** What's wrong with the words for a slot, in the model's terms; empty when they fit. */
export function wordProblems(s: Slot, words: string, f: Facts): string[] {
  const out: string[] = [];
  const text = plain(words);
  if (!text) out.push("It's empty.");
  if (text.length > s.max) out.push(`It's ${text.length} characters; the design holds ${s.max}.`);
  if (s.kind !== "text" && /<[a-z]/i.test(words)) out.push("Plain words only, no tags.");
  if (s.kind === "text" && count(s.now, /<p>/g) !== count(words, /<p>/g)) out.push(`Keep ${count(s.now, /<p>/g)} paragraph(s) in <p> tags.`);
  if (s.kind === "text" && count(s.now, /<a\b/g) !== count(words, /<a\b/g)) out.push(`Keep ${count(s.now, /<a\b/g)} link(s).`);
  const made = unknownIn(words, f);
  if (made.length && !s.quote && !s.credit) out.push(`Nobody gave ${made.slice(0, 4).join(", ")}. Use a blank like [date] or [price].`);
  return out;
}

const setWords = (b: Block, words: string, url?: string): Block => {
  if (b.type === "heading") return { ...b, text: plain(words) };
  if (b.type === "text") return { ...b, html: cleanHtml(words, "rich").replace(/(<a\b[^>]*\bhref=)"[^"]*"/g, `$1"${TODO}"`) };
  if (b.type === "button") return { ...b, label: plain(words), ...(url ? { url } : {}) };
  return b.type === "footer" ? { ...b, text: plain(words) } : b;
};

const mapBlocks = (doc: EmailDoc, fn: (b: Block) => Block): EmailDoc => ({ ...doc, sections: doc.sections.map((s) => ({ ...s, columns: s.columns.map((c) => ({ ...c, blocks: c.blocks.map(fn) })) })) });

/** A bar chart's bars, drawn again from the numbers now beside them. Left alone while one is still a blank. */
function redrawBars(doc: EmailDoc): EmailDoc {
  const barOf = (s: EmailDoc["sections"][number]) => (s.columns.length === 2 && s.columns[0]!.blocks.length === 1 && s.columns[0]!.blocks[0]!.type === "text" && /^<p>(?:&nbsp;|\u00a0)<\/p>$/.test(s.columns[0]!.blocks[0]!.html) ? s : null);
  const bars = doc.sections.map(barOf).filter((s) => !!s);
  const values = bars.map((s) => { const b = s.columns[1]!.blocks[0]!; const t = b.type === "text" ? plain(b.html) : ""; return t.includes("[") ? NaN : Number.parseFloat(t.replace(/[^\d.]/g, "")); });
  const top = Math.max(...values);
  if (!bars.length || values.some((v) => !Number.isFinite(v)) || top <= 0) return doc;
  const width = new Map(bars.map((s, i) => [s.id, Math.min(68, Math.max(12, Math.round((values[i]! / top) * 68)))]));
  return { ...doc, sections: doc.sections.map((s) => { const w = width.get(s.id); return w ? { ...s, columns: [{ ...s.columns[0]!, width: w }, { ...s.columns[1]!, width: 100 - w }] } : s; }) };
}

/** The email with new words. A slot without words keeps the sample's, with everything made up in it blanked. */
export function withWords(doc: EmailDoc, list: NewWord[], f: Facts): EmailDoc {
  const slots = new Map(slotsOf(doc).map((s) => [s.id, s]));
  const given = new Map(list.map((w) => [w.id, w]));
  const out = mapBlocks(doc, (b) => {
    const s = slots.get(b.id);
    if (!s) return b;
    const w = given.get(b.id);
    return setWords(b, blankOut(realPeople(s, w?.words ?? s.now, f), f), w?.url);
  });
  return readEmailDoc(redrawBars(out));
}
/** A line outside the blocks (the subject, the preview text), with what nobody gave blanked. */
export const trueLine = (words: string, f: Facts): string => plain(blankOut(words, f)).slice(0, 200);

/**
 * The sample as it is, except that the people in it (quotes, credits, who signs) are blanks: never someone made up.
 * One with no person and no button to fill in gets its numbers and days blanked too, so no sample sends untouched.
 */
export function sampleDoc(doc: EmailDoc): EmailDoc {
  const slots = new Map(slotsOf(doc).map((s) => [s.id, s]));
  const nothing: Facts = { text: "", numbers: new Set(), names: new Set() };
  const out = mapBlocks(doc, (b) => {
    const s = slots.get(b.id);
    return s ? setWords(b, realPeople(s, s.now, nothing)) : b;
  });
  const open = JSON.stringify(out.sections);
  return open.includes("[Your name]") || open.includes(`"${TODO}"`) || open.includes(`\\"${TODO}\\"`) ? readEmailDoc(out) : withWords(doc, [], factsFrom("", doc));
}
