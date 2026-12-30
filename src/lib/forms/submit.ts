// A public form's submit (docs/form-fields.md): checked again here, cleaned like a contact typed into the app, then
// saved in one database call. Server only.

import { newContact } from "../contacts/contacts.ts";
import type { Ctx } from "../contacts/import.ts";
import type { Rpc } from "../jobs.ts";
import { checkAnswers, pageOf, questionsOf, type FormDef } from "./forms.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type Sent = { ok: true } | { error: string; key?: string; status: number };

export async function submitForm(rpc: Rpc, form: FormDef, ctx: Ctx, body: unknown): Promise<Sent> {
  const b = (body && typeof body === "object" ? body : {}) as { id?: unknown; values?: unknown; consent?: unknown; fax?: unknown; page?: unknown };
  if (typeof b.id !== "string" || !UUID.test(b.id)) return { error: "Reload the page and try again.", status: 400 };
  // A box people can't see. Only a bot fills it, and it isn't told.
  if (typeof b.fax === "string" && b.fax.trim()) return { ok: true };

  const r = checkAnswers(questionsOf(form.fields, ctx.custom), ctx.custom, b.values);
  if ("error" in r) return { ...r, status: 400 };
  const made = newContact(r.builtins, ctx.custom, ctx);
  if ("error" in made) {
    const key = /country/i.test(made.error) ? "country" : /website/i.test(made.error) ? "website" : "email";
    return { error: key === "email" ? "Enter a work email we can reach you at." : made.error, key, status: 400 };
  }
  const { error } = await rpc("form_submit", {
    p_form: form.id,
    p_id: b.id,
    p_contact: { ...made.contact, fields: r.fields },
    p_answers: r.answers,
    p_page: pageOf(b.page),
    p_consented: b.consent === true,
  });
  if (error) return { error: "Something went wrong. Please try again.", status: 500 };
  return { ok: true };
}
