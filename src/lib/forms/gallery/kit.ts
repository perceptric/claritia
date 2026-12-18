// What Use template sets up beside the form (docs/form-templates-plan.md 5.1). Follow-ups are the Workflows templates (src/lib/workflows/templates.ts), made as drafts with every email
// unapproved and started on the new form, so nothing goes out until a person reads it and turns it on.

import type { FormTemplate } from "./types.ts";

const has = (t: FormTemplate, ...cats: string[]) => (t.categories ?? []).some((c) => cats.includes(c));

/** The Workflows template keys a template's follow-up uses, its own when it names them. */
export function kitWorkflows(t: FormTemplate): string[] {
  if (t.kit?.workflows) return t.kit.workflows;
  if (t.internal) return [];
  if (has(t, "demo-request")) return ["demo_request"];
  if (has(t, "event-registration", "webinar", "rsvp")) return ["event"];
  if (has(t, "newsletter", "waitlist")) return ["welcome"];
  if (has(t, "contact", "lead-generation", "quote", "estimate", "consultation", "qualify", "callback")) return ["form_followup"];
  return [];
}
