// What a form uses that sits on a higher plan (docs/pricing.md Part 4): a signature field and a payment block on
// Starter and up. Publishing checks them (/api/forms/publish and the MCP's publish): a form with a signature or a
// payment doesn't go live on a lower plan. A form already live stays as it was published. Pure: runs in the browser
// and on the server.

import { allows, lockLine, type Feature } from "../plans.ts";
import { allFields, type Form } from "./schema.ts";

/** The plan features this form uses. */
export function formFeatures(form: Form): Feature[] {
  const out = new Set<Feature>();
  for (const f of allFields(form)) {
    if (f.type === "signature") out.add("signatures");
    if (f.type === "payment") out.add("form_payments");
  }
  return [...out];
}

/** What publishing does on this plan (null: unknown, everything goes): `refuse` holds the lines that stop the publish. */
export function publishLocks(form: Form, plan: string | null): { refuse: string[] } {
  const locked = plan === null ? [] : formFeatures(form).filter((f) => !allows(plan, f));
  return { refuse: locked.map(lockLine) };
}
