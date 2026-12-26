// A ready-made app email as a draft workflow (docs/connect-your-app.md): the event, then the email with its blanks, or
// the follow-ups by day that end when the app says so. Browser and server, so the setup shows the very email it makes.

import type { EmailDoc } from "../../design/email/doc.ts";
import { recipeEmail } from "../recipes/make.ts";
import { withoutFooter } from "../stepEmails.ts";
import { newStepId, type Body, type EmailBody, type Step } from "../types.ts";
import type { AppEmail, Mail } from "./sets.ts";

/** `app`: what the emails call it. `url`: where a button opens it; "" leaves that to fill in. */
export type App = { name: string; url: string };

const MORNING = "09:00";
const WORKDAYS = [1, 2, 3, 4, 5];
const ONCE_GAP = 30;

/** An address typed for the app, or null when it isn't one: "app.acme.com" is https://app.acme.com. */
export function appUrl(typed: string): string | null {
  const t = typed.trim();
  if (!t) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return u.protocol === "https:" && /^[^.\s]+(\.[^.\s]+)+$/.test(u.hostname) ? u.href.replace(/\/$/, "") : null;
  } catch {
    return null;
  }
}

function emailOf(key: string, m: Mail, app: App, link?: string): EmailBody & { doc: EmailDoc } {
  return recipeEmail({ key, subject: m.subject, preheader: m.preheader, make: () => m.make(app.name || "your account") }, null, { calendar: link ? `{{event.${link}}}` : app.url });
}

/** The email as it goes out: a transactional one has no footer. */
export function appEmail(e: AppEmail, app: App): EmailBody & { doc: EmailDoc } {
  const made = emailOf(e.id, e.mail, app, e.link);
  return e.series ? made : { ...made, doc: withoutFooter(made.doc) };
}

export function appBody(e: AppEmail, app: App): Body {
  const trigger = { kind: "event" as const, name: e.event };
  const mail = (email: EmailBody): Step => ({ id: newStepId(), kind: "email", from: "team", approved: false, email });
  if (!e.series) return { trigger, steps: [mail(appEmail(e, app))], goals: [], entry: { mode: "repeat", gapDays: 1 }, tx: { hide: true } };
  const ends = (): Step => ({ id: newStepId(), kind: "branch", match: "all", conds: [{ field: `contact.f.${e.stop}`, op: "is", value: "yes" }], yes: [{ id: newStepId(), kind: "exit" }], no: [] });
  return {
    trigger,
    steps: e.series.flatMap((s, i): Step[] => [{ id: newStepId(), kind: "wait", days: s.days, hours: 0, weekday: WORKDAYS, at: MORNING }, ...(e.stop ? [ends()] : []), mail(emailOf(`${e.id}${i}`, s.mail, app))]),
    goals: [],
    entry: { mode: "once", gapDays: ONCE_GAP },
    stopOn: [],
  };
}
