// The next step on a template's thank-you (docs/on-submission.md, The button): a form that asks for a talk, a price or
// a visit ends with a Book a time button. The team adds its own booking page to it in the Studio (Ending, Button link);
// until then the live form leaves the button out, so nobody is sent to a page that isn't there. Pure: browser and server.

import { facetsOf } from "./taxonomy.ts";
import type { FormTemplate } from "./types.ts";

export const BOOK = "Book a time";
/** The same button on a form that asks for a demo first of all, made since the calendar (docs/forms-calendar.md). */
export const BOOK_DEMO = "Book a demo";

/** What people are asking for when the next thing to happen is a talk or a visit. */
const TALK = new Set(["demo-request", "consultation", "quote", "estimate", "appointment"]);

/** The button's words, or null for a form whose thank-you is the end of it. A patient's form keeps to its message. */
export function nextStep(t: FormTemplate): string | null {
  if (t.phi || t.internal || t.schema.end.redirect) return null;
  const cats = facetsOf(t).categories;
  if (t.job && cats[0] === "demo-request") return BOOK_DEMO;
  return cats.some((c) => TALK.has(c)) ? BOOK : null;
}
