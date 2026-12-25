// A recipe as a draft workflow (docs/b2b-workflows.md): its emails designed in the style picked (or the team's own
// brand), every button on the team's calendar, and the lead sent to whoever the setup says. Browser and server, so the
// setup shows the very emails it will make.

import type { EmailDoc } from "../../design/email/doc.ts";
import { build } from "../../design/email/gallery/kit.ts";
import { listLookOf, wearStyle } from "../../design/email/wear.ts";
import { newStepId, type Body, type EmailBody, type Step } from "../types.ts";
import type { Recipe, RecipeEmail, RecipeStep } from "./types.ts";

export type Setup = {
  /** The form it starts on. */
  form: string;
  /** One of the B2B form styles, or null for the team's own brand. */
  style: string | null;
  /** The team's booking page; "" leaves the buttons to fill in later. */
  calendar: string;
  /** Who gets the lead: a teammate, or "rules" for the team's routing rules. */
  lead: string;
};

/** The day's follow-ups go on a working morning, where the lead is. */
const WORKDAYS = [1, 2, 3, 4, 5];
const MORNING = "09:00";

/** Every button and link still to fill in, on one address. */
export function linkAll(doc: EmailDoc, url: string): EmailDoc {
  const at = url || "https://";
  return {
    ...doc,
    sections: doc.sections.map((s) => ({
      ...s,
      columns: s.columns.map((c) => ({
        ...c,
        blocks: c.blocks.map((b) => (b.type === "button" && b.url === "https://" ? { ...b, url: at } : b.type === "text" ? { ...b, html: b.html.replace(/href="https:\/\/"/g, () => `href="${at.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`) } : b)),
      })),
    })),
  };
}

export function recipeEmail(e: RecipeEmail, style: string | null, calendar: string): EmailBody & { doc: EmailDoc } {
  const { doc } = build(e, "g", listLookOf(style));
  const worn = style ? wearStyle(doc, style) : doc;
  return { subject: e.subject, preheader: e.preheader, paragraphs: [], cta_label: "", cta_url: "", doc: linkAll(worn, calendar) };
}

export function recipeBody(r: Recipe, o: Setup): Body {
  const rules = o.lead === "rules";
  const mails = new Map(r.emails.map((e) => [e.key, e]));
  const step = (s: RecipeStep): Step => {
    const id = newStepId();
    if ("mail" in s) return { id, kind: "email", from: rules ? "owner" : "team", approved: false, email: recipeEmail(mails.get(s.mail)!, o.style, o.calendar) };
    if ("alert" in s) return { id, kind: "slack", to: rules ? "owner" : o.lead, text: s.alert };
    if ("days" in s) return { id, kind: "wait", days: s.days, hours: 0, weekday: WORKDAYS, at: MORNING };
    if ("clickWithin" in s) return { id, kind: "wait_until", event: "email.clicked", days: s.clickWithin, yes: s.clicked.map(step), no: s.quiet.map(step) };
    return { id, kind: "branch", match: "all", conds: s.when, yes: s.yes.map(step), no: s.no.map(step) };
  };
  return {
    trigger: { kind: "form", forms: [o.form] },
    // The lead has an owner before anyone is told about it.
    steps: [...(rules ? [{ id: newStepId(), kind: "route" } as Step] : []), ...r.steps.map(step)],
    goals: [],
    entry: { mode: "once", gapDays: 30 },
    stopOn: ["booked"],
  };
}
