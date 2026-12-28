// An email's shape from across the room (docs/email-skills.md): what the sections look like from top to bottom, with
// the words left out. It tells two emails with the same layout apart from two that only share a brand, for the notes
// Tia gets on her layout and for the score. No AI.

import type { ComposePart, ComposeSpec } from "./compose.ts";
import type { EmailDoc, Section } from "./doc.ts";

/** How a section reads from across the room. */
export function texture(doc: EmailDoc, s: Section): string {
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

const LETTER = new Set<ComposePart["kind"]>(["text", "button", "link", "sign", "note", "list", "pull"]);
/** Parts that show something: a photo, or a drawing made from real details. */
const SHOWS = new Set<ComposePart["kind"]>(["photo", "photos", "split", "event", "receipt", "chart", "number", "card", "tiles", "timeline", "compare", "plans", "stages"]);
/** Up to this many parts, one button is enough. */
const SHORT = 7;
/**
 * A designed opening with nothing but words and buttons under it: a memo with a banner. Letters (a plain opening, or
 * none) are meant to be words, and a huge "20% off" shows the offer by itself.
 */
export function wordsOnly(parts: ComposePart[]): boolean {
  const hero = parts.find((p) => p.kind === "hero");
  if (!hero?.look || hero.look === "plain" || hero.look === "huge" || hero.photo) return false;
  return parts.every((p) => p === hero || p.kind === "band" || LETTER.has(p.kind));
}
export const WORDS_ONLY = `Not written yet: under the opening it's all words and buttons, so it reads like a memo with a banner. Send it again with its best real details drawn: what's in it as tiles or rows with icons, the price and dates as a card or details, what happens when as a timeline, two choices as compare. Or open with cover or beside and a photo that truly fits. Use only facts you were given. If this is a letter or hard news, open with the plain look and keep it to words.`;

const labelOf = (p: ComposePart): string => (p.kind === "button" ? p.label : "button" in p && p.button ? p.button : "").trim().toLowerCase();

/** What a designer would send back about a layout, each with what to do. `recent`: the shapes of the team's last emails, newest first. */
export function layoutNotes(spec: ComposeSpec, doc: EmailDoc, recent: string[][] = []): string[] {
  const { parts } = spec;
  const hero = parts.find((p) => p.kind === "hero");
  const plain = !hero || !hero.look || hero.look === "plain";
  if (plain && parts.every((p) => p === hero || LETTER.has(p.kind))) return [];
  const labels = parts.map(labelOf).filter(Boolean);
  const twice = labels.find((l, i) => labels.indexOf(l) !== i);
  const shape = shapeOf(doc);
  const same = recent.some((r) => r.join() === shape.join());
  const opens = recent.length > 1 && recent.slice(0, 2).every((r) => r.slice(0, 2).join() === shape.slice(0, 2).join());
  return [
    ...(!hero?.photo && !parts.some((p) => SHOWS.has(p.kind) || (p.kind === "rows" && p.items.every((x) => x.icon))) ? ["Nothing in this layout shows anything: it's words, a list and a button. Open with the cover or beside look and a photo that fits, or turn its best details into a card, tiles, a timeline or a comparison."] : []),
    ...(twice && parts.length <= SHORT ? [`The button "${twice}" is there twice in a short email. Keep the one that comes when the reader is ready.`] : []),
    ...(same ? ["This has the same layout as one of the team's last emails. Change the opening and one part in the middle."] : opens ? ["The team's last two emails open this way too. Give this one another opening."] : []),
  ];
}
