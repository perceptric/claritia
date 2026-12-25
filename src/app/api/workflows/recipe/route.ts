import type { SupabaseClient } from "@supabase/supabase-js";
import { isMember } from "@/lib/contacts/server";
import { dbError } from "@/lib/errors";
import { templateById } from "@/lib/forms/gallery/catalog";
import { makeFromTemplate, ownKit } from "@/lib/forms/gallery/make";
import { isTheme } from "@/lib/forms/gallery/themes";
import { bad, fail } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { readCalendar } from "@/lib/studio/calendar";
import { isUuid } from "@/lib/uuid";
import type { Body } from "@/lib/workflows/types";
import { recipeByKey } from "@/lib/workflows/recipes";
import { recipeBody } from "@/lib/workflows/recipes/make";

// Use a complete workflow (docs/b2b-workflows.md): POST { workspaceId, recipe, style, kitId?, calendar?, lead, folder? }
// makes its form, with the team's calendar on the thank-you, and the workflow that starts on it, both as drafts, and
// answers { id, form }. `style` is a B2B style, or null for the team's own brand. `lead` is a teammate's id, or "rules"
// for the routing rules. Both are made or neither: when the workflow can't be saved, its new form goes too. The form's
// own workflow (234) keeps its notification and loses its plain confirmation: this workflow's first email is the reply.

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
  const b = (await request.json().catch(() => ({}))) as { workspaceId?: unknown; recipe?: unknown; style?: unknown; kitId?: unknown; calendar?: unknown; lead?: unknown; folder?: unknown };
  if (!(await isMember(auth, b.workspaceId))) return bad("Workspace not found.", 404);
  const ws = b.workspaceId as string;
  const r = typeof b.recipe === "string" ? recipeByKey(b.recipe) : undefined;
  const t = r ? templateById(r.form) : undefined;
  if (!r || !t) return bad("Workflow not found.", 404);
  const style = isTheme(b.style) ? b.style : null;
  const typed = typeof b.calendar === "string" ? b.calendar.trim() : "";
  const calendar = typed ? readCalendar(typed) : null;
  if (typed && !calendar) return bad("Enter a calendar link or embed code, such as https://calendly.com/yourcompany/demo");
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const lead = b.lead === "rules" || (typeof b.lead === "string" && isUuid(b.lead)) ? (b.lead as string) : null;
  if (!lead) return bad("Select who receives the leads.");
  try {
    if (lead !== "rules") {
      const { data: m, error } = await db.from("workspace_members").select("user_id").eq("workspace_id", ws).eq("user_id", lead).maybeSingle();
      if (error) throw dbError(error);
      if (!m) return bad("That person isn't in this workspace.", 404);
    }
    const kit = style ? null : await ownKit(db, ws, b.kitId);
    if (kit === "missing") return bad("That brand isn't in this workspace.", 404);
    const form = await makeFromTemplate({ sb: auth.sb, db, ws, t, kitId: kit, theme: style, plain: !style && !kit, calendar, followUps: false });
    const undo = () => auth.sb.rpc("form_delete", { p_id: form.id });
    const url = calendar ? ("calendar" in calendar ? calendar.calendar : calendar.link) : "";
    try {
      await withoutReply(auth.sb, ws, form.id);
    } catch (e) {
      await undo();
      throw e;
    }
    const { data, error } = await auth.sb.rpc("workflow_save", { p_ws: ws, p_id: null, p_name: r.name, p_draft: recipeBody(r, { form: form.id, style, calendar: url, lead }), p_revision: null });
    if (error) {
      await undo();
      throw dbError(error);
    }
    const id = (data as { id: string }).id;
    // Filing it is extra: the workflow is made either way.
    if (typeof b.folder === "string" && isUuid(b.folder)) await auth.sb.rpc("workflow_set_folder", { p_ws: ws, p_id: id, p_folder: b.folder });
    return Response.json({ id, form: form.id });
  } catch (e) {
    return fail(e, 500);
  }
}
