"use client";

// People on your lists by day, for Email › Performance (docs/redesign-plan.md R2): this period as a black line over a
// light fill, the period before as a dashed gray line, three hairline guides and five dates under it. Hovering, or the
// arrow keys once the chart has focus, shows one day's count (and the same day of the period before) above it. Screen
// readers get one sentence with the change over the period.

import { useId, useState } from "react";

export type Point = { d: string; n: number };

const W = 880;
const H = 200;
const PAD = 8;
const PCT = 100;
const GUIDE_COUNT = 4;
const GUIDES = Array.from({ length: GUIDE_COUNT }, (_, i) => i / (GUIDE_COUNT - 1));
const HALF = 0.5;
const DAY_END = 10;
const INNER = H - PAD - PAD;
const TICKS = 5;
const ROOM = 0.1;

const nf = (x: number) => x.toLocaleString("en-US");
const dayWords = (iso: string) => new Date(`${iso.slice(0, DAY_END)}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** `summary` replaces the sentence screen readers get, for a chart of something other than people on lists. */
export function SubscriberChart({ series, before = [], period, summary: said }: { series: Point[]; before?: Point[]; period: string; summary?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const last = series.length - 1;
  const values = [...series, ...before].map((p) => p.n);
  const top = Math.max(...values, 1);
  const bottom = Math.min(...values, top);
  const spread = top - bottom || Math.max(1, top * ROOM);
  const hi = top + spread * ROOM;
  const lo = Math.max(0, bottom - spread * ROOM);
  const x = (i: number) => (last > 0 ? (i / last) * W : W * HALF);
  const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo || 1)) * INNER;
  const path = (ps: Point[]) => ps.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.n).toFixed(1)}`).join(" ");
  const first = series[0];
  const end = series[last];
  if (!first || !end) return null;
  const change = end.n - first.n;
  const summary = said ?? `${nf(end.n)} people on your lists, ${change >= 0 ? "up" : "down"} ${nf(Math.abs(change))} in ${period}.`;
  const shown = at === null ? null : series[at];
  const then = at === null ? null : before[at];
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
  const ticks = Array.from({ length: Math.min(TICKS, series.length) }, (_, i) => series[Math.round((i / Math.max(1, Math.min(TICKS, series.length) - 1)) * last)]!);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p id={`${id}-read`} aria-live="polite" className="min-h-5 text-[12px] text-muted tabular-nums">
        {shown ? (
          <>
            <span className="text-ink">{dayWords(shown.d)}</span>: {nf(shown.n)}
            {then ? `, ${nf(then.n)} the period before` : ""}
          </>
        ) : null}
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
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-[200px] w-full text-ink" aria-hidden="true">
          {GUIDES.map((g) => (
            <line key={g} x1="0" x2={W} y1={PAD + g * INNER} y2={PAD + g * INNER} className="stroke-line-light" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={`${path(series)} L${x(last)} ${H} L0 ${H}Z`} className="fill-ink/[0.04]" />
          {before.length > 1 ? <path d={path(before.slice(0, series.length))} fill="none" className="stroke-faint" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" /> : null}
          <path d={path(series)} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {shown && at !== null ? <line x1={x(at)} x2={x(at)} y1={0} y2={H} className="stroke-line-strong" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
        </svg>
        {shown && at !== null ? (
          <span aria-hidden="true" className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink shadow-[0_0_0_2px_var(--color-card)]" style={{ left: `${(x(at) / W) * PCT}%`, top: `${(y(shown.n) / H) * PCT}%` }} />
        ) : null}
      </div>
      <div aria-hidden="true" className="flex justify-between gap-2 pt-1 text-[12px] text-faint tabular-nums">
        {ticks.map((t, i) => (
          <span key={`${t.d}-${i}`}>{dayWords(t.d)}</span>
        ))}
      </div>
    </div>
  );
}
