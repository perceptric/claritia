// The parts every bar and line chart is drawn from (docs/brand.md, Charts): `Meter` is how far along something is
// toward a limit or a goal, `LinePlot` a smooth line over days or hours with a dot on the latest. All wear the one data
// color, `data` on its pale track `data-soft`, and a meter turns amber or red near its limit. `rest` adds the part that
// was lost after it, in soft red, for a form's pages (the people who left there). A list of counts has no
// bars: the number says it.

import { curve, type Spot } from "@/lib/curve";

const FULL = 100;
/** The shortest fill once there is anything to show, in percent, so a first few still show. */
const LEAST = 2;

const TONES = {
  data: ["bg-data", "bg-data-soft"],
  warning: ["bg-warning", "bg-warning-soft"],
  danger: ["bg-danger", "bg-danger-soft"],
} as const;
const SIZES = { sm: "h-1", md: "h-1.5", lg: "h-3" } as const;

type MeterProps = {
  value: number;
  max: number;
  /** What it measures, for screen readers. Left out when the words beside it say the same. */
  label?: string;
  /** Work that is running and will finish, in place of a level. */
  running?: boolean;
  tone?: keyof typeof TONES;
  size?: keyof typeof SIZES;
  /** A line across the bar, in percent, such as where a sync stops for the day. */
  stop?: number;
  className?: string;
};

export function Meter({ value, max, label, running = false, tone = "data", size = "md", stop, className = "w-full" }: MeterProps) {
  const [fill, track] = TONES[tone];
  const share = max > 0 ? Math.min(FULL, (value / max) * FULL) : FULL;
  const said = label ? { role: running ? "progressbar" : "meter", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": max, "aria-valuenow": Math.min(value, max) } : { "aria-hidden": true };
  return (
    <span {...said} className={`relative block min-w-0 overflow-hidden rounded-full ${SIZES[size]} ${track} ${className}`}>
      <span className={`block h-full rounded-full transition-[width] duration-[var(--duration-slow)] ease-out motion-reduce:transition-none ${fill}`} style={{ width: `${value > 0 ? Math.max(LEAST, share) : max > 0 ? 0 : FULL}%` }} />
      {stop === undefined ? null : <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${stop}%` }} />}
    </span>
  );
}

/**
 * One funnel (a form's Submissions): how many got this far at each step, and their share of the first. Columns from the
 * left on a computer, rows on a phone; the last step is the solid one.
 */
export function Funnel({ steps, label }: { steps: { label: string; n: number }[]; label: string }) {
  const first = steps[0]?.n ?? 0;
  return (
    <ol aria-label={label} data-funnel="" className="m-0 grid list-none grid-flow-col auto-cols-[minmax(92px,1fr)] gap-[2px] overflow-x-auto p-0 max-[600px]:grid-flow-row max-[600px]:auto-cols-auto max-[600px]:gap-[10px]">
      {steps.map((x, i) => {
        const share = first ? Math.round((x.n / first) * FULL) : 0;
        return (
          <li key={`${i}${x.label}`} data-funnel-step={x.label} className="grid min-w-0 grid-cols-[auto_1fr] items-baseline gap-x-2 max-[600px]:grid-cols-[minmax(0,1fr)_auto_38px] max-[600px]:gap-y-[4px]">
            <span aria-hidden="true" className="col-span-full mb-[9px] flex h-[132px] items-end border-b border-line max-[600px]:order-4 max-[600px]:mb-0 max-[600px]:h-[10px] max-[600px]:border-0">
              <i
                className={`block h-[max(var(--share),3px)] w-full rounded-t-[4px] transition-[height] duration-[var(--duration-slow)] ease-out motion-reduce:transition-none max-[600px]:h-full max-[600px]:w-[max(var(--share),3px)] max-[600px]:rounded-l-none max-[600px]:rounded-r-[4px] ${i === steps.length - 1 ? "bg-data" : "bg-data-soft"}`}
                style={{ "--share": `${share}%` } as React.CSSProperties}
              />
            </span>
            <span className="pl-[2px] text-[22px] leading-[1.2] font-bold tracking-[-0.02em] text-ink tabular-nums max-[600px]:order-2 max-[600px]:text-[16px]">{x.n.toLocaleString("en-US")}</span>
            <span className="text-[13px] text-muted tabular-nums max-[600px]:order-3 max-[600px]:text-right">{share}%</span>
            <span className="col-span-full pt-[1px] pr-2 pb-[2px] pl-[2px] text-[13px] font-medium [overflow-wrap:anywhere] text-ink max-[600px]:order-1 max-[600px]:col-span-1 max-[600px]:p-0">{x.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

const GUIDE_COUNT = 4;
const GUIDES = Array.from({ length: GUIDE_COUNT }, (_, i) => i / (GUIDE_COUNT - 1));

/** The size a line chart is drawn at before it stretches to its card, and the room above and below the line. */
export const PLOT = { w: 880, h: 200, pad: 8 } as const;
export const plotY = (share: number) => PLOT.pad + (1 - share) * (PLOT.h - PLOT.pad * 2);

function Dot({ at: [x, y] }: { at: Spot }) {
  return <span aria-hidden="true" className="pointer-events-none absolute size-[10px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-data shadow-[0_0_0_2px_var(--color-card)]" style={{ left: `${(x / PLOT.w) * FULL}%`, top: `${(y / PLOT.h) * FULL}%` }} />;
}

/** The line over its light fill, the period before as a gray one, and a dot on the latest point or the one in hand. */
export function LinePlot({ points, before = [], at }: { points: Spot[]; before?: Spot[]; at: number | null }) {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  const line = curve(points);
  const held = at === null ? undefined : points[at];
  return (
    <>
      <svg viewBox={`0 0 ${PLOT.w} ${PLOT.h}`} preserveAspectRatio="none" className="block h-[200px] w-full" aria-hidden="true">
        {GUIDES.map((g) => (
          <line key={g} x1="0" x2={PLOT.w} y1={plotY(g)} y2={plotY(g)} className="stroke-line-light" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={`${line} L${last[0]} ${PLOT.h} L${first[0]} ${PLOT.h}Z`} className="fill-data/10" />
        {before.length > 1 ? <path d={curve(before)} fill="none" className="stroke-line-strong" strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" /> : null}
        <path d={line} fill="none" className="stroke-data" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {held ? <line x1={held[0]} x2={held[0]} y1={0} y2={PLOT.h} className="stroke-line-strong" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
      </svg>
      <Dot at={held ?? last} />
    </>
  );
}
