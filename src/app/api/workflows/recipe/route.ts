import { bodyOf } from "@/lib/body";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMember } from "@/lib/contacts/server";
import { dbError } from "@/lib/errors";
import { templateById } from "@/lib/forms/gallery/catalog";
import { makeFromTemplate, ownKit } from "@/lib/forms/gallery/make";
import { isTheme } from "@/lib/forms/gallery/themes";
import { bad, fail } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { appBase } from "@/lib/billing";
import { readCalendar, wantsCalendar } from "@/lib/studio/calendar";
import { templateDraft } from "@/lib/studio/templatePage";
import { isUuid } from "@/lib/uuid";
import { formUrl } from "@/lib/workflows/formLinks";
import type { Body } from "@/lib/workflows/types";
import { addressOf, asksProduct, readLink, recipeByKey, startsOf } from "@/lib/workflows/recipes";
import { recipeBody, type Setup } from "@/lib/workflows/recipes/make";

// Use a complete workflow (docs/b2b-workflows.md): POST { workspaceId, recipe, style, kitId?, calendar?, product?,
// start?, lead, folder? } makes everything it needs as drafts and answers { id, form }: the form it starts on or the
// list its contacts are added to, the form its emails link to, and the workflow. `style` is a B2B style, or null for the
// team's own brand. `start` is which of the recipe's starts, by its kind. `product` is where the team's customers sign
// in. `lead` is a teammate's id, or "rules" for the routing rules. All of it is made or none: when a later part can't
// be, the ones made before it go too, and a list that was already there stays. The starting form's own workflow (234)
// keeps its notification and loses its plain confirmation: this workflow's first email is the reply.

async function withoutReply(sb: SupabaseClient, ws: string, form: string) {
  const { data: own, error } = await sb.from("workflows").select("id, name, draft, draft_revision").eq("form_id", form).maybeSingle();
  if (error) throw dbError(error);
  if (!own) return;
  const draft = own.draft as Body;
  const steps = draft.steps.filter((s) => s.kind !== "reply");
  if (steps.length === draft.steps.length || !steps.length) return;
  const { error: e } = await sb.rpc("workflow_save", { p_ws: ws, p_id: own.id, p_name: own.name, p_draft: { ...draft, steps }, p_revision: own.draft_revision });
  if (e) throw dbError(e);
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as Record<"workspaceId" | "recipe" | "style" | "kitId" | "calendar" | "product" | "start" | "lead" | "folder", unknown>;
  if (!(await isMember(auth, b.workspaceId))) return bad("Workspace not found.", 404);
  const ws = b.workspaceId as string;
  const r = typeof b.recipe === "string" ? recipeByKey(b.recipe) : undefined;
  const from = r ? (startsOf(r).find((s) => s.kind === b.start) ?? startsOf(r)[0]) : undefined;
  if (!r || !from) return bad("Workflow not found.", 404);
  const style = isTheme(b.style) ? b.style : null;
  const typed = typeof b.calendar === "string" ? b.calendar.trim() : "";
  const calendar = typed ? readCalendar(typed) : null;
  if (typed && !calendar) return bad("Enter a calendar link or embed code, such as https://calendly.com/yourcompany/demo");
  const product = asksProduct(r) ? readLink(b.product) : "";
  if (product === null) return bad(r.address ? `Enter the ${r.address.name.toLowerCase()} link, such as ${addressOf(r).example}` : "Enter the address your customers sign in at, such as https://app.yourcompany.com");
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const lead = (b.lead === "rules" && !r.clients) || (typeof b.lead === "string" && isUuid(b.lead)) ? (b.lead as string) : null;
  if (!lead) return bad("Select who receives the alerts.");
  /** What was made so far, to take back when a later part can't be. */
  const undo: (() => PromiseLike<unknown>)[] = [];
  const back = async () => {
    for (const f of undo.reverse()) await Promise.resolve(f()).catch(() => null);
  };
  try {
    if (lead !== "rules") {
      const { data: m, error } = await db.from("workspace_members").select("user_id").eq("workspace_id", ws).eq("user_id", lead).maybeSingle();
      if (error) throw dbError(error);
      if (!m) return bad("That person isn't in this workspace.", 404);
    }
    const kit = style ? null : await ownKit(db, ws, b.kitId);
    if (kit === "missing") return bad("That brand isn't in this workspace.", 404);
    const make = async (id: string): Promise<string> => {
      const t = templateById(id)!;
      // The calendar goes where the thank-you offers a time.
      const booking = calendar && wantsCalendar(templateDraft(t, "").page?.html ?? "") ? calendar : null;
      const f = await makeFromTemplate({ sb: auth.sb, db, ws, t, kitId: kit, theme: style, plain: !style && !kit, calendar: booking, followUps: false });
      undo.push(() => auth.sb.rpc("form_delete", { p_id: f.id }));
      return f.id;
    };
    const form = r.form ? await make(r.form) : null;
    if (form) await withoutReply(auth.sb, ws, form);
    const linked = r.linked ? await make(r.linked) : null;
    let start: Setup["start"];
    if (from.kind === "list") {
      const { data: lists, error } = await auth.sb.from("lists").select("id, name").eq("workspace_id", ws);
      if (error) throw dbError(error);
      const had = ((lists ?? []) as { id: string; name: string }[]).find((l) => l.name.trim().toLowerCase() === from.name.toLowerCase());
      let id = had?.id;
      if (!id) {
        const saved = await auth.sb.rpc("list_save", { p_ws: ws, p_id: null, p_name: from.name });
        if (saved.error) throw dbError(saved.error);
        id = saved.data as string;
        undo.push(() => auth.sb.rpc("list_delete", { p_ws: ws, p_id: id }));
      }
      start = { kind: "list", id };
    } else start = from.kind === "event" ? from : { kind: "form", id: form! };
    const url = calendar ? ("calendar" in calendar ? calendar.calendar : calendar.link) : "";
    const { data, error } = await auth.sb.rpc("workflow_save", {
      p_ws: ws,
      p_id: null,
      p_name: r.name,
      p_draft: recipeBody(r, { start, style, calendar: url, product, ...(linked ? { form: formUrl(appBase(), linked) } : {}), lead }),
      p_revision: null,
    });
    if (error) throw dbError(error);
    const id = (data as { id: string }).id;
    // Filing it is extra: the workflow is made either way.
    if (typeof b.folder === "string" && isUuid(b.folder)) await auth.sb.rpc("workflow_set_folder", { p_ws: ws, p_id: id, p_folder: b.folder });
    return Response.json({ id, form });
  } catch (e) {
    await back();
    return fail(e, 500);
  }
}
