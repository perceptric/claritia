"use client";

// A campaign's pieces in the order they go out, for its Overview: what someone still has to do on top, each with its
// one next step, then what's already set to go. A day is named once, and a piece nobody has written is dashed, as on
// the calendar. What Tia handed back shows once, in her card (TiaWork.tsx), and a piece she's writing says so.

import { noteParts } from "@/lib/campaigns/note";
import { byDate, isSocialPost, pieceKind, pieceName, pieceTarget, unwritten } from "@/lib/campaigns/pieces";
import type { Item, TaskRow } from "@/lib/campaigns/shape";
import { Check, Clock } from "../../Icons";
import { AiAvatar, AiMark } from "../Ai";
import { Meter } from "../Chart";
import { clock } from "../social/parts";
import { Button } from "../ui";
import { PieceMark, PieceTag } from "./pieceParts";

const TILE = 18;
const TODO = new Set<Item["status"]>(["idea", "draft", "failed"]);
const dayOf = (at: string | null) => (at ? new Date(at).toLocaleDateString([], { month: "short", day: "numeric" }) : "No date");
const weekday = (at: string) => new Date(at).toLocaleDateString([], { weekday: "short" });

export type AgendaActs = { busy: boolean; open: (i: Item) => void; change: (i: Item) => void; write: (list: Item[]) => void; openTask: (id: string) => void; approve: (list: Item[]) => void; schedule: () => void; social: () => void };

type AgendaProps = {
  items: Item[];
  /** Tia's card and what waits on someone, above the pieces, and how many things those hold. */
  work: React.ReactNode;
  waiting: React.ReactNode;
  waitingCount: number;
  workCount: number;
  /** The pieces her card already shows. */
  shown: Set<string>;
  /** Her open task for each piece (tiaWork.ts). */
  tia: Map<string, TaskRow>;
};

export function Agenda({ items, work, waiting, waitingCount, workCount, shown, tia, ...act }: AgendaProps & AgendaActs) {
  // A piece with an approver waits in the rows above, until they answer.
  const mine = items.filter((i) => !shown.has(i.id) && (!i.approver || i.approved_at || !TODO.has(i.status) || unwritten(i))).sort(byDate);
  const todo = mine.filter((i) => TODO.has(i.status));
  const next = mine.filter((i) => i.status === "ready" || i.status === "scheduled");
  const ideas = todo.filter((i) => unwritten(i) && !tia.has(i.id));
  const drafts = todo.filter((i) => i.status === "draft" && !unwritten(i));
  const ready = next.filter((i) => i.status === "ready");
  const written = items.filter((i) => !unwritten(i)).length;
  const count = todo.length + waitingCount + workCount;
  // One black button: the step that has to come first.
  const first = workCount > 1 ? "work" : ideas.length > 1 ? "write" : drafts.length > 1 ? "approve" : "schedule";
  const look = (step: string) => (step === first ? ("primary" as const) : ("ghost" as const));
  if (!count && !next.length) return null;
  return (
    <section aria-label="Action items" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-h-8 min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-[16px] font-bold tracking-[-0.018em] text-ink">{count ? "Action items" : "Coming up"}</h2>
        {items.length ? (
          <span className="flex items-center gap-2 text-[13px] text-muted tabular-nums">
            <Meter label="Pieces written" value={written} max={items.length} className="w-20" />
            {`${written} of ${items.length} written`}
          </span>
        ) : null}
        <span className="flex-1" />
        {[...todo, ...next].some(isSocialPost) ? (
          <Button variant="ghost" size="sm" onClick={act.social}>
            Open in Social
          </Button>
        ) : null}
        {ready.length ? (
          <Button variant={look("schedule")} size="sm" disabled={act.busy} onClick={act.schedule} icon={<AiMark size={13} />}>
            {`Schedule ${ready.length}`}
          </Button>
        ) : null}
        {drafts.length > 1 ? (
          <Button variant={look("approve")} size="sm" onClick={() => act.approve(drafts)}>
            {`Approve all ${drafts.length}`}
          </Button>
        ) : null}
        {ideas.length > 1 ? (
          <Button variant={look("write")} size="sm" disabled={act.busy} onClick={() => act.write(ideas)} icon={<AiMark size={13} />}>
            {`Write all ${ideas.length}`}
          </Button>
        ) : null}
      </div>
      {work}
      {waitingCount ? <ul className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">{waiting}</ul> : null}
      {todo.length ? <Rows items={todo} tia={tia} act={act} /> : null}
      {next.length ? (
        <>
          {count ? <h3 className="mt-3 text-[14px] font-semibold text-ink">Coming up</h3> : null}
          <Rows items={next} tia={tia} act={act} />
        </>
      ) : null}
    </section>
  );
}

function Rows({ items, tia, act }: { items: Item[]; tia: Map<string, TaskRow>; act: AgendaActs }) {
  return (
    <ul className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
      {items.map((i, n) => {
        const again = n > 0 && dayOf(items[n - 1]!.goes_out) === dayOf(i.goes_out);
        const idea = unwritten(i);
        const task = idea ? tia.get(i.id) : undefined;
        const blocked = task?.status === "blocked";
        return (
          <li key={i.id} data-piece={i.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-light px-4 py-2.5 last:border-b-0">
            <span className={`w-[52px] shrink-0 text-[13px] leading-[18px] tabular-nums ${again ? "invisible" : ""}`}>
              <span className="block font-semibold text-ink">{dayOf(i.goes_out)}</span>
              {i.goes_out ? <span className="block text-[12px] text-muted">{weekday(i.goes_out)}</span> : null}
            </span>
            <span className={`grid size-9 shrink-0 place-content-center rounded-md ${idea ? "outline-1 -outline-offset-1 outline-line-strong outline-dashed" : "shadow-chip"}`}>
              <PieceMark piece={i} size={TILE} />
            </span>
            <span className="min-w-[160px] flex-1 text-[14px] break-words text-ink">
              {pieceTarget(i) ? (
                <button type="button" onClick={() => act.open(i)} className="rounded-sm text-left font-medium hover:underline focus-visible:shadow-focus">
                  {pieceName(i)}
                </button>
              ) : (
                <span className="font-medium">{pieceName(i)}</span>
              )}
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted tabular-nums">
                {pieceKind(i)}
                {i.goes_out ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} />
                    {clock(i.goes_out)}
                  </span>
                ) : null}
                {idea ? null : <PieceTag status={i.status} />}
              </span>
              {blocked ? <span className="mt-0.5 block text-[13px] text-body">{noteParts(task!.tia_note).summary}</span> : null}
            </span>
            <span className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
              {task && !blocked ? (
                <span role="status" className="inline-flex min-h-8 items-center gap-1.5 text-[13px] text-muted">
                  <AiAvatar size={18} />
                  Tia is writing
                </span>
              ) : blocked ? (
                <Button variant="ghost" size="sm" icon={<AiMark size={13} />} onClick={() => act.openTask(task!.id)}>
                  Help Tia
                </Button>
              ) : idea ? (
                <Button variant="ghost" size="sm" disabled={act.busy} onClick={() => act.write([i])}>
                  Write
                </Button>
              ) : i.status === "draft" ? (
                <>
                  <Button variant="plain" size="sm" onClick={() => act.change(i)}>
                    Change
                  </Button>
                  <Button variant="ghost" size="sm" icon={<Check size={13} />} onClick={() => act.approve([i])}>
                    Approve
                  </Button>
                </>
              ) : i.status === "failed" ? (
                <Button variant="ghost" size="sm" onClick={() => act.open(i)}>
                  Open
                </Button>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
