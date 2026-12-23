// Ready-made sections for the Insert panel (docs/email-editor-framer.md): each is one part of the email composer drawn
// on its own, so it wears the brand's fonts and colors like everything Tia makes. Words are plain starting points.

import { composeEmail, type ComposePart } from "./compose.ts";
import { copyElTo, type PutRules } from "./clip.ts";
import { newEmailId, type EmailDoc } from "./doc.ts";
import type { Place } from "./ops.ts";

export type ReadySection = { id: string; name: string; group: string; part: ComposePart | "header" | "footer" };
export const SECTION_GROUPS = ["Openings", "Text", "Pictures", "Lists", "Numbers", "Offers", "Endings"] as const;

export const READY_SECTIONS: ReadySection[] = [
  { id: "header", name: "Logo", group: "Openings", part: "header" },
  { id: "hero-plain", name: "Big title", group: "Openings", part: { kind: "hero", look: "plain", title: "A clear title for your news", lead: "One or two sentences on what's new and why it matters." } },
  { id: "hero-center", name: "Centered title", group: "Openings", part: { kind: "hero", look: "center", title: "You're invited", lead: "Join us for an evening with the team.", button: "Save your seat" } },
  { id: "hero-color", name: "Color title", group: "Openings", part: { kind: "hero", look: "color", title: "Our new range is here", lead: "Made to last, and ready to order today.", button: "See the range", note: "Free delivery this week" } },
  { id: "hero-huge", name: "Huge offer", group: "Openings", part: { kind: "hero", look: "huge", title: "20% off", lead: "Everything in the shop, until Sunday.", button: "Shop now" } },
  { id: "text", name: "Heading and text", group: "Text", part: { kind: "text", heading: "What's changing", paragraphs: ["Say the main point in the first sentence, so readers get it right away.", "Add the detail that helps them act on it."], link: "Read more" } },
  { id: "note", name: "Note", group: "Text", part: { kind: "note", title: "Good to know", text: "A short note that sits beside the main story.", link: "See details" } },
  { id: "quote", name: "Quote", group: "Text", part: { kind: "quote", text: "Add a customer's own words here.", cite: "Name, Company" } },
  { id: "photo", name: "Photo", group: "Pictures", part: { kind: "photo", photo: "sunny-room" } },
  { id: "photo-edge", name: "Edge to edge photo", group: "Pictures", part: { kind: "photo", photo: "house-dusk", edge: true } },
  { id: "photos", name: "Two photos", group: "Pictures", part: { kind: "photos", photos: ["coffee-pour", "kitchen-lemons"] } },
  { id: "split", name: "Photo and text", group: "Pictures", part: { kind: "split", photo: "coffee-pour", title: "One thing worth showing", text: "A few words next to the picture.", link: "Take a look" } },
  { id: "split-flip", name: "Text and photo", group: "Pictures", part: { kind: "split", photo: "coffee-pour", title: "One thing worth showing", text: "A few words next to the picture.", link: "Take a look", flip: true } },
  { id: "list", name: "Checklist", group: "Lists", part: { kind: "list", heading: "What's included", items: ["First thing", "Second thing", "Third thing"] } },
  { id: "steps", name: "Steps", group: "Lists", part: { kind: "steps", heading: "How it works", items: [{ title: "Sign up", text: "It takes a minute." }, { title: "Set up", text: "Add your team." }, { title: "Start", text: "Send your first one." }] } },
  { id: "rows", name: "Price list", group: "Lists", part: { kind: "rows", heading: "Prices", items: [{ title: "Small", text: "Serves two", right: "$12" }, { title: "Medium", text: "Serves four", right: "$20" }, { title: "Large", text: "Serves six", right: "$28" }] } },
  { id: "cards", name: "Cards", group: "Lists", part: { kind: "cards", heading: "Pick one", items: [{ title: "Starter", text: "For a first try.", link: "Choose" }, { title: "Team", text: "For working together.", link: "Choose" }] } },
  { id: "stats", name: "Numbers", group: "Numbers", part: { kind: "stats", items: [{ number: "3", label: "days" }, { number: "12", label: "talks" }, { number: "40", label: "seats" }] } },
  { id: "stats-color", name: "Numbers on color", group: "Numbers", part: { kind: "stats", color: true, items: [{ number: "3", label: "days" }, { number: "12", label: "talks" }, { number: "40", label: "seats" }] } },
  { id: "number", name: "One big number", group: "Numbers", part: { kind: "number", number: "42", text: "What this number means for the reader." } },
  { id: "chart", name: "Bar chart", group: "Numbers", part: { kind: "chart", heading: "Your month", items: [{ label: "Week 1", value: "24" }, { label: "Week 2", value: "38" }, { label: "Week 3", value: "51" }] } },
  { id: "receipt", name: "Receipt", group: "Numbers", part: { kind: "receipt", heading: "Your order", items: [{ label: "Item one", amount: "$24.00" }, { label: "Item two", amount: "$16.00" }], total: { label: "Total", amount: "$40.00" } } },
  { id: "event", name: "Event", group: "Offers", part: { kind: "event", title: "Open evening", when: "Thursday, June 12, 6 pm", where: "12 Main Street", button: "Save your seat" } },
  { id: "code", name: "Discount code", group: "Offers", part: { kind: "code", code: "WELCOME10", text: "10% off your first order." } },
  { id: "band", name: "Color banner", group: "Offers", part: { kind: "band", title: "Ready to start", text: "It takes about five minutes.", button: "Get started" } },
  { id: "button", name: "Button with a note", group: "Offers", part: { kind: "button", label: "Get started", note: "Free until May 1" } },
  { id: "answers", name: "One-tap answers", group: "Offers", part: { kind: "answers", heading: "Rate your visit", items: ["Great", "Fine", "Poor"] } },
  { id: "sign", name: "Sign-off", group: "Endings", part: { kind: "sign", text: "Thanks for reading.", name: "Your name", title: "Your role" } },
  { id: "footer", name: "Footer", group: "Endings", part: "footer" },
];

/** The section or sections one ready-made piece is made of, as an email of their own. */
export function readyDoc(r: ReadySection): EmailDoc {
  const part = r.part;
  const isFoot = (d: EmailDoc, i: number) => d.sections[i]!.columns.some((c) => c.blocks.some((b) => b.type === "footer"));
  // Something plain before it, so a part that looks different when it opens the email is drawn as it is further down.
  const whole = composeEmail({ preheader: "", parts: typeof part === "string" ? [] : [part] });
  const empty = composeEmail({ preheader: "", parts: [] });
  const foot = whole.sections.findIndex((_, i) => isFoot(whole, i));
  const top = empty.sections.findIndex((_, i) => isFoot(empty, i));
  const hero = typeof part !== "string" && part.kind === "hero";
  const from = part === "header" ? 0 : part === "footer" ? foot : hero ? 0 : top;
  const to = part === "header" ? foot : part === "footer" ? whole.sections.length : foot;
  // A title goes in without a second logo.
  const logoOnly = (i: number) => whole.sections[i]!.columns.every((c) => c.blocks.every((b) => b.type === "logo"));
  const start = hero && logoOnly(from) ? from + 1 : from;
  return { ...whole, sections: whole.sections.slice(start, to).map((s) => ({ ...s, id: s.id || newEmailId() })) };
}

/** Puts a ready-made piece into an email at a section place, with new ids; returns the first section's id. */
export function insertReady(doc: EmailDoc, r: ReadySection, at: number, rules: PutRules): { doc: EmailDoc; id: string } | { error: "full" | "missing" | "empty" } {
  const from = readyDoc(r);
  let next = doc;
  let first = "";
  for (const [i, s] of from.sections.entries()) {
    const put = copyElTo(from, next, s.id, { section: at + i } satisfies Place, rules);
    if ("error" in put) return put;
    next = put.to;
    first ||= put.id;
  }
  return first ? { doc: next, id: first } : { error: "empty" };
}
