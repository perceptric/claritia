// The one line on top of Social's Analytics: what the period's own numbers say, sign-ups first. It says nothing when
// the numbers are too small to say anything.
import type { Insights } from "./shape.ts";

const PCT = 100;
/** A change smaller than this, in percent, isn't news. */
const NEWS = 10;
/** Fewer sign-ups than this say nothing about which network brings them. */
const FEW = 5;
const nf = (n: number) => n.toLocaleString("en-US");

export function takeaway(d: Pick<Insights, "days" | "current" | "previous" | "signups">): string {
  const { total, previous, by_source } = d.signups;
  const top = by_source[0];
  if (total >= FEW && top) {
    if (by_source.length === 1) return `All ${nf(total)} social sign-ups came from ${top.source}`;
    if (top.n > (by_source[1]?.n ?? 0)) return `${top.source} brought ${nf(top.n)} of ${nf(total)} social sign-ups`;
    return `Social brought ${nf(total)} sign-ups, against ${nf(previous)} in the previous ${d.days} days`;
  }
  const { current: c, previous: p } = d;
  if (c.reach && p.reach) {
    const moved = Math.round(((c.reach - p.reach) / p.reach) * PCT);
    if (Math.abs(moved) >= NEWS) return `Reach is ${moved > 0 ? "up" : "down"} ${Math.abs(moved)}% on the previous ${d.days} days`;
  }
  return c.reach && c.posts ? `${nf(c.posts)} ${c.posts === 1 ? "post" : "posts"}, with a reach of ${nf(c.reach)}` : "";
}
