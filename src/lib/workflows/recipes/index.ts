// The complete workflows a team can use (docs/b2b-workflows.md), in the order the picker shows them.

import { AFTER_CALL } from "./aftercall.ts";
import { AUDIT } from "./audit.ts";
import { CALCULATOR } from "./calculator.ts";
import { CANCELED } from "./canceled.ts";
import { CFO } from "./cfo.ts";
import { DEMO } from "./demo.ts";
import { DOWNTIME } from "./downtime.ts";
import { GUIDE } from "./guide.ts";
import { INVOICE } from "./invoice.ts";
import { IT_SWITCH } from "./it.ts";
import { KICKOFF } from "./kickoff.ts";
import { LOST_DEAL } from "./lostdeal.ts";
import { MISSED } from "./missed.ts";
import { ONBOARDING } from "./onboarding.ts";
import { PAST } from "./past.ts";
import { PAYMENT } from "./payment.ts";
import { PLACEMENT } from "./placement.ts";
import { PROPOSAL } from "./proposal.ts";
import { RENEWAL } from "./renewal.ts";
import { RETAINER } from "./retainer.ts";
import { RFQ } from "./rfq.ts";
import { SCORECARD } from "./scorecard.ts";
import { SOC2 } from "./soc2.ts";
import { TESTIMONIAL } from "./testimonial.ts";
import { TRADESHOW } from "./tradeshow.ts";
import { TRIAL } from "./trial.ts";
import { USAGE } from "./usage.ts";
import { WEBINAR } from "./webinar.ts";
import type { Recipe, RecipeStep, Start } from "./types.ts";

export type { Recipe, RecipeEmail, RecipeStep, Start } from "./types.ts";

export const RECIPES: Recipe[] = [
  ...[DEMO, TRIAL, ONBOARDING, USAGE, PAYMENT, RENEWAL, CANCELED], // Software companies
  ...[AUDIT, RETAINER, CALCULATOR, KICKOFF, TESTIMONIAL], // Agencies
  ...[CFO, SCORECARD, PROPOSAL, PAST], // Consulting firms
  ...[IT_SWITCH, SOC2, DOWNTIME], // IT and security providers
  RFQ, // Manufacturers
  PLACEMENT, // Recruiting firms
  ...[WEBINAR, GUIDE, TRADESHOW, AFTER_CALL, MISSED, LOST_DEAL, INVOICE], // Any B2B team
];
export const recipeByKey = (key: string | null | undefined): Recipe | undefined => RECIPES.find((r) => r.key === key);
/** Who they're for, each once, in the picker's order. */
export const NICHES: string[] = [...new Set(RECIPES.map((r) => r.who))];

/** The ways to start one, the usual one first. */
export const startsOf = (r: Recipe): Start[] => (r.form ? [{ kind: "form" }] : (r.starts ?? []));
export const startWords = (s: Start): string => (s.kind === "form" ? "Form submitted" : s.kind === "list" ? `Added to ${s.name}` : `Event ${s.name}`);

/** Whether its emails open the team's own product. */
export const asksProduct = (r: Recipe): boolean => r.emails.some((e) => e.to === "product");
/** What the setup asks for behind those emails. */
export const addressOf = (r: Recipe) => r.address ?? { name: "Product", hint: "Where your customers sign in.", example: "https://app.yourcompany.com" };
/** A typed web address, with https:// when it was left out; null when it isn't one. */
export function readLink(typed: unknown): string | null {
  const t = typeof typed === "string" ? typed.trim() : "";
  if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/** The two paths of a step that has them, the one someone takes by staying quiet second. */
const pathsOf = (s: RecipeStep): [RecipeStep[], RecipeStep[]] | null => ("clickWithin" in s ? [s.clicked, s.quiet] : "formWithin" in s ? [s.sent, s.late] : "when" in s ? [s.yes, s.no] : null);
/** How far off an event is taken to be when its workflow is drawn: the real date is the team's. */
const EVENT_IN = 7;
const waitOf = (s: RecipeStep): number => ("days" in s ? s.days : "before" in s ? EVENT_IN - s.before : "clickWithin" in s ? s.clickWithin : "formWithin" in s ? s.formWithin : 0);

/** The day the last email goes to someone who never answers, counting from the start. */
export function lastDay(steps: RecipeStep[]): number {
  let day = 0;
  for (const s of steps) {
    const p = pathsOf(s);
    day += waitOf(s) + (p ? ("when" in s ? Math.max(...p.map(lastDay)) : lastDay(p[1])) : 0);
  }
  return day;
}

const count = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** A day beside the event: "1 day before", "3 days after". */
const besideEvent = (day: number) => (day < EVENT_IN ? `${count(EVENT_IN - day)} before` : day > EVENT_IN ? `${count(day - EVENT_IN)} after` : "The event");

export type Moment = { day: number; /** In place of the day, once it counts from an event's date. */ when?: string; kind: "alert" | "mail"; label: string; /** Only for some of the people, or only when they stay quiet. */ some?: boolean };

/** What happens after the start, by day, for someone who doesn't book: its picture beside the setup. */
export function moments(r: Recipe): Moment[] {
  const out: Moment[] = [];
  const subject = (key: string) => r.emails.find((e) => e.key === key)!.subject;
  let event = false;
  const at = (day: number) => ({ day, ...(event ? { when: besideEvent(day) } : {}) });
  const go = (steps: RecipeStep[], from: number, some: boolean): number => {
    let day = from;
    for (const s of steps) {
      if ("mail" in s) out.push({ ...at(day), kind: "mail", label: subject(s.mail), ...(some ? { some } : {}) });
      else if ("alert" in s) {
        // Two paths that both tell someone are one alert.
        if (!out.some((m) => m.kind === "alert" && m.day === day)) out.push({ ...at(day), kind: "alert", label: r.clients ? "Team alert" : "Lead alert" });
      }
      day += waitOf(s);
      event ||= "before" in s;
      if ("when" in s) day = Math.max(go(s.yes, day, true), go(s.no, day, true));
      else day = go(pathsOf(s)?.[1] ?? [], day, true);
    }
    return day;
  };
  go(r.steps, 0, false);
  return out;
}
