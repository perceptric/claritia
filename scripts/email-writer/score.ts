// The score for an email Tia wrote: ten checks anyone can agree on, worked out from the email itself with no AI, so a
// change to her skills or parts shows as a number (docs/email-skills.md). It can't say whether an email is lovely;
// scripts/email-writer-check.ts saves the pictures for that.

import { checkEmailDesign } from "../../src/lib/design/check.ts";
import { emailText } from "../../src/lib/design/email/compile.ts";
import type { EmailDoc, Section } from "../../src/lib/design/email/doc.ts";
import { factsFrom, unknownIn } from "../../src/lib/design/email/gallery/words.ts";
import { emailTokens } from "../../src/lib/design/email/look.ts";
import { readSystem } from "../../src/lib/design/model.ts";
import type { Brief } from "./briefs.ts";

export type Written = { doc: EmailDoc; subject: string };
export type Check = { name: string; ok: boolean; why?: string };

/** What gives a machine away (.claude/skills/email-writing). */
const TELLS: [RegExp, string][] = [
  [/\b(?:it|this|that|we)(?:'s| is|'re| are) not (?:just |only )?[^.!?\n]{2,60}[,;.] (?:it|this|that|we)(?:'s| is|'re| are)\b/i, "sets something up to knock it down"],
  [/\bno [^,.\n]{2,24}, no [^,.\n]{2,24}(?:,|\.| and| or) (?:just|no)\b/i, "a list of what's missing"],
  [/\bthe (?:best part|result|catch|good news)\?/i, "asks and answers itself"],
  [/\b(?:excited|thrilled|delighted) to (?:announce|share|introduce)|say goodbye to|next level|look no further|whether you're|hope this (?:email )?finds you|just checking in|don't miss out/i, "a stock line"],
  [/\b(?:delve|seamless(?:ly)?|elevate|unlock|unleash|curated|game-chang\w+|nestled|leverage|robust|supercharge|effortless(?:ly)?)\b/i, "a big word in place of a fact"],
  [/[\u2013\u2014]/, "a long dash"],
  [/!!|![^!\n]*![^!\n]*!/, "too many exclamation points"],
];

const blocksOf = (d: EmailDoc) => d.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));
/** How a section reads from across the room. */
function texture(doc: EmailDoc, s: Section): string {
  const base = (doc.styles?.[s.id] as { section?: { base?: Record<string, string> } } | undefined)?.section?.base ?? {};
  const kinds = s.columns.flatMap((c) => c.blocks.map((b) => b.type));
  if (kinds.includes("footer")) return "foot";
  if (kinds.includes("image")) return s.columns.length > 1 ? "photo beside" : "photo";
  if (base["background-color"] === "$button-bg") return "color";
  if (base["margin-left"]) return "panel";
  if (kinds.length === 1 && kinds[0] === "logo") return "logo";
  const first = doc.styles?.[s.columns[0]?.blocks[0]?.id ?? ""] as { heading?: { base?: Record<string, string> } } | undefined;
  if (Number.parseInt(first?.heading?.base?.["font-size"] ?? "0", 10) >= 90) return "number";
  if (kinds.includes("button")) return "button";
  return s.columns.length > 1 ? "columns" : "words";
}
/** The email's shape from top to bottom, runs of the same thing as one. */
export const shapeOf = (doc: EmailDoc): string[] => doc.sections.map((s) => texture(doc, s)).filter((t, i, all) => t !== all[i - 1]);

export function scoreEmail({ doc, subject }: Written, brief: Brief): { score: number; checks: Check[] } {
  const words = emailText(doc).replace(/https?:\S*|\{\{(?:company_address|unsubscribe_url)\}\}|Unsubscribe:/g, " ");
  const all = `${subject}\n${doc.settings.preheader}\n${words}`;
  const count = (words.match(/[A-Za-z0-9$%'’]+/g) ?? []).length;
  const blocks = blocksOf(doc);
  const title = blocks.find((b) => b.type === "heading");
  const buttons = new Set(blocks.flatMap((b) => (b.type === "button" ? [b.label.toLowerCase()] : [])));
  const tokens = emailTokens(brief.brand.tokens);
  const design = checkEmailDesign(readSystem({}, tokens), doc, tokens).map((n) => n.text);
  const shape = shapeOf(doc);
  const missing = brief.says.filter((r) => !r.test(all)).map(String);
  // Counting what's in the email itself (3 steps) is fine; anything bigger, or a price, a date or a time, isn't.
  const made = unknownIn(all, factsFrom(`${brief.ask}\n${brief.about}\n${brief.brand.name}`, { ...doc, sections: [] })).filter((x) => !/^[1-6]$/.test(x));
  const tells = TELLS.filter(([r]) => r.test(all)).map(([, why]) => why);
  let run = 0;
  let longest = 0;
  for (const s of doc.sections) longest = Math.max(longest, (run = texture(doc, s) === "words" ? run + 1 : 0));
  const checks: Check[] = [
    { name: "Subject fits an inbox", ok: subject.length >= 10 && subject.length <= 60, why: `${subject.length} characters` },
    { name: "Preview text adds something", ok: doc.settings.preheader.length >= 15 && doc.settings.preheader.trim().toLowerCase() !== subject.trim().toLowerCase(), why: doc.settings.preheader || "none" },
    { name: "Nothing made up", ok: !made.length && (!brief.blank || /\[[^\]]+\]/.test(all)), why: made.join(", ") || "no blank for what's missing" },
    { name: "Uses the real details", ok: !missing.length, why: missing.join(", ") },
    { name: "Reads like a person", ok: !tells.length, why: tells.join(", ") },
    { name: "Right length", ok: count >= 25 && count <= brief.most, why: `${count} words, at most ${brief.most}` },
    { name: "One clear step", ok: buttons.size >= (brief.letter ? 0 : 1) && buttons.size <= 2, why: `${buttons.size} different buttons` },
    { name: "Short title", ok: brief.letter ? true : title?.type === "heading" && title.text.length <= 45, why: title?.type === "heading" ? `${title.text.length} characters` : "no title" },
    { name: "Designed for the message", ok: brief.letter ? true : shape.some((t) => t === "color" || t === "panel" || t === "columns" || t === "photo beside") && shape.length >= 5 && longest <= 3, why: shape.join(", ") },
    { name: "Passes the design check", ok: !design.length, why: design.join(" ") },
  ];
  return { score: checks.filter((c) => c.ok).length * 10, checks: checks.map((c) => (c.ok ? { name: c.name, ok: true } : c)) };
}
