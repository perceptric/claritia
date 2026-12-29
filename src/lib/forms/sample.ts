// A test fill (docs/form-builder.md Part 10): answers for every field a real visitor would see, so the Test button
// runs the whole path (the contact, the consent, every destination) with a lead marked as a test.

import { regionsOf } from "./regions.ts";
import { allFields, optionsFor, visibility, type Field, type Form } from "./schema.ts";

/** An answer to a question with parts, or to an upload (a token no file has, only where one is required). */
function parts(f: Field, today: string): unknown {
  const rows = f.grid?.rows ?? [];
  const cols = f.grid?.cols ?? [];
  const all = (f.options ?? []).map((o) => o.value);
  switch (f.type) {
    case "file":
    case "signature":
      return f.required ? "up_00000000-0000-0000-0000-000000000000:test.pdf" : undefined;
    case "address":
      return { line1: "1 Test Street", city: "San Francisco", region: "CA", postal: "94105", country: "US" };
    case "time":
      return "10:00";
    case "daterange":
      return { from: today, to: today };
    case "range":
      return { from: String(f.valid?.min ?? 0), to: String(f.valid?.max ?? 100) };
    case "ranking":
      return all;
    case "sum":
      return { [all[0] ?? ""]: String(f.total ?? 100) };
    case "products":
      return { [all[0] ?? ""]: "1" };
    case "grid":
    case "slots":
      return Object.fromEntries(rows.map((r) => [r.value, cols[0]?.value]));
    case "table":
      return { [`${rows[0]?.value}: ${cols[0]?.value}`]: "Test" };
  }
  return null;
}

export function sampleAnswers(form: Form, email: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const today = new Date().toISOString().slice(0, 10);
  const pick: Record<string, string> = { first_name: "Test", last_name: "Lead", name: "Test Lead", title: "Head of Growth", company: "Claritia test", region: "CA", country: "US" };
  const answer = (f: Field) => {
    const first = optionsFor(f, out, { regions: regionsOf })[0]?.value;
    const part = parts(f, today);
    if (part !== null) out[f.id] = part;
    else if (f.key === "email" || f.type === "email") out[f.id] = email;
    else if (pick[f.key] && (f.type === "text" || f.type === "country")) out[f.id] = pick[f.key];
    else if (f.type === "choice" || f.type === "dropdown") out[f.id] = first;
    else if (f.type === "multi") out[f.id] = first ? [first] : [];
    else if (f.type === "rating") out[f.id] = f.rating?.scale ?? 5;
    else if (f.type === "checkbox") out[f.id] = true;
    else if (f.type === "phone") out[f.id] = "+1 415 555 0100";
    else if (f.type === "number") out[f.id] = "10";
    else if (f.type === "date") out[f.id] = today;
    else if (f.type === "url") out[f.id] = "https://example.com";
    else if (f.type === "country") out[f.id] = "US";
    else out[f.id] = "This is a test from Claritia.";
  };
  for (const f of allFields(form)) {
    if (f.type === "hidden" || f.type === "calc") continue;
    if (f.type === "group") {
      // One row, each of its questions answered like any other.
      const row = sampleAnswers({ ...form, rules: [], steps: [{ id: "row", fields: (f.group?.fields ?? []) as Field[] }] }, email);
      out[f.id] = Array(f.group?.min ?? 1).fill(row);
    } else answer(f);
  }
  // Fields that rules hide stay out, as they would for a visitor.
  const { shown } = visibility(form, out, { regions: regionsOf });
  for (const id of Object.keys(out)) if (!shown.has(id)) delete out[id];
  return out;
}
