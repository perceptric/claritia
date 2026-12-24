// Forms' numbers (docs/forms-guided.md): what the Forms list reads (forms_overview, 214) and one form's Submissions
// (form_results_summary), with its funnel. Pure, so tests/formsOverview.test.ts can read them.

/** The days the list and Submissions count, until another range is picked. */
export const DEFAULT_DAYS = 30;

export type Strip = { views: number; views_before: number; fills: number; fills_before: number; booked: number; booked_before: number; booked_forms: number };
export type Lives = { kind: "none" | "link" | "landing" | "embed" | "popup"; text?: string; url?: string };
export type OverviewForm = {
  id: string;
  name: string;
  status: "draft" | "live" | "paused";
  kind: "built" | "captured";
  version: number;
  updated_at: string;
  brand_kit_id: string | null;
  failed: number;
  check: string | null;
  edited: boolean;
  last_fill: string | null;
  views: number;
  starts: number;
  fills: number;
  fills_before: number;
  booked: number;
  per_day: number[];
  lives: Lives;
};
export type Overview = { days: number; strip: Strip; forms: OverviewForm[] };

export type Summary = {
  days: number;
  views: number;
  views_before: number;
  starts: number;
  starts_before: number;
  fills: number;
  fills_before: number;
  booked: number;
  booked_before: number;
  median_ms: number | null;
  visits: number;
  steps: { step: number; reached: number }[];
  pages: string[];
  channels: { channel: string; fills: number }[];
};

/**
 * One form's funnel (docs/forms-guided.md): everyone who opened it, how many got as far as each page, then the answers
 * sent. A step counts everyone who got that far, so a page some people skip never reads lower than the one after it. A
 * form with one page shows Started in the middle.
 */
export function funnelSteps(r: Summary): { label: string; n: number }[] {
  const pages = Math.max(r.pages.length, r.steps.length);
  const reached = (i: number) => r.steps.find((s) => s.step === i)?.reached ?? 0;
  const page = (i: number) => ({ label: r.pages[i]?.trim() || `Page ${i + 1}`, n: i ? reached(i) : Math.max(reached(0), r.starts) });
  const middle = pages > 1 ? Array.from({ length: pages }, (_, i) => page(i)) : [{ label: "Started", n: Math.max(reached(0), r.starts) }];
  const raw = [{ label: "Viewed", n: r.views }, ...middle, { label: "Submitted", n: r.fills }];
  return raw.map((x, i) => ({ ...x, n: Math.max(...raw.slice(i).map((y) => y.n)) }));
}
