"use client";

// Forms' small number parts (docs/forms-redesign-plan.md Part A): the strip of numbers over the Forms list and over a
// form's Results, a form's line of fills a day, and where it lives.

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

/** Numbers side by side, each a label, the number and one line; gray bars until they load. */
export function NumbersStrip({ lines, labels }: { lines: StatLine[] | null; labels: string[] }) {
  const shown = lines ?? labels.map((label): StatLine => ({ label, value: "", note: "", tone: "flat" }));
  return (
    <dl aria-label="Numbers" className="grid shrink-0 grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-px border-b border-line bg-line-light">
      {shown.map((l) => (
        <div key={l.label} className="flex min-w-0 flex-col gap-0.5 bg-card px-4 py-3.5 md:px-6">
          <dt className="text-[13px] font-medium text-muted">{l.label}</dt>
          <dd className="text-[28px] leading-[34px] font-bold tracking-[-0.035em] break-words text-ink tabular-nums">{lines ? l.value : <span className="anim-shimmer inline-block h-5 w-14 rounded-full bg-paper-deep align-middle" />}</dd>
          <dd className={`min-h-[18px] text-[13px] break-words tabular-nums ${TONE[l.tone]}`}>{l.note}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A form's fills a day as a small line with a dot on the latest day: green, or gray when falling. */
export function Spark({ perDay, label }: { perDay: number[]; label: string }) {
  const points = sparkPoints(perDay, SPARK_W - SPARK_PAD, SPARK_H, SPARK_PAD);
  const end = points.at(-1);
  if (!end || !perDay.some((n) => n > 0)) return <span className="text-faint">None yet</span>;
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
