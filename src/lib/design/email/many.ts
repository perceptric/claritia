// Several parts of one email picked at once (docs/email-editor-framer.md): moved, copied, deleted and styled together.

import type { Prop } from "../props.ts";
import type { Tokens } from "../../forms/brand.ts";
import type { EmailDoc } from "./doc.ts";
import { setEmailProp, type EmailEdit } from "./edit.ts";
import { duplicateEl, findEl, removeEl } from "./ops.ts";
import { emailPartsOf, type EmailPartKey } from "./parts.ts";
import type { EmailBp, EmailState } from "./style.ts";
import { applyDrop, blocksInOrder, canDrop, kindOf, moveStep, parentOf, type Drop } from "./tree.ts";

/** Every element top to bottom: each section, then its columns and blocks. */
export function elementOrder(doc: EmailDoc): string[] {
  return doc.sections.flatMap((s) => [s.id, ...s.columns.flatMap((c) => [c.id, ...c.blocks.map((b) => b.id)])]);
}

/** The picked elements in reading order, without any that sits inside another picked one. */
export function outerPicked(doc: EmailDoc, ids: string[]): string[] {
  const on = new Set(ids);
  return elementOrder(doc).filter((id) => {
    if (!on.has(id)) return false;
    for (let p = parentOf(doc, id); p; p = parentOf(doc, p)) if (on.has(p)) return false;
    return true;
  });
}

/** Everything between two blocks (or two sections), both included: a Shift-click in the layer list. */
export function rangeOf(doc: EmailDoc, from: string, to: string): string[] {
  const list = findEl(doc, from)?.block ? blocksInOrder(doc) : doc.sections.map((s) => s.id);
  const a = list.indexOf(from);
  const b = list.indexOf(to);
  return a < 0 || b < 0 ? [to] : list.slice(Math.min(a, b), Math.max(a, b) + 1);
}

export const removeMany = (doc: EmailDoc, ids: string[]): EmailDoc => outerPicked(doc, ids).reduce(removeEl, doc);

/** Copies of the picked elements, each right after its own; returns the copies' ids. */
export function duplicateMany(doc: EmailDoc, ids: string[]): { doc: EmailDoc; ids: string[] } {
  let next = doc;
  const made: string[] = [];
  for (const id of outerPicked(doc, ids)) {
    const r = duplicateEl(next, id);
    if (r.id) {
      next = r.doc;
      made.push(r.id);
    }
  }
  return { doc: next, ids: made };
}

/** One step up or down together; nothing moves when the first in that direction can't. */
export function moveMany(doc: EmailDoc, ids: string[], dir: 1 | -1): EmailDoc {
  const list = outerPicked(doc, ids);
  if (dir > 0) list.reverse();
  let next = doc;
  for (const [i, id] of list.entries()) {
    const moved = moveStep(next, id, dir);
    if (moved === next || (i === 0 && JSON.stringify(moved.sections) === JSON.stringify(next.sections))) {
      if (i === 0) return doc;
      continue;
    }
    next = moved;
  }
  return next;
}

/** Drops the picked elements together at one place, kept in their order. Only the ones that can go there move. */
export function dropMany(doc: EmailDoc, ids: string[], drop: Drop): EmailDoc {
  const list = outerPicked(doc, ids).filter((id) => canDrop(doc, id, drop));
  if (!list.length) return doc;
  let next = applyDrop(doc, list[0]!, drop);
  for (let i = 1; i < list.length; i++) {
    const before = findEl(next, list[i - 1]!);
    if (!before) break;
    next = applyDrop(next, list[i]!, before.block ? { column: before.column!.id, index: before.bi! + 1 } : { section: before.si + 1 });
  }
  return next;
}

/** The kind of element all picked ones are, or null when they differ. */
export function sharedKind(doc: EmailDoc, ids: string[]) {
  const kinds = new Set(ids.map((id) => kindOf(doc, id)));
  return kinds.size === 1 ? [...kinds][0]! : null;
}

/** Sets one property on every picked element's main part. Ones that can't take it are left as they are. */
export function setMany(e: EmailEdit, tokens: Partial<Tokens>, ids: string[], part: EmailPartKey | null, bp: EmailBp, state: EmailState | undefined, prop: Prop, raw: string): EmailEdit | null {
  let next = e;
  let any = false;
  for (const id of ids) {
    const kind = kindOf(e.doc, id);
    if (!kind || kind === "body" || kind === "container") continue;
    const parts = emailPartsOf(kind);
    const p = part && parts.includes(part) ? part : parts[0];
    if (!p) continue;
    const r = setEmailProp(next, tokens, { kind: "element" }, id, p, bp, state, prop, raw);
    if (!r) return null;
    next = r;
    any = true;
  }
  return any ? next : null;
}
