"use client";

// The top of a form's Results (docs/forms-guided.md): one funnel, from everyone who opened the form, through each page,
// to the answers sent. One call: form_results_summary (214), made by Submissions.

import { useMemo } from "react";
import { funnelSteps, type Summary } from "@/lib/forms/overviewWords";
import { Funnel } from "../Chart";

/**
 * A Form Studio page's pages, in order: each one's name (its heading, else its first question's label). Its body holds
 * one step, so the database knows only the first page's name. None for a page without steps.
 */
export function studioPages(html: string): string[] {
  if (!html || typeof DOMParser === "undefined") return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const steps = [...doc.querySelectorAll("[data-cl-step]:not([data-cl-field])")].filter((s) => !s.closest("[data-cl-thanks]"));
  return steps.map((s) => (s.getAttribute("data-cl-page") ?? s.querySelector("h1, h2, h3, .heading")?.textContent ?? s.querySelector("label, [data-cl-label]")?.textContent ?? "").trim());
}

export function ResultsTop({ sum, html, range }: { sum: Summary; html: string; /** The range picker. */ range: React.ReactNode }) {
  const steps = useMemo(() => {
    const pages = studioPages(html);
    return funnelSteps(pages.length > sum.pages.length ? { ...sum, pages } : sum);
  }, [html, sum]);
  return (
    <div data-results-top="" className="mx-auto flex w-full max-w-[1240px] min-w-0 flex-col gap-4 px-4 pt-5 pb-6 sm:px-6">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="m-0 text-[16px] font-bold tracking-[-0.018em] text-ink">From opening to sending</h2>
        {range}
      </div>
      <Funnel label="From opening to sending" steps={steps} />
    </div>
  );
}
