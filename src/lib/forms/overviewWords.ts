// Forms' numbers as words (docs/forms-redesign-plan.md Part A): the strip over the Forms list (forms_overview, 214),
// where each form lives, its line of fills a day, and one form's Results (form_results_summary): the numbers on top,
// Where people stop and Where fills come from. Pure, so tests/formsOverview.test.ts can read them.

import { channelLabel } from "../share/channels.ts";

/** The ranges the Forms list offers, in days. */
const WEEK_DAYS = 7;
export const DEFAULT_DAYS = 30;
const QUARTER_DAYS = 90;
export const LIST_RANGES = [WEEK_DAYS, DEFAULT_DAYS, QUARTER_DAYS] as const;
/** Halves of a line, and the top and bottom pads of a small chart. */
const HALVES = 2;
const SIDES = 2;
/** The fewest points a line needs. */
const LINE_MIN = 2;

/** One number on a strip: its label, the number, the line under it, and whether that line is good or bad news. */
export type StatLine = { label: string; value: string; note: string; tone: "up" | "down" | "flat" };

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

const PERCENT = 100;
/** A rate that moved less than this many points reads as steady. */
const STEADY_POINTS = 0.1;
const SECOND_MS = 1000;
const MINUTE_S = 60;
/** A drop from one page to the next over this share is marked red. */
export const BAD_DROP = 0.5;

export const count = (x: number) => x.toLocaleString("en-US");
const pct = (part: number, whole: number) => (whole ? (part / whole) * PERCENT : 0);
/** A rate as "9.4%"; nothing when there's nothing to divide by. */
export const rateText = (part: number, whole: number) => (whole ? `${pct(Math.min(part, whole), whole).toFixed(1)}%` : "");
/** A share, whole: "72%". */
const shareText = (part: number, whole: number) => `${Math.round(pct(part, whole))}%`;

/** A number against the range before: "+12% on the 30 before", or nothing when there was nothing before. */
export function changeNote(now: number, before: number, days: number): Pick<StatLine, "note" | "tone"> {
  if (!before) return { note: now ? `None in the ${days} before` : "", tone: "flat" };
  const change = Math.round(pct(now - before, before));
  if (change === 0) return { note: `Same as the ${days} before`, tone: "flat" };
  if (change > 0) return { note: `+${count(change)}% on the ${days} before`, tone: "up" };
  return { note: `${count(change)}% on the ${days} before`, tone: "down" };
}

/** A rate against the range before, in points: "Steady", or "+0.4 pts on the 30 before". */
export function rateNote(now: [number, number], before: [number, number], days: number): Pick<StatLine, "note" | "tone"> {
  if (!before[1] || !now[1]) return { note: "", tone: "flat" };
  const points = pct(now[0], now[1]) - pct(before[0], before[1]);
  if (Math.abs(points) < STEADY_POINTS) return { note: "Steady", tone: "flat" };
  const sign = points > 0 ? "+" : "";
  return { note: `${sign}${points.toFixed(1)} pts on the ${days} before`, tone: points > 0 ? "up" : "down" };
}

/** The strip over the Forms list: Views, Fills, Rate and Meetings booked for the range on screen. */
export function stripLines(s: Strip, days: number): StatLine[] {
  const forms = s.booked_forms === 1 ? "form" : "forms";
  return [
    { label: "Views", value: count(s.views), ...changeNote(s.views, s.views_before, days) },
    { label: "Fills", value: count(s.fills), ...changeNote(s.fills, s.fills_before, days) },
    { label: "Rate", value: rateText(s.fills, s.views) || "None yet", ...rateNote([s.fills, s.views], [s.fills_before, s.views_before], days) },
    { label: "Meetings booked", value: count(s.booked), note: s.booked ? `From ${count(s.booked_forms)} ${forms}` : "", tone: "flat" },
  ];
}

/** How long, as "1m 48s" or "40s"; nothing when unknown. */
export function durationText(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return "";
  const total = Math.max(1, Math.round(ms / SECOND_MS));
  const m = Math.floor(total / MINUTE_S);
  const sec = total % MINUTE_S;
  if (!m) return `${sec}s`;
  return sec ? `${m}m ${sec}s` : `${m}m`;
}

/** One form's numbers on top of Results: Views, Started, Fills, Booked and Time to fill. */
export function resultLines(r: Summary): StatLine[] {
  const time = durationText(r.median_ms);
  return [
    { label: "Views", value: count(r.views), ...changeNote(r.views, r.views_before, r.days) },
    { label: "Started", value: count(r.starts), note: r.views ? `${shareText(r.starts, r.views)} of views` : "", tone: "flat" },
    { label: "Fills", value: count(r.fills), note: r.views ? `${rateText(r.fills, r.views)} of views` : changeNote(r.fills, r.fills_before, r.days).note, tone: "flat" },
    { label: "Booked", value: count(r.booked), note: r.fills ? `${shareText(r.booked, r.fills)} of fills` : "", tone: r.booked ? "up" : "flat" },
    { label: "Time to fill", value: time || "None yet", note: time ? "Median" : "", tone: "flat" },
  ];
}

/** Where a form lives, as its list cell: an icon, the words, and the full text on hover. */
export function livesWords(l: Lives | null | undefined): { icon: string; text: string; title: string; quiet: boolean } {
  if (!l || l.kind === "none") return { icon: "", text: "Not live", title: "", quiet: true };
  if (l.kind === "link") return { icon: "link", text: "Link", title: "Its own link", quiet: false };
  if (l.kind === "landing") return { icon: "globe", text: `On the ${l.text ?? ""} page`, title: `On the ${l.text ?? ""} page`, quiet: false };
  const where = l.text ?? "";
  const text = l.kind === "popup" ? `Popup on ${where}` : `Embedded on ${where}`;
  return { icon: l.kind === "popup" ? "popup" : "code", text, title: l.url ?? text, quiet: false };
}

/** Whether a line of fills a day is falling: the later half holds fewer fills than the earlier half. */
export function falling(perDay: number[]): boolean {
  const half = Math.floor(perDay.length / HALVES);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  return sum(perDay.slice(perDay.length - half)) < sum(perDay.slice(0, half));
}

/** A small line's points in a box `w` by `h` (with `pad` above and below), highest day at the top. */
export function sparkPoints(perDay: number[], w: number, h: number, pad: number): string {
  if (perDay.length < LINE_MIN) return "";
  const top = Math.max(...perDay, 1);
  const step = w / (perDay.length - 1);
  const room = h - pad * SIDES;
  return perDay.map((n, i) => `${(i * step).toFixed(1)},${(pad + room - (n / top) * room).toFixed(1)}`).join(" ");
}

/** One row of Where people stop: the page, how many reached it, the drop from the page before, and whether it's bad. */
export type StopRow = { label: string; n: number; drop: number | null; bad: boolean };

/**
 * Where people stop: the first page with every view, each later page with the visits that reached it, then Thank you
 * with the fills. A one-page form shows Started between them.
 */
export function stopRows(r: Summary): StopRow[] {
  const name = (i: number) => r.pages[i]?.trim() || `Page ${i + 1}`;
  const pages = Math.max(r.pages.length, r.steps.length);
  const reached = (i: number) => r.steps.find((s) => s.step === i)?.reached ?? 0;
  const middle = pages > 1 ? Array.from({ length: pages - 1 }, (_, k) => ({ label: name(k + 1), n: reached(k + 1) })) : [{ label: "Started", n: r.starts }];
  const raw = [{ label: pages > 1 ? name(0) : r.pages[0]?.trim() || "Saw the form", n: r.views }, ...middle, { label: "Thank you", n: r.fills }];
  return raw.map((row, i) => {
    const prev = i ? raw[i - 1]!.n : 0;
    // More than the page before (people who came back, fills not tracked page by page) is no drop.
    const drop = i && prev && row.n < prev ? 1 - row.n / prev : null;
    return { ...row, drop, bad: drop !== null && drop > BAD_DROP };
  });
}

/** A drop as "-28%". */
export const dropText = (drop: number | null) => (drop === null ? "" : `-${Math.round(drop * PERCENT)}%`);

/** Where fills come from: each channel's fills and its share, most first. Fills from before channels say Other. */
export function channelRows(r: Summary): { label: string; fills: number; share: string }[] {
  const total = r.channels.reduce((a, c) => a + c.fills, 0);
  return r.channels.map((c) => ({ label: channelLabel(c.channel) || "Other", fills: c.fills, share: total ? `${pct(c.fills, total).toFixed(1)}%` : "" }));
}

/** What Ask Tia why sends: the form, the range and where people stopped. */
export function tiaWhy(form: string, days: number, rows: StopRow[]): string {
  const steps = rows.map((r) => `${r.label} ${count(r.n)}${r.drop ? ` (${dropText(r.drop)})` : ""}`).join(", ");
  return `Why do people stop on my ${form} form? In the last ${days} days: ${steps}. What should I change?`;
}
