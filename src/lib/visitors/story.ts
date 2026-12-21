// A visit's pages in sittings, where it came from, and the visits around it (the Visitors panel, 227). Pure, so the tests cover it.
// Everything here comes from the visit's own rows: nothing is guessed about the person.

import type { Visit } from "./feed.ts";

export function duration(s: number): string {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${m}m`;
}

/** Where the visit came from, as words: "a Google search", "ChatGPT", "LinkedIn". */
export function cameFrom(v: Pick<Visit, "source" | "referrer">): string {
  const host = v.referrer.replace(/^www\./, "");
  const brand = host.split(".")[0] ?? "";
  const name =
    {
      chatgpt: "ChatGPT",
      openai: "ChatGPT",
      perplexity: "Perplexity",
      claude: "Claude",
      gemini: "Gemini",
      copilot: "Copilot",
      google: "Google",
      bing: "Bing",
      duckduckgo: "DuckDuckGo",
    }[brand] ?? host;
  switch (v.source) {
    case "Search":
      return name ? `a ${name} search` : "a search";
    case "AI":
      return name || "an AI answer";
    case "LinkedIn":
      return "LinkedIn";
    case "Email":
      return "an email";
    case "Ads":
      return "an ad";
    default:
      return host;
  }
}

/** A gap longer than this between two pages means the visitor left and came back. */
export const BREAK_MS = 30 * 60_000;

export type Sitting = {
  /** Seconds since the sitting before it ended; null for the first. */
  after: number | null;
  /** Each page and the seconds until the next one in the same sitting (null for the last). */
  pages: { path: string; at: number; stay: number | null }[];
};

/** The visit's pages in sittings: a gap over 30 minutes starts a new one, so an open tab never reads as reading. */
export function sittingsOf(pages: Visit["pages"]): Sitting[] {
  const out: Sitting[] = [];
  const sorted = [...pages].sort((a, b) => a.at - b.at);
  sorted.forEach((p, i) => {
    const prev = sorted[i - 1];
    if (!prev || p.at - prev.at > BREAK_MS)
      out.push({
        after: prev ? Math.round((p.at - prev.at) / 1000) : null,
        pages: [],
      });
    const next = sorted[i + 1];
    out[out.length - 1]!.pages.push({
      path: p.path,
      at: p.at,
      stay:
        next && next.at - p.at <= BREAK_MS
          ? Math.max(0, Math.round((next.at - p.at) / 1000))
          : null,
    });
  });
  return out;
}

/** "United States" for "US"; the code itself where the browser has no name for it. */
export function countryName(code: string): string {
  if (!code) return "";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** A gap as words: "1h 41m", "35m". */
export function gap(s: number): string {
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}

/** Other visits from the same person (by email) or the same company, newest first, at most `max`. */
export function relatedVisits(v: Visit, all: Visit[], max = 5): Visit[] {
  return all
    .filter(
      (x) =>
        x.id !== v.id &&
        ((v.company && x.company?.domain === v.company.domain) ||
          (v.contact?.email && x.contact?.email === v.contact.email)),
    )
    .sort((a, b) => b.at - a.at)
    .slice(0, max);
}
