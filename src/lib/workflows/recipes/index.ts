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
