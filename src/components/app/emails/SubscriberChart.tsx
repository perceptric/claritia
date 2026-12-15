"use client";

// People on your lists by day, for Email › Performance (docs/newsletter-v2-plan.md 3.1): one line in the signal green on a hairline
// baseline, no grid and no y-axis, so no number is guessed from a tick. The first and last counts sit at the ends;
// hovering, or the arrow keys once the chart has focus, shows one day's count above it. Screen readers get one
// sentence with the change over the period.

import { useId, useState } from "react";

export type Point = { d: string; n: number };

const W = 600;
const H = 140;
const TOP = 10;
const BOTTOM = 4;
const PCT = 100;

const nf = (x: number) => x.toLocaleString("en-US");
const dayWords = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function SubscriberChart({ series, period }: { series: Point[]; period: string }) {
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const last = series.length - 1;
  const max = Math.max(1, ...series.map((p) => p.n));
  const x = (i: number) => (last > 0 ? (i / last) * W : 0);
  const y = (v: number) => H - BOTTOM - (v / max) * (H - TOP - BOTTOM);
  const line = series.map((p, i) => `${x(i).toFixed(1)},${y(p.n).toFixed(1)}`).join(" ");
  const first = series[0];
  const end = series[last];
  if (!first || !end) return null;
  const change = end.n - first.n;
  const summary = `${nf(end.n)} subscribers, ${change >= 0 ? "up" : "down"} ${nf(Math.abs(change))} in ${period}.`;
  const shown = at === null ? null : series[at];
  const move = (i: number) => setAt(Math.max(0, Math.min(last, i)));
  const onKey = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) move((at ?? last) + step);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(last);
    else if (e.key === "Escape") setAt(null);
    else return;
    e.preventDefault();
  };
  const onPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    move(Math.round(((e.clientX - box.left) / Math.max(1, box.width)) * last));
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p id={`${id}-read`} aria-live="polite" className="min-h-5 text-[13px] text-muted tabular-nums">
        {shown ? (
          <>
            <span className="text-ink">{dayWords(shown.d)}</span>: {nf(shown.n)}
          </>
        ) : (
          `${dayWords(first.d)} to today`
        )}
      </p>
      <div
        tabIndex={0}
        role="img"
        aria-label={summary}
        aria-describedby={`${id}-read`}
        onKeyDown={onKey}
        onPointerMove={onPointer}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        className="relative cursor-crosshair rounded-md outline-none focus-visible:shadow-focus"
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-36 w-full text-signal" aria-hidden="true">
          <line x1="0" x2={W} y1={H - BOTTOM} y2={H - BOTTOM} className="stroke-line" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {shown && at !== null ? <line x1={x(at)} x2={x(at)} y1={TOP / 2} y2={H - BOTTOM} className="stroke-line-strong" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
        </svg>
        {shown && at !== null ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-signal shadow-[0_0_0_2px_var(--color-card)]"
            style={{ left: `${(x(at) / W) * PCT}%`, top: `${(y(shown.n) / H) * PCT}%` }}
          />
        ) : null}
      </div>
      <div aria-hidden="true" className="flex flex-wrap justify-between gap-2 text-[12px] text-muted tabular-nums">
        <span>
          {dayWords(first.d)}: {nf(first.n)}
        </span>
        <span>Today: {nf(end.n)}</span>
      </div>
    </div>
  );
}
