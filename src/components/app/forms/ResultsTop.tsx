"use client";

// The top of a form's Results (docs/forms-redesign-plan.md Part A 3): Views, Started, Fills and Time to fill
// for the range in view, then two cards: Where people stop (each page with how many reached it as a black bar, the drop
// from the page before, red when over half, and Ask Tia why) and Where fills come from (each channel, its fills and
// share). One call: form_results_summary (214).

import { useMemo } from "react";
import { channelRows, count, dropText, resultLines, stopRows, tiaWhy, type Summary } from "@/lib/forms/overviewWords";
import { AiMark } from "../Ai";
import { ASK_TIA_EVENT } from "../AgentBar";
import { Button, ErrorNote, must, useLoad, type ViewProps } from "../ui";
import { NumbersStrip } from "./Numbers";

const LABELS = ["Views", "Started", "Fills", "Time to fill"];
const PERCENT = 100;
const CARD = "flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 shadow-rest";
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

export function ResultsTop({ sb, formId, name, days, tick, html = "" }: Pick<ViewProps, "sb"> & { formId: string; name: string; days: number; tick: number; html?: string }) {
  const sum = useLoad(async () => must(await sb.rpc("form_results_summary", { p_form: formId, p_days: days })) as Summary, `${formId}:${days}:${tick}`);
  const named = useMemo(() => studioPages(html), [html]);
  const r = sum.data ? { ...sum.data, pages: named.length > sum.data.pages.length ? named : sum.data.pages } : null;
  return (
    <>
      <NumbersStrip lines={r ? resultLines(r) : null} labels={LABELS} />
      {sum.error ? (
        <div className="px-4 pt-3">
          <ErrorNote message={sum.error} onRetry={sum.reload} />
        </div>
      ) : null}
      {r ? (
        <div className="flex min-w-0 flex-wrap items-stretch gap-4 p-4">
          <StopCard r={r} name={name} />
          <ChannelCard r={r} />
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
      {r.views || r.fills ? (
        <div className="flex flex-col gap-2.5">
          {rows.map((x) => (
            <div key={x.label} data-stop-row={x.label} className="grid min-w-0 grid-cols-[minmax(80px,160px)_minmax(40px,1fr)_auto_48px] items-center gap-3">
              <span className="min-w-0 text-[13px] break-words text-ink">{x.label}</span>
              <span className="h-6 overflow-hidden rounded-md bg-paper-deep">
                <i className="block h-full rounded-md bg-ink" style={{ width: `${Math.min(PERCENT, (x.n / top) * PERCENT)}%` }} />
              </span>
              <span className="text-right text-[13px] text-ink tabular-nums">{count(x.n)}</span>
              <span className={`text-right text-[13px] tabular-nums ${x.bad ? "text-rose" : "text-muted"}`}>{dropText(x.drop)}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="m-0 text-[13px] text-muted">No views in this range yet.</p>
      )}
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
      {rows.length ? (
        <div className="flex flex-col">
          {rows.map((c) => (
            <div key={c.label} className="flex min-h-9 min-w-0 items-center gap-3 border-t border-line-light first:border-t-0">
              <span className="min-w-0 flex-1 text-[13px] break-words text-ink">{c.label}</span>
              <span className="text-[13px] text-ink tabular-nums">{count(c.fills)}</span>
              <span className="w-12 text-right text-[13px] text-muted tabular-nums">{c.share}</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="m-0 text-[13px] text-muted">No fills in this range yet.</p>
      )}
    </section>
  );
}
