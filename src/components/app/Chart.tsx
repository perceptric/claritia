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
  /** What was lost, drawn after the value with no track behind it: the people who left a form's page. */
  rest?: number;
  className?: string;
};

export function Meter({ value, max, label, running = false, tone = "data", size = "md", stop, rest, className = "w-full" }: MeterProps) {
  const [fill, track] = TONES[tone];
  const share = max > 0 ? Math.min(FULL, (value / max) * FULL) : FULL;
  const said = label ? { role: running ? "progressbar" : "meter", "aria-label": label, "aria-valuemin": 0, "aria-valuemax": max, "aria-valuenow": Math.min(value, max) } : { "aria-hidden": true };
  if (rest !== undefined) {
    const part = (n: number) => ({ width: `${n > 0 && max > 0 ? Math.max(LEAST, (n / max) * FULL) : 0}%` });
    return (
      <span {...said} className={`flex min-w-0 gap-[2px] ${SIZES[size]} ${className}`}>
        <span className="h-full rounded-[3px] bg-data" style={part(value)} />
        <span className="h-full rounded-[3px] bg-danger/45" style={part(rest)} />
      </span>
    );
  }
  return (
    <span {...said} className={`relative block min-w-0 overflow-hidden rounded-full ${SIZES[size]} ${track} ${className}`}>
      <span className={`block h-full rounded-full transition-[width] duration-[var(--duration-slow)] ease-out motion-reduce:transition-none ${fill}`} style={{ width: `${value > 0 ? Math.max(LEAST, share) : max > 0 ? 0 : FULL}%` }} />
      {stop === undefined ? null : <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${stop}%` }} />}
    </span>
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
