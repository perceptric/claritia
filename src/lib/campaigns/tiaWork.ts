// What Tia finished and what she's on, for a campaign's Overview (docs/tia-works-plan.md): each draft she handed back,
// tied to its piece on the plan, so the screen shows a piece once, with her note's things to check beside it. Pure.

import { workOf } from "../agent/made.ts";
import { noteParts } from "./note.ts";
import { unwritten } from "./pieces.ts";
import type { Item, TaskRow } from "./shape.ts";

/** One thing to look at: a piece's draft, or something she made that isn't on the plan. */
export type Draft = { key: string; name: string; kind: string; href: string; item: Item | null; emailId: string | null };
/** A task she handed back: what it left to look at, her line about it and what she asks a person to check. */
export type Handed = { task: TaskRow; drafts: Draft[]; summary: string; checks: string[] };

const PIECE = /\/piece\/([0-9a-f-]{36})$/;
/** When the first of its drafts goes out: the next to go is the first to look at, and what has no date is last. */
const soonest = (h: Handed) => Math.min(...h.drafts.map((d) => (d.item?.goes_out ? Date.parse(d.item.goes_out) : Number.MAX_VALUE)), Number.MAX_VALUE);
/** Lists and notes about the work, not work to look at. */
const NOT_WORK = new Set(["Task", "Campaign", "Note", "Comment"]);
const isTias = (t: TaskRow) => t.assignee === "tia";

export function handedBack(tasks: TaskRow[], items: Item[]): Handed[] {
  return tasks
    .filter((t) => isTias(t) && t.status === "review")
    .map((task) => {
      const drafts = new Map<string, Draft>();
      for (const m of task.tia_made ?? []) {
        if (NOT_WORK.has(m.kind)) continue;
        const work = workOf(m.href);
        const piece = PIECE.exec(m.href)?.[1];
        const item = items.find((i) => (work && i.ref === work.id) || (piece && i.id === piece)) ?? null;
        const key = item?.id ?? m.href;
        // A piece planned in the same run, with nothing written, is still a piece to write.
        if (drafts.has(key) || (item && unwritten(item))) continue;
        drafts.set(key, { key, name: item?.title ?? m.name, kind: m.kind, href: m.href, item, emailId: work?.kind === "email" ? work.id : null });
      }
      const own = items.find((i) => i.id === task.item_id);
      if (own && !unwritten(own) && !drafts.has(own.id)) drafts.set(own.id, { key: own.id, name: own.title, kind: "", href: "", item: own, emailId: own.kind === "email" && own.ref ? own.ref : null });
      const { summary, checks } = noteParts(task.tia_note);
      // An approved piece needs nothing more from anyone.
      return { task, drafts: [...drafts.values()].filter((d) => !d.item || d.item.status === "draft"), summary, checks };
    })
    .sort((a, b) => soonest(a) - soonest(b));
}

/** The tasks that approving `approved` finishes: every draft of theirs is approved, and nothing else is left to look at. */
export const finishedBy = (handed: Handed[], approved: Item[]) =>
  handed.filter((h) => h.drafts.length > 0 && h.drafts.every((d) => d.item && approved.some((a) => a.id === d.item!.id))).map((h) => h.task);

/** Her open task for each piece: she's writing it, or she's blocked and her note says on what. */
export const openFor = (tasks: TaskRow[]) => new Map(tasks.filter((t) => isTias(t) && t.item_id && t.status !== "done" && t.status !== "review").map((t) => [t.item_id!, t]));
/** A task of hers a person has to help with, that isn't for one piece. */
export const stuck = (tasks: TaskRow[]) => tasks.filter((t) => isTias(t) && t.status === "blocked" && !t.item_id);
export const working = (tasks: TaskRow[]) => tasks.some((t) => isTias(t) && (t.status === "todo" || t.status === "doing"));

/** "3 emails", "2 forms", or "4 drafts" when they're of several kinds. */
export function countOf(drafts: Draft[]): string {
  const kinds = new Set(drafts.map((d) => (d.emailId ? "email" : d.kind.toLowerCase())));
  const word = kinds.size === 1 && [...kinds][0] ? [...kinds][0]! : "draft";
  return `${drafts.length} ${word}${drafts.length === 1 ? "" : "s"}`;
}
