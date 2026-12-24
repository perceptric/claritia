"use client";

// Forms' small number parts (docs/forms-redesign-plan.md Part A): the row of numbers over a form's
// Results, a form's line of fills a day, and where it lives.

import { curve } from "@/lib/curve";
import { falling, livesWords, sparkPoints, type Lives, type StatLine } from "@/lib/forms/overviewWords";
import { Ic } from "./ic";

const TONE: Record<StatLine["tone"], string> = { up: "text-sage", down: "text-muted", flat: "text-muted" };
/** The small line's size and the room above and below it, in px. */
const SPARK_W = 96;
const SPARK_H = 24;
const SPARK_PAD = 4;
/** The dot on the latest day. */
const SPARK_DOT = 2.5;

/** An empty cell in a table: a quiet mark, with the word for screen readers. */
export const NONE = (
  <span className="text-faint">
    <span aria-hidden="true">–</span>
    <span className="sr-only">None</span>
  </span>
);

/** Numbers side by side in one row, each with what it means beside it; `end` is the range they cover. Gray bars until they load. */
export function NumbersStrip({ lines, labels, end }: { lines: StatLine[] | null; labels: string[]; end?: React.ReactNode }) {
  const shown = lines ?? labels.map((label): StatLine => ({ label, value: "", note: "", tone: "flat" }));
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 border-b border-line px-4 py-3">
      <dl aria-label="Numbers" className="flex min-w-0 flex-1 flex-wrap gap-x-10 gap-y-3">
        {shown.map((l) => (
          <div key={l.label} className="flex min-w-0 flex-col">
            <dt className="text-[13px] font-medium text-muted">{l.label}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2 text-[28px] leading-[34px] font-bold tracking-[-0.035em] text-ink tabular-nums">
              {lines ? l.value : <span className="anim-shimmer inline-block h-5 w-14 rounded-full bg-paper-deep align-middle" />}
              {l.note ? <span className={`text-[13px] font-normal tracking-normal ${TONE[l.tone]}`}>{l.note}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      {end}
    </div>
  );
}

/** A form's fills a day as a small line with a dot on the latest day: green, or gray when falling. */
export function Spark({ perDay, label }: { perDay: number[]; label: string }) {
  const points = sparkPoints(perDay, SPARK_W - SPARK_PAD, SPARK_H, SPARK_PAD);
  const end = points.at(-1);
  if (!end || !perDay.some((n) => n > 0)) return NONE;
  const down = falling(perDay);
  return (
    <svg width={SPARK_W} height={SPARK_H} viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} role="img" aria-label={label} data-spark={down ? "falling" : "rising"} className="block">
      <path d={curve(points)} fill="none" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" className={down ? "stroke-line-strong" : "stroke-data"} />
      <circle cx={end[0]} cy={end[1]} r={SPARK_DOT} className={down ? "fill-line-strong" : "fill-data"} />
    </svg>
  );
}

/** Where a form lives: an icon and the words, cut short with the full address on hover. */
export function LivesOn({ lives }: { lives: Lives | null | undefined }) {
  const w = livesWords(lives);
  if (w.quiet) return <span className="text-faint">{w.text}</span>;
  return (
    <span data-lives={lives?.kind} title={w.title} className="inline-flex max-w-[240px] min-w-0 items-center gap-1.5 text-muted">
      <Ic n={w.icon} className="text-faint" />
      <span className="min-w-0 truncate">{w.text}</span>
    </span>
  );
}
