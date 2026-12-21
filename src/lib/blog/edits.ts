// Tia's suggested changes to a blog post (docs/blog-plan.md), applied in the editor when a person clicks Apply. Kept
// apart from tia.ts so the browser doesn't load the writing skills with it.

import type { DocJson } from "../campaigns/shape.ts";

export type Field = "title" | "description" | "body";
export type Edit = {
  field: Field;
  label: string;
  find: string;
  replace: string;
};

type Node = {
  type?: string;
  text?: string;
  marks?: unknown[];
  content?: Node[];
};
const BLOCKS = new Set(["paragraph", "heading"]);
const plain = (n: Node): string =>
  typeof n.text === "string" ? n.text : (n.content ?? []).map(plain).join("");
const count = (hay: string, needle: string) =>
  needle ? hay.split(needle).length - 1 : 0;

/**
 * An edit applied to the post, or null when its words aren't there exactly once (the post changed since, or Tia
 * misquoted it): a wrong change is worse than none. In the body, the paragraph or heading that holds the words is
 * rewritten as plain text, so its other formatting goes with it; the rest of the post is untouched.
 */
export function applyEdit(
  p: { title: string; description: string; body: DocJson },
  e: Edit,
): Partial<{ title: string; description: string; body: DocJson }> | null {
  if (e.field !== "body") {
    const cur = p[e.field];
    if (count(cur, e.find) !== 1) return null;
    return { [e.field]: cur.replace(e.find, e.replace) };
  }
  const hits: Node[] = [];
  const walk = (n: Node) => {
    if (n.type && BLOCKS.has(n.type)) {
      if (plain(n).includes(e.find)) hits.push(n);
      return;
    }
    for (const c of n.content ?? []) walk(c);
  };
  walk(p.body as Node);
  if (hits.length !== 1 || count(plain(hits[0]!), e.find) !== 1) return null;
  const target = hits[0]!;
  const swap = (n: Node): Node => {
    if (n === target) {
      const text = plain(n).replace(e.find, e.replace);
      return { ...n, content: text ? [{ type: "text", text }] : [] } as Node;
    }
    return n.content ? { ...n, content: n.content.map(swap) } : n;
  };
  return { body: swap(p.body as Node) as DocJson };
}
