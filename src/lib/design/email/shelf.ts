// The finished emails Tia can study before she writes (docs/email-skills.md): the ones in the complete workflows
// (docs/b2b-workflows.md), each with its layout in the words compose_email uses. She sees the whole list with her
// tools and opens the one or two closest to her job; the words are there to learn from, never to copy.

import { RECIPES } from "../../workflows/recipes/index.ts";
import type { Block, Section } from "./doc.ts";
import { build } from "./gallery/kit.ts";

/** Each drawn part in compose_email's words. */
const AS: Record<string, string> = {
  cover: "hero cover", half: "hero beside", open: "hero duo", say: "text", act: "button", steps: "steps", checks: "list", note: "note", sign: "sign", tiles: "tiles", timeline: "timeline",
  card: "card", details: "details", compare: "compare", plans: "plans", stages: "stages", pull: "pull", finish: "band edge", beside: "split panel", "beside-flip": "split panel flip", "framed-wide": "photo", "items-line": "rows with icons",
};
/** The header and the footer come by themselves. */
const kindOf = (name: string) => AS[name.replace(/-act$/, "")] ?? "";

const plain = (html: string) => html.replace(/<br\s*\/?>/g, ", ").replace(/<\/p>\s*<p>/g, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
const wordsOf = (b: Block): string => {
  if (b.type === "heading") return b.text.replace(/\u00a0/g, " ");
  if (b.type === "text") return plain(b.html);
  if (b.type === "button") return `(button) ${b.label}`;
  if (b.type === "image") return b.alt === "Icon" ? "" : `(photo) ${b.alt}`;
  return "";
};
const linesOf = (sections: Section[]) => sections.flatMap((s) => s.columns.flatMap((c) => c.blocks.map(wordsOf))).filter((w) => /[\p{L}\d]/u.test(w));

type Finished = { who: string; subject: string; preheader: string; parts: { kind: string; lines: string[] }[] };
const SHELF = new Map<string, Finished>(
  RECIPES.flatMap((r) =>
    r.emails.map((e): [string, Finished] => {
      const parts = build(e, "g").pieces.flatMap((p) => (kindOf(p.name) ? [{ kind: kindOf(p.name), lines: linesOf(p.sections) }] : []));
      return [`${r.key}/${e.key}`, { who: r.who, subject: e.subject, preheader: e.preheader, parts }];
    }),
  ),
);
export const FINISHED_KEYS: string[] = [...SHELF.keys()];

/** One line each: what it's for and how it's laid out. */
export const finishedList = (): string => [...SHELF].map(([key, f]) => `${key} (${f.who}): "${f.subject}": ${f.parts.map((p) => p.kind).join(", ")}`).join("\n");

/** One finished email to study: its layout with the words in place. Null when there's no such one. */
export function finishedEmail(key: string): string | null {
  const f = SHELF.get(key);
  return f ? [`${key}, for ${f.who.toLowerCase()}`, `Subject: ${f.subject}`, `Preview text: ${f.preheader}`, ...f.parts.map((p) => `${p.kind}: ${p.lines.join(" / ")}`)].join("\n") : null;
}

const COPIED = 24;
/** Lines of the finished emails she opened that came through word for word. */
export function copiedFrom(keys: Iterable<string>, words: string): string[] {
  const said = words.replace(/\u00a0/g, " ").toLowerCase();
  return [...new Set([...keys].flatMap((k) => SHELF.get(k)?.parts.flatMap((p) => p.lines) ?? []))].filter((l) => l.length >= COPIED && !l.startsWith("(") && said.includes(l.toLowerCase()));
}
