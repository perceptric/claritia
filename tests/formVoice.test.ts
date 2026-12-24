// The words of every form template read like an established company's form (docs/brand.md, Forms' own words): whole
// questions or standard names, no clipped questions ("Meet how?"), no slang, no shouting, and standard buttons.

import assert from "node:assert/strict";
import { test } from "node:test";
import { TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { PAGE_NAMES } from "../src/lib/forms/gallery/pageNames.ts";
import type { FormTemplate } from "../src/lib/forms/gallery/types.ts";

const fields = (t: FormTemplate) => t.schema.pages.flatMap((p) => p.fields);
const pageNames = (t: FormTemplate) => [...t.schema.pages.map((p) => p.title), ...(t.breaks ?? []).map((b) => b[0]), ...(PAGE_NAMES[t.id] ?? []).map((b) => b[0])].filter((x): x is string => !!x);
/** Everything a visitor reads, by template. */
const words = (t: FormTemplate): string[] => [
  t.name,
  t.blurb,
  t.schema.intro ?? "",
  t.schema.submit,
  t.schema.end.title ?? "",
  t.schema.end.text ?? "",
  ...pageNames(t),
  ...fields(t).flatMap((f) => [f.label, f.help ?? "", ...(f.options ?? []), ...(f.rows ?? []), ...(f.lines ?? [])]),
];
/** Fails with every line that breaks a rule, so they're all fixed at once. */
const none = (bad: string[], what: string) => assert.deepEqual(bad, [], what);
const each = (get: (t: FormTemplate) => string[], breaks: (s: string) => boolean) => TEMPLATES.flatMap((t) => get(t).filter(breaks).map((s) => `${t.id}: ${s}`));

// A question starts the way a full question does. "Meet how?", "Which day?" and "Any pets?" don't.
const FULL = /^(what|how|when|where|who|whom|whose|why|which|with whom|in what|in which|on which|at what|at which|for which|to which|to whom|from which|by what|about how|is|are|was|were|do|does|did|have|has|had|can|could|may|might|will|would|should|if)\b/i;
/** The question itself: after a quiz's number, its setting ("A card is declined.") or an opening phrase ("By midday, ..."). */
const asks = (l: string) => {
  const last = l.replace(/^Question \d+: /, "").split(/(?<=[.!])\s/).at(-1)!;
  return FULL.test(last) ? last : (last.split(/,\s/).find((x) => FULL.test(x)) ?? last.replace(/^(approximately|overall|on average|currently|please|compared with [^,]+),? /i, ""));
};
const CLIPPED = /^(what for|how so|how come|when then|where to|who for|why not|how bad|how often|how long|how many|which one|what kind|what time|how soon|how old|who with)\?$/i;

test("a question is a whole question, never a clipped one", () => {
  none(each((t) => fields(t).map((f) => f.label).filter((l) => l.endsWith("?")), (l) => !FULL.test(asks(l)) || CLIPPED.test(asks(l)) || (asks(l).split(" ").length < 3 && !/^what happened\?$/i.test(l))), "clipped questions");
});

const SLANG = /\b(wanna|gonna|gotta|yeah|nope|yep|yup|stuff|awesome|kinda|sorta|dunno|oops|yay|hey|folks|bummer|freebie|ballpark figure|no biggie|thingy|whatever|grab a|ping us|shoot us|hit us up|asap|a heads[- ]up|mess(ed)? up)\b/i;
test("no slang and no exclamation marks", () => {
  none(each(words, (s) => SLANG.test(s) || s.includes("!")), "slang");
});

test("a button is a standard verb phrase, not the visitor talking", () => {
  none(each((t) => [t.schema.submit], (s) => /^(i'm|i am|count me|let's|done|go|gimme|give me|hold my|save my spot|claim it|send it|that's|here)\b/i.test(s) || /\b(it|em|them)$/i.test(s)), "buttons");
});

test("a page's name is a name, not a question or a clause", () => {
  none(each(pageNames, (s) => s.includes("?") || /^(you|what|how|why|who|where|when|if)\b/i.test(s)), "page names");
});

test("the examples the owner found are gone", () => {
  const all = new Set(TEMPLATES.flatMap(words));
  for (const gone of ["Meet how?", "This year you had", "A new baby", "Pick a time and say how you'd like to meet."]) assert.ok(!all.has(gone), gone);
});
