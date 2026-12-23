// A smooth line through the points of a chart (monotone cubic, Fritsch and Carlson): it passes through every point and
// never rises above or dips below the two it joins, so a quiet day never looks busier than it was.

export type Spot = readonly [x: number, y: number];

const THIRD = 3;
/** How steep a point's slope may be beside the flatter of its two sides before the curve would overshoot. */
const STEEPEST = 3;
const f = (n: number) => n.toFixed(1);

/** The slope at each point: flat at a peak, a dip or beside a level stretch, else between its two sides. */
function slopes(points: readonly Spot[]): number[] {
  const rise = points.slice(1).map((p, i) => (p[1] - points[i]![1]) / (p[0] - points[i]![0] || 1));
  return points.map((_, i) => {
    const before = rise[i - 1];
    const after = rise[i];
    if (before === undefined || after === undefined) return before ?? after ?? 0;
    if (before * after <= 0) return 0;
    const mean = (before + after) / 2;
    return Math.sign(mean) * Math.min(Math.abs(mean), STEEPEST * Math.min(Math.abs(before), Math.abs(after)));
  });
}

/** An SVG path through `points`, left to right; "" for none. */
export function curve(points: readonly Spot[]): string {
  const first = points[0];
  if (!first) return "";
  const slope = slopes(points);
  return points.slice(1).reduce((d, [x, y], i) => {
    const [x0, y0] = points[i]!;
    const reach = (x - x0) / THIRD;
    return `${d} C${f(x0 + reach)} ${f(y0 + slope[i]! * reach)} ${f(x - reach)} ${f(y - slope[i + 1]! * reach)} ${f(x)} ${f(y)}`;
  }, `M${f(first[0])} ${f(first[1])}`);
}
