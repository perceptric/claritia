// Reads the words Tia wrote the way a careful editor would, with no AI (docs/email-skills.md): the lines that give a
// machine away, and a subject or preview text that won't work in an inbox. What it finds goes back to her once
// (chat.ts, gallery/rewrite.ts), and scripts/email-writer scores with the same list.

/** What gives a machine away (.claude/skills/email-writing and warm-writing), and what to do about each. */
export const TELLS: [RegExp, string][] = [
  [/\b(?:it|this|that|we)(?:'s| is|'re| are) not (?:just |only )?[^.!?\n]{2,60}[,;.] (?:it|this|that|we)(?:'s| is|'re| are)\b/i, "sets something up to knock it down; say the second half, with its reason"],
  [/\bno [^,.\n]{2,24}, no [^,.\n]{2,24}(?:,|\.| and| or) (?:just|no)\b/i, "lists what's missing; say what does happen"],
  [/\bthe (?:best part|result|catch|good news)\?/i, "asks and answers itself; say the answer"],
  [/\b(?:excited|thrilled|delighted) to (?:announce|share|introduce)|say goodbye to|next level|look no further|whether you're|hope this (?:email |message )?finds you|just checking in|don't miss out/i, "is a stock line; say the real thing"],
  [/\b(?:please be advised|at your earliest convenience|(?:any|the) inconvenience|regret to inform|valued (?:customer|client|member|partner)s?|(?:do not|don't) hesitate to|per (?:our|company) policy|failure to (?:pay|respond|reply|comply|complete))\b/i, "is a cold stock line; say it the way you would to their face, with the reason"],
  [/\b(?:delve|seamless(?:ly)?|elevate|unlock|unleash|curated|game-chang\w+|nestled|leverage|robust|supercharge|effortless(?:ly)?)\b/i, "is a big word in place of a fact"],
  [/[^\s\u2013\u2014]*(?:\u2014|\s\u2013|\u2013\s)\s?[^\s\u2013\u2014]*/, "has a long dash; use a comma, a colon or two sentences"],
  [/!!|![^!\n]*![^!\n]*!/, "has too many exclamation points"],
];

const flat = (s: string) => s.replace(/[\u2018\u2019]/g, "'");

/** The tells in some words, each with the words themselves. Words the person or the brand used are theirs to use. */
export function tellsIn(words: string, given = ""): string[] {
  const own = flat(given).toLowerCase();
  return TELLS.flatMap(([r, why]) => {
    const hit = [...flat(words).matchAll(new RegExp(r.source, `${r.flags}g`))].find((m) => !own.includes(m[0].trim().toLowerCase()));
    return hit ? [`"${hit[0].replace(/\s+/g, " ").trim().slice(0, 80)}" ${why}.`] : [];
  });
}

/** What's wrong with a subject and preview text in an inbox. */
export function inboxNotes(subject: string, preheader: string): string[] {
  const s = subject.trim();
  const p = preheader.trim();
  const out: string[] = [];
  if (s.length > 60) out.push(`The subject is ${s.length} characters; phones cut it near 40. Bring it under 60, with the main thing first.`);
  if (/^(?:re|fwd?)\s*:/i.test(s)) out.push("The subject pretends to be a reply. Take that off.");
  if (s && !p) out.push("There's no preview text. Add one with set_subject that tells one more fact.");
  if (s && p && flat(p).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() === flat(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()) out.push("The preview text repeats the subject. Tell one more fact there.");
  return out;
}
