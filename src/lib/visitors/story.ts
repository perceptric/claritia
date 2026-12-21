// A visit told in one line, and the signals worth acting on (the Visitors panel, 227). Pure, so the tests cover it.
// Everything here comes from the visit's own rows: nothing is guessed about the person.

import type { Visit } from "./feed.ts";

export type Signal =
  | { kind: "intent"; label: string }
  | { kind: "form"; label: string }
  | { kind: "back"; label: string }
  | { kind: "ai"; label: string }
  | { kind: "read"; label: string };

const INTENT: [RegExp, string][] = [
  [/^\/pricing(\/|$)/, "Saw pricing"],
  [/^\/demo(\/|$)/, "Saw the demo page"],
  [/^\/compare(\/|$)/, "Compared you"],
];
/** Two minutes in front of the page is a real read. */
const LONG_READ_S = 120;

const ordinal = (n: number) =>
  `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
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

/** What in this visit is worth acting on, strongest first. */
export function signalsOf(v: Visit, related: Visit[]): Signal[] {
  const out: Signal[] = [];
  if (v.contact) out.push({ kind: "form", label: `Filled ${v.contact.form}` });
  for (const [re, label] of INTENT)
    if (v.pages.some((p) => re.test(p.path))) out.push({ kind: "intent", label });
  const before = related.filter((x) => x.at < v.at).length;
  if (before) out.push({ kind: "back", label: before === 1 ? "Came back" : `${ordinal(before + 1)} visit` });
  if (v.source === "AI") out.push({ kind: "ai", label: `Found you on ${cameFrom(v)}` });
  if (v.active >= LONG_READ_S) out.push({ kind: "read", label: `Read for ${duration(v.active)}` });
  return out;
}
