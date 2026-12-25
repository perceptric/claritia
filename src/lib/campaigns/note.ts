// Tia's note on a task she finished, as the screens and the email show it: plain words, what she did in a line, and
// what a person has to check. What she made is shown as its own rows, so her list of it is left out.

/** Tia's note as plain words: no markdown, no addresses, and not her list of what she made. */
export const noteWords = (note: string) =>
  note
    .replace(/\nMade: [^\n]*$/, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*(?:#+|[-*])\s+/gm, "")
    .replace(/\s*\(?https?:\/\/[^\s)]+\)?/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();

/** "Check: the price" → "the price"; "To check:" on its own opens a list that runs to the next line with a label. */
const CHECK = /^(?:please |to |what to |things to )?check(?: before[^:]*)?:\s*/i;
const CHECKS_MAX = 5;

/** Her note in parts: the first line, each thing to check, and whatever else she said. */
export function noteParts(note: string): { summary: string; checks: string[]; more: string[] } {
  const checks: string[] = [];
  const said: string[] = [];
  let list = false;
  for (const line of noteWords(note).split("\n").map((l) => l.trim())) {
    if (!line) continue;
    const lead = CHECK.exec(line);
    const rest = lead ? line.slice(lead[0].length) : line;
    if (lead) list = !rest;
    if (rest && (lead || list) && checks.length < CHECKS_MAX) checks.push(rest[0]!.toUpperCase() + rest.slice(1));
    else if (rest) said.push(rest);
  }
  const [summary = "", ...more] = said;
  return { summary: summary && summary[0]!.toUpperCase() + summary.slice(1), checks, more };
}
