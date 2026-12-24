"use client";

// The top of a form's Results (docs/forms-redesign-plan.md Part A 3, docs/forms-tidy.md): Views, Started, Fills and
// Time to fill in one row with the range they cover, then two cards, each only once it has something to show: Where people stop (each page with how many reached it as a bar, the drop
// from the page before, red when over half, and Ask Tia why) and Where fills come from (each channel, its fills and
// share). One call: form_results_summary (214).

import { useMemo } from "react";
import { channelRows, count, dropText, resultLines, stopRows, tiaWhy, type Summary } from "@/lib/forms/overviewWords";
import { AiMark } from "../Ai";
import { Meter } from "../Chart";
import { ASK_TIA_EVENT } from "../AgentBar";
import { Button, ErrorNote, must, useLoad, type ViewProps } from "../ui";
import { NumbersStrip } from "./Numbers";

const LABELS = ["Views", "Started", "Fills"];
const CARD = "flex min-w-0 flex-col gap-2 rounded-xl bg-card px-4 py-3 shadow-rest";
const TITLE = "text-[16px] font-bold tracking-[-0.018em] text-ink";

/**
 * A Form Studio page's pages, in order, by name: each step's heading, else its first question's label. Its body holds
 * one step, so the database knows only the first page's name. None for a page without steps.
 */
export function studioPages(html: string): string[] {
  if (!html || typeof DOMParser === "undefined") return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const steps = [...doc.querySelectorAll("[data-cl-step]:not([data-cl-field])")].filter((s) => !s.closest("[data-cl-thanks]"));
  return steps.map((s) => (s.querySelector("h1, h2, h3, .heading")?.textContent ?? s.querySelector("label, [data-cl-label]")?.textContent ?? "").trim());
}

export function ResultsTop({ sb, formId, name, days, tick, html = "", range }: Pick<ViewProps, "sb"> & { formId: string; name: string; days: number; tick: number; html?: string; /** The range picker. */ range: React.ReactNode }) {
  const sum = useLoad(async () => must(await sb.rpc("form_results_summary", { p_form: formId, p_days: days })) as Summary, `${formId}:${days}:${tick}`);
  const named = useMemo(() => studioPages(html), [html]);
  const r = sum.data ? { ...sum.data, pages: named.length > sum.data.pages.length ? named : sum.data.pages } : null;
  // Before anyone starts the form there's nobody to have stopped.
  const stops = !!r && (r.starts > 0 || r.fills > 0);
  return (
    <>
      <NumbersStrip lines={r ? resultLines(r) : null} labels={LABELS} end={range} />
      {sum.error ? (
        <div className="px-4 pt-3">
          <ErrorNote message={sum.error} onRetry={sum.reload} />
        </div>
      ) : null}
      {r && (stops || r.channels.length) ? (
        <div className="flex min-w-0 flex-wrap items-stretch gap-4 p-4">
          {stops ? <StopCard r={r} name={name} /> : null}
          {r.channels.length ? <ChannelCard r={r} /> : null}
        </div>
      ) : null}
    </>
  );
}

/** Where people stop: a row a page, the bar as wide as its share of the views. */
function StopCard({ r, name }: { r: Summary; name: string }) {
  const rows = stopRows(r);
  const top = Math.max(...rows.map((x) => x.n), 1);
  const ask = () => window.dispatchEvent(new CustomEvent(ASK_TIA_EVENT, { detail: { text: tiaWhy(name, r.days, rows) } }));
  return (
    <section aria-label="Where people stop" data-results-card="stop" className={`${CARD} flex-[2_1_420px]`}>
      <div className="flex min-h-8 flex-wrap items-center gap-2">
        <h3 className={`${TITLE} flex-1`}>Where people stop</h3>
        {r.views ? (
          <Button variant="plain" size="sm" onClick={ask}>
            <AiMark size={13} />
            Ask Tia why
          </Button>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        {rows.map((x) => (
          <div key={x.label} data-stop-row={x.label} className="grid min-w-0 grid-cols-[minmax(72px,1fr)_minmax(40px,3fr)_56px_44px] items-center gap-3">
            <span className="min-w-0 text-[13px] break-words text-ink">{x.label}</span>
            <Meter value={x.n} max={top} size="lg" />
            <span className="text-right text-[13px] text-ink tabular-nums">{count(x.n)}</span>
            <span className={`text-right text-[13px] tabular-nums ${x.bad ? "text-rose" : "text-muted"}`}>{dropText(x.drop)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Where fills come from: each channel, its fills and its share of them. */
function ChannelCard({ r }: { r: Summary }) {
  const rows = channelRows(r);
  return (
    <section aria-label="Where fills come from" data-results-card="channels" className={`${CARD} flex-[1_1_260px]`}>
      <div className="flex min-h-8 items-center">
        <h3 className={TITLE}>Where fills come from</h3>
      </div>
      <div className="flex flex-col">
        {rows.map((c) => (
          <div key={c.label} className="flex min-h-9 min-w-0 items-center gap-3 border-t border-line-light first:border-t-0">
            <span className="min-w-0 flex-1 text-[13px] break-words text-ink">{c.label}</span>
            <span className="text-[13px] text-ink tabular-nums">{count(c.fills)}</span>
            <span className="w-12 text-right text-[13px] text-muted tabular-nums">{c.share}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
