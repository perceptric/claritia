import { bodyOf } from "@/lib/body";
import { cleaningCtx, isMember } from "@/lib/contacts/server";
import { allFields, checkForm, unsetConstants } from "@/lib/forms/schema";
import { forgetPublic } from "@/lib/forms/server";
import { publishLocks } from "@/lib/forms/planLocks";
import { publishRefusals } from "@/lib/studio/publishCheck";
import { PROVIDER_NAME } from "@/lib/pay/providers";
import { formProvider, keysFor } from "@/lib/pay/server";
import { readPlan } from "@/lib/planGate";
import { forgetFields } from "@/lib/router/actions";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { startFormFlow } from "@/lib/workflows/publish";
import { fail } from "@/lib/http";

// Publish a form's draft: POST { workspaceId, id }. The draft is checked against the schema and the workspace's
// fields first; only a clean copy goes live (docs/form-builder.md Part 3). Signatures and payments are on Growth and up
// (402 with the line below it, src/lib/forms/planLocks.ts).

const bad = (error: string, status = 400, extra: object = {}) => Response.json({ error, ...extra }, { status });

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const body = (await bodyOf(request)) as { workspaceId?: unknown; id?: unknown };
  if (!(await isMember(auth, body.workspaceId))) return bad("Workspace not found.", 404);
  if (typeof body.id !== "string" || !isUuid(body.id)) return bad("Form not found.", 404);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const { data: form } = await db.from("forms").select("id, name, draft, brand_kit_id").eq("id", body.id).eq("workspace_id", body.workspaceId as string).maybeSingle();
  if (!form) return bad("Form not found.", 404);
  const ctx = await cleaningCtx(db, body.workspaceId as string);
  const r = checkForm(form.draft, { custom: ctx.custom });
  if ("errors" in r) return bad(r.errors[0], 400, { errors: r.errors });
  // What a form may never ask for (health records, ID numbers, logins), as the Studio's own check says it.
  const kit = form.brand_kit_id ? ((await db.from("brand_kits").select("studio_profile").eq("id", form.brand_kit_id).eq("workspace_id", body.workspaceId as string).maybeSingle()).data as { studio_profile?: unknown } | null) : null;
  const never = publishRefusals(r.form, kit?.studio_profile);
  if (never.length) return bad(never[0]!, 400, { errors: never });
  // A price or rate left blank would make every result empty; the owner sets it first.
  const unset = unsetConstants(r.form).map((c) => `Set ${c.name} before publishing.`);
  if (unset.length) return bad(unset[0], 400, { errors: unset });
  // A form that takes payment needs the account it's paid to connected: PayPal or Square when it names one, else the
  // workspace's Stripe account, ready to take payments (Settings, Payments).
  const provider = formProvider(r.form);
  if (provider) {
    const name = PROVIDER_NAME[provider];
    if (!(await keysFor((fn, args) => db.rpc(fn, args), body.workspaceId as string, provider))) return bad(`Connect ${name} in Apps before publishing a form with payments.`, 400, { errors: [`Connect ${name} before publishing a form with payments.`] });
  } else if (allFields(r.form).some((f) => f.type === "payment")) {
    const acct = (await db.from("payment_accounts").select("ready").eq("workspace_id", body.workspaceId as string).maybeSingle()).data as { ready?: boolean } | null;
    if (!acct?.ready) return bad("Connect Stripe in Settings, Payments before publishing a form with payments.", 400, { errors: ["Connect Stripe before publishing a form with payments."] });
  }
  const locks = publishLocks(r.form, await readPlan((fn, args) => db.rpc(fn, args), body.workspaceId as string));
  if (locks.refuse.length) return bad(locks.refuse[0]!, 402, { errors: locks.refuse });
  const { data, error } = await db.rpc("form_publish", { p_id: body.id, p_user: auth.user.id, p_body: r.form });
  if (error) return fail(error, 500);
  // The form's own workflow (its thank-you and team emails) starts with it.
  await startFormFlow(db, body.id, auth.user.id);
  // The new version shows at once on this server (others read it again within 10 seconds, or on the first send).
  forgetPublic(body.id);
  // Routing's field list includes the form's questions.
  forgetFields(body.workspaceId as string);
  return Response.json({ version: data as number });
}
