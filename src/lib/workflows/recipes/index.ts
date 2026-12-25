// The complete workflows a team can use (docs/b2b-workflows.md), in the order the picker shows them.

import { AUDIT } from "./audit.ts";
import { DEMO } from "./demo.ts";
import { IT_SWITCH } from "./it.ts";
import type { Recipe, RecipeStep } from "./types.ts";

export type { Recipe, RecipeEmail, RecipeStep } from "./types.ts";

export const RECIPES: Recipe[] = [DEMO, AUDIT, IT_SWITCH];
export const recipeByKey = (key: string | null | undefined): Recipe | undefined => RECIPES.find((r) => r.key === key);

/** The day the last email goes to someone who never clicks, counting from the form. */
export function lastDay(steps: RecipeStep[]): number {
  let day = 0;
  for (const s of steps) {
    if ("days" in s) day += s.days;
    else if ("clickWithin" in s) day += s.clickWithin + lastDay(s.quiet);
    else if ("when" in s) day += Math.max(lastDay(s.yes), lastDay(s.no));
  }
  return day;
}

export type Moment = { day: number; kind: "alert" | "mail"; label: string; /** Only for some of the people, or only when they stay quiet. */ some?: boolean };

/** What happens after the form, by day, for someone who doesn't book: its picture beside the setup. */
export function moments(r: Recipe): Moment[] {
  const out: Moment[] = [];
  const subject = (key: string) => r.emails.find((e) => e.key === key)!.subject;
  const go = (steps: RecipeStep[], day: number, some: boolean): number => {
    for (const s of steps) {
      if ("mail" in s) out.push({ day, kind: "mail", label: subject(s.mail), ...(some ? { some } : {}) });
      else if ("alert" in s) {
        // Two paths that both tell someone are one alert.
        if (!out.some((m) => m.kind === "alert" && m.day === day)) out.push({ day, kind: "alert", label: "Lead alert" });
      } else if ("days" in s) day += s.days;
      else if ("clickWithin" in s) day = go(s.quiet, day + s.clickWithin, true);
      else day = Math.max(go(s.yes, day, true), go(s.no, day, true));
    }
    return day;
  };
  go(r.steps, 0, false);
  return out;
}
