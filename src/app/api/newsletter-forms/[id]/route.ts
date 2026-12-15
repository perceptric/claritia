import { cors, json } from "@/lib/forms/server";
import { loadForm } from "@/lib/newsletters/formJoin";
import { makeStamp } from "@/lib/newsletters/formSign";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// What the forms script needs to draw one newsletter form (docs/v4-kd.md): its shape and words, the newsletter's
// address name (for the returning-subscriber mark), a stamp for the time check, and the Turnstile site key when the
// form has it on and the server has keys. Archived forms are a 404.

const NOT_FOUND = 404;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = serviceClient();
  const form = db && isUuid(id) ? await loadForm(db, id) : null;
  if (!form) return json({ error: "This form isn't here." }, NOT_FOUND);
  const site = process.env.TURNSTILE_SITE_KEY?.trim();
  const turnstile = form.settings.turnstile && site && process.env.TURNSTILE_SECRET?.trim() ? site : null;
  return json({ id: form.id, shape: form.shape, settings: form.settings, slug: form.slug, name: form.name, stamp: makeStamp(form.id), turnstile });
}
