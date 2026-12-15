"use client";

// A reader's stars (docs/transactional-newsletter-v4-plan.md K8): five small stars, the earned ones filled green, and
// the Stats card of how many readers have each.

import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_STARS } from "@/lib/newsletters/readers";
import { Star } from "../../../Icons";
import { must, useQuery } from "../../ui";
import { n } from "../newsletterParts";
import { starCountsKey } from "./data";

const STAR_SIZE = 13;

export function Stars({ value, size = STAR_SIZE }: { value: number | null; size?: number }) {
  if (value === null) return <span className="text-[12.5px] text-faint">–</span>;
  return (
    <span className="flex items-center gap-0.5" role="img" aria-label={`${value} of ${MAX_STARS} stars`}>
      {Array.from({ length: MAX_STARS }, (_, i) => (
        <Star key={i} size={size} className={i < value ? "fill-current text-signal" : "text-line"} />
      ))}
    </span>
  );
}

type Counts = { now: number[]; before: number[] };
const PERCENT = 100;

/** Stats: how many readers have each star count, and the change since 30 days ago. */
export function StarMix({ sb, topic }: { sb: SupabaseClient; topic: string }) {
  const counts = useQuery(starCountsKey(topic), async () => must(await sb.rpc("publication_star_counts", { p_topic: topic })) as Counts);
  const c = counts.data;
  if (!c) return null;
  const total = c.now.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const rows = c.now.map((count, i) => ({ stars: i + 1, count, before: c.before[i] ?? 0 })).reverse();
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[14px] font-semibold text-ink">Engagement</h3>
        <span className="text-[12.5px] text-muted">vs 30 days ago</span>
      </div>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => {
          const diff = r.count - r.before;
          return (
            <li key={r.stars} className="grid min-w-0 grid-cols-[auto_1fr_auto] items-center gap-3">
              <Stars value={r.stars} size={12} />
              <span className="h-2 min-w-0 overflow-hidden rounded-full bg-paper">
                <span className="block h-full rounded-full bg-signal" style={{ width: `${(r.count / total) * PERCENT}%` }} />
              </span>
              <span className="flex min-w-[88px] items-baseline justify-end gap-2 text-[13px] tabular-nums">
                <span className="text-ink">{n(r.count)}</span>
                <span className={diff ? "text-muted" : "text-faint"}>{`${diff > 0 ? "+" : ""}${n(diff)}`}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
