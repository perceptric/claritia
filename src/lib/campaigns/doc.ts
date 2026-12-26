// A campaign page as Tiptap JSON (docs/campaigns-notion-plan.md N4): its plain text for search and Tia, old plain-text
// briefs turned into paragraphs, and who it mentions. Data only, so the browser and the server can load it.

import type { DocJson } from "./shape.ts";

type PmNode = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: PmNode[]; marks?: { type: string }[] };

/** Inline nodes: a block holding one of these is a line of text. */
const INLINE = new Set(["text", "mention", "campaignCard", "hardBreak"]);
/** Blocks that are a line even when empty. */
const TEXT_BLOCKS = new Set(["paragraph", "heading", "codeBlock"]);

const kids = (n: PmNode): PmNode[] => (Array.isArray(n.content) ? n.content : []);
const attr = (n: PmNode, key: string): string => {
  const v = n.attrs?.[key];
  return typeof v === "string" ? v : "";
};

function inlineText(n: PmNode): string {
  if (n.type === "text") return typeof n.text === "string" ? n.text : "";
  if (n.type === "mention") return `@${attr(n, "label") || attr(n, "id")}`;
  if (n.type === "campaignCard") return attr(n, "label");
  if (n.type === "hardBreak") return "\n";
  return kids(n).map(inlineText).join("");
}

function lines(n: PmNode): string[] {
  const content = kids(n);
  const isLine = TEXT_BLOCKS.has(n.type ?? "") || content.some((c) => INLINE.has(c.type ?? ""));
  if (isLine) return [content.map(inlineText).join("")];
  return content.flatMap(lines);
}

/** The page as plain text: one block a line, mentions as @name, cards as their title. */
export function docText(doc: DocJson | null | undefined): string {
  if (!doc || typeof doc !== "object") return "";
  return lines(doc as PmNode).join("\n").trim();
}

// A line that opens with its own name, "The offer: a $490 audit" → "The offer:". Not "10:30" or "https://…".
// https://regex101.com/?regex=%5E%5B%5E.%3A!%3F%5D%7B2%2C40%7D%3A(%3F%3D%20%5CS)&testString=The%20offer%3A%20a%20%24490%20audit
const LEAD = /^[^.:!?]{2,40}:(?= \S)/;
/** One line of text, its name in bold when it opens with one. */
function lineOf(text: string): PmNode[] {
  const lead = LEAD.exec(text)?.[0] ?? "";
  const rest = { type: "text", text: text.slice(lead.length) };
  return lead ? [{ type: "text", text: lead, marks: [{ type: "bold" }] }, rest] : [rest];
}

/** Plain text (a brief as Tia writes it, or saved before the editor) as a page of paragraphs, one a line. */
export function docFromText(text: string | null | undefined): DocJson {
  const rows = (text ?? "").split("\n").map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
  return { type: "doc", content: rows.map((l) => (l ? { type: "paragraph", content: lineOf(l) } : { type: "paragraph" })) };
}

function mentions(n: PmNode): string[] {
  const own = n.type === "mention" && attr(n, "id") ? [attr(n, "id")] : [];
  return [...own, ...kids(n).flatMap(mentions)];
}

/** Everyone the page mentions, each once, in the order they show. */
export function mentionIds(doc: DocJson | null | undefined): string[] {
  if (!doc || typeof doc !== "object") return [];
  return [...new Set(mentions(doc as PmNode))];
}

// Names Tia gave a brief's lines before they were set, as the short ones the card shows.
const SHORT: Record<string, string> = {
  "who it's for": "Audience",
  "the one thing they should do": "Call to action",
  "the one action": "Call to action",
  "the key dates": "Key dates",
  "the idea": "Message",
  "proof to use": "Proof",
};
// An ordinary first word, in small letters: "founders at…". Not "https://…", "acme.com" or "iPhone".
// https://regex101.com/?regex=%5E%5Ba-z%5D%2B(%3F%3D%5B%5Cs%2C%5D%7C%24)&testString=founders%20at
const PLAIN_START = /^[a-z]+(?=[\s,]|$)/;
const capital = (s: string) => (PLAIN_START.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const shortLabel = (label: string) => SHORT[label.toLowerCase().replaceAll("’", "'")] ?? capital(label.replace(/^the /i, ""));

export type BriefRow = { label: string; text: string };
/**
 * A brief of plain lines as rows, "The offer: a $490 audit" → Offer, "A $490 audit". A line with no name keeps an empty
 * label. Null when the doc holds more than plain lines (headings, lists, cards, links): that shows as the doc it is.
 */
export function briefRows(doc: DocJson | null | undefined): BriefRow[] | null {
  const blocks = kids((doc ?? {}) as PmNode);
  const plain = (n: PmNode) => n.type === "text" && !n.marks?.some((m) => m.type === "link");
  if (!blocks.every((b) => b.type === "paragraph" && kids(b).every(plain))) return null;
  return blocks.flatMap((b) => {
    const line = inlineText(b).trim();
    if (!line) return [];
    const lead = LEAD.exec(line)?.[0] ?? "";
    return [lead ? { label: shortLabel(lead.slice(0, -1).trim()), text: capital(line.slice(lead.length).trim()) } : { label: "", text: line }];
  });
}
