// A recipe as a draft workflow (docs/b2b-workflows.md): its emails designed in the style picked (or the team's own
// brand), every button on the team's calendar, its form or its product, and the alerts sent to whoever the setup says.
// Browser and server, so the setup shows the very emails it will make.

import type { EmailDoc } from "../../design/email/doc.ts";
import { build } from "../../design/email/gallery/kit.ts";
import { listLookOf, wearStyle } from "../../design/email/wear.ts";
import { newStepId, type Body, type EmailBody, type Step, type Trigger } from "../types.ts";
import type { Recipe, RecipeEmail, RecipeStep } from "./types.ts";

/** What the emails' buttons open; "" leaves them to fill in later. */
export type Links = { /** The team's booking page. */ calendar: string; /** The recipe's linked form, on its public address. */ form?: string; /** Where the team's customers sign in. */ product?: string };

export type Setup = Links & {
  /** The form it starts on, the list, or the event's name. */
  start: { kind: "form"; id: string } | { kind: "list"; id: string } | { kind: "event"; name: string };
  /** One of the B2B form styles, or null for the team's own brand. */
  style: string | null;
  /** Who gets the alerts: a teammate, or "rules" for the team's routing rules. */
  lead: string;
};

/** The day's follow-ups go on a working morning, where the lead is. */
const WORKDAYS = [1, 2, 3, 4, 5];
const MORNING = "09:00";
const ONCE_GAP = 30;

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

export function recipeEmail(e: RecipeEmail, style: string | null, links: Links): EmailBody & { doc: EmailDoc } {
  const { doc } = build(e, "g", listLookOf(style));
  const worn = style ? wearStyle(doc, style) : doc;
  const url = e.to === "form" ? links.form : e.to === "product" ? links.product : links.calendar;
  return { subject: e.subject, preheader: e.preheader, paragraphs: [], cta_label: "", cta_url: "", doc: linkAll(worn, url ?? "") };
}

const triggerOf = (s: Setup["start"]): Trigger => (s.kind === "form" ? { kind: "form", forms: [s.id] } : s.kind === "list" ? { kind: "list", lists: [s.id] } : { kind: "event", name: s.name });

export function recipeBody(r: Recipe, o: Setup): Body {
  const rules = o.lead === "rules" && !r.clients;
  const mails = new Map(r.emails.map((e) => [e.key, e]));
  const step = (s: RecipeStep): Step => {
    const id = newStepId();
    if ("mail" in s) return { id, kind: "email", from: rules ? "owner" : "team", approved: false, email: recipeEmail(mails.get(s.mail)!, o.style, o) };
    if ("alert" in s) return { id, kind: "slack", to: rules ? "owner" : o.lead, text: s.alert };
    if ("before" in s) return { id, kind: "wait", days: s.before, hours: 0, at: MORNING, date: "", late: "skip" };
    if ("days" in s) return { id, kind: "wait", days: s.days, hours: 0, ...(s.exact ? {} : { weekday: WORKDAYS, at: MORNING }) };
    if ("clickWithin" in s) return { id, kind: "wait_until", event: "email.clicked", days: s.clickWithin, yes: s.clicked.map(step), no: s.quiet.map(step) };
    if ("formWithin" in s) return { id, kind: "wait_until", event: "form.submitted", days: s.formWithin, yes: s.sent.map(step), no: s.late.map(step) };
    return { id, kind: "branch", match: "all", conds: s.when, yes: s.yes.map(step), no: s.no.map(step) };
  };
  return {
    trigger: triggerOf(o.start),
    // The lead has an owner before anyone is told about it.
    steps: [...(rules ? [{ id: newStepId(), kind: "route" } as Step] : []), ...r.steps.map(step)],
    goals: [],
    entry: r.again ? { mode: "repeat", gapDays: r.again } : { mode: "once", gapDays: ONCE_GAP },
    stopOn: r.stops,
  };
}
