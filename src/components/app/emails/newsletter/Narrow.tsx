"use client";

// Publish › Only some readers (docs/transactional-newsletter-v4-plan.md K9): narrow a post to readers with any of
// some tags or in any of some segments, and within a range of stars, with the live count (newsletter_post_count).
// The publish route sends the same filter, and newsletter_post_send drops everyone else.

import { useState } from "react";
import { MAX_STARS, narrows, type ReaderFilter } from "@/lib/newsletters/readers";
import { Select } from "../../Select";
import { Button, must, useQuery } from "../../ui";
import { n } from "../newsletterParts";
import { segmentsKey, tagsKey, type Audience, type TagRow } from "./data";
import type { ShellProps } from "./Shell";

const STAR_OPTIONS = Array.from({ length: MAX_STARS }, (_, i) => ({ value: i + 1, label: `${i + 1} ${i ? "stars" : "star"}` }));

export function Narrow({ sb, ws, pub, audience, value, onChange }: ShellProps & { audience: Audience; value: ReaderFilter; onChange: (f: ReaderFilter) => void }) {
  const [open, setOpen] = useState(() => narrows(value));
  const tags = useQuery(tagsKey(ws.id), async () => must(await sb.rpc("audience_tags", { p_ws: ws.id })) as TagRow[]);
  const segments = useQuery(segmentsKey(ws.id), async () => must(await sb.rpc("audience_segments", { p_ws: ws.id })) as TagRow[]);
  const on = narrows(value);
  const count = useQuery(`newsletter_post_count:${pub.topic_id}:${audience}:${JSON.stringify(value)}`, async () =>
    on ? (must(await sb.rpc("newsletter_post_count", { p_topic: pub.topic_id, p_audience: audience, p_filter: value })) as { all: number; count: number }) : null,
  );
  const set = (p: Partial<ReaderFilter>) => onChange({ ...value, ...p });
  if (!open) {
    return (
      <Button variant="plain" size="sm" className="self-start" onClick={() => setOpen(true)}>
        Only some readers
      </Button>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-2.5 rounded-lg bg-paper p-3.5">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Select<string>
          value=""
          options={(tags.data ?? []).map((t) => ({ value: t.id, label: t.name }))}
          onChange={() => {}}
          many={{ values: value.tags, onChange: (v) => set({ tags: v }) }}
          placeholder="Any tag"
          ariaLabel="Tags"
          className="min-w-0 flex-1 basis-[160px]"
        />
        <Select<string>
          value=""
          options={(segments.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
          onChange={() => {}}
          many={{ values: value.segments, onChange: (v) => set({ segments: v }) }}
          placeholder="Any segment"
          ariaLabel="Segments"
          className="min-w-0 flex-1 basis-[160px]"
        />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] text-body">
        <span>Stars from</span>
        <Select<number> value={value.stars_min} options={STAR_OPTIONS.filter((o) => o.value <= value.stars_max)} onChange={(v) => set({ stars_min: v })} ariaLabel="Stars at least" className="w-[110px]" />
        <span>to</span>
        <Select<number> value={value.stars_max} options={STAR_OPTIONS.filter((o) => o.value >= value.stars_min)} onChange={(v) => set({ stars_max: v })} ariaLabel="Stars at most" className="w-[110px]" />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-[13px] text-ink tabular-nums">{on && count.data ? `${n(count.data.count)} of ${n(count.data.all)} readers` : "Everyone picked above"}</span>
        <span className="flex-1" />
        <Button variant="plain" size="sm" onClick={() => (onChange({ tags: [], segments: [], stars_min: 1, stars_max: MAX_STARS }), setOpen(false))}>
          Clear
        </Button>
      </div>
    </div>
  );
}
