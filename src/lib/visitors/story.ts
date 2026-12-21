// A visit told in one line, and the visits around it (the Visitors panel, 227). Pure, so the tests cover it.
// Everything here comes from the visit's own rows: nothing is guessed about the person.

import type { Visit } from "./feed.ts";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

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
    { chatgpt: "ChatGPT", openai: "ChatGPT", perplexity: "Perplexity", claude: "Claude", gemini: "Gemini", copilot: "Copilot", google: "Google", bing: "Bing", duckduckgo: "DuckDuckGo" }[brand] ?? host;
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

/** The visit in one line: "Came from a Google search, read 3 pages over 2m 03s, then filled Book a demo." */
export function storyOf(v: Visit): string {
  const from = v.source === "Direct" || !cameFrom(v) ? "Came straight to the site" : `Came from ${cameFrom(v)}`;
  const read = `read ${plural(v.pages.length, "page")}${v.active ? ` over ${duration(v.active)}` : ""}`;
  return `${from}, ${read}${v.contact ? `, then filled ${v.contact.form}` : ""}.`;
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
