// What a form may never ask for, checked wherever a form goes live (docs/healthcare-forms-plan.md, problem 5): the
// Studio's save already runs the whole form check, and /api/forms/publish and the MCP server's publish_form run this
// part of it, so a form with health questions, an ID number or a card box can't go live by another door.

import { checkStudioPage, errorsIn } from "./check.ts";
import { readProfile } from "./industries.ts";
import type { Form } from "../forms/schema.ts";

/** The checks that keep people safe. The rest of the form check (a missing label, a stuck page) stays the Studio's. */
const NEVER = new Set(["password", "card", "bank", "id", "health", "allergy", "protected"]);

/** The lines that stop the publish, in the form check's own words; none for a form with nothing it can't ask. */
export function publishRefusals(form: Pick<Form, "page">, profile?: unknown): string[] {
  const p = form.page;
  if (!p) return [];
  const industry = readProfile(profile)?.industry ?? null;
  const issues = [p.html, ...Object.values(p.langs ?? {})].flatMap((html) => checkStudioPage({ html, after: p.after ?? { kind: "thanks" }, industry }));
  return [...new Set(errorsIn(issues).filter((i) => NEVER.has(i.code)).map((i) => i.text))];
}
