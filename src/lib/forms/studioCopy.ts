import type { ApiCaller } from "../apiAuth.ts";
import { KEEP } from "../studio/liveForm.ts";
import { pageForm, type PageAfter } from "../studio/page.ts";
import type { Form } from "./schema.ts";

// A form that's been opened in Form Studio is kept there too (form_chats): the Studio draws and publishes its own copy,
// and the form's draft only follows on Publish. So an AI assistant on the MCP server reads the Studio's copy, and what it
// writes goes to both. `outside` in the copy is when an assistant last wrote it: a Studio that's open picks that up, and
// one that's behind can't save over it (/api/studio, chat-save).

export type StudioCopy = { id: string; state: string; body: Record<string, unknown> & { html?: string; css?: string; after?: unknown; ids?: Record<string, string>; outside?: string } };

export async function studioCopy(ctx: Pick<ApiCaller, "sb" | "workspaceId">, formId: string): Promise<StudioCopy | null> {
  const { data } = await ctx.sb.from("form_chats").select("id, state, body").eq("workspace_id", ctx.workspaceId).eq("form_id", formId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  const c = data as StudioCopy | null;
  return c?.body && typeof c.body === "object" ? c : null;
}

/** The form's draft as the Studio shows it: with edits made there since the last publish. */
export function draftInStudio(draft: Form, copy: StudioCopy | null, title: string): Form {
  const page = draft?.page;
  const html = copy?.body.html;
  if (!page || typeof html !== "string" || !html.trim()) return draft;
  const css = typeof copy!.body.css === "string" ? copy!.body.css : page.css;
  if (html === page.html && css === page.css) return draft;
  const after = (copy!.body.after ?? page.after ?? { kind: "thanks" }) as PageAfter;
  const { form, questions } = pageForm({ html, css, brand: page.brand, after, title, prevIds: { ...page.ids, ...copy!.body.ids }, lang: page.lang, langs: page.langs });
  if (!questions.length) return draft;
  for (const k of KEEP) if (draft[k] !== undefined) (form as Record<string, unknown>)[k] = draft[k];
  return form as unknown as Form;
}

/** The Studio's copy after an assistant wrote the form's page. A live form then has changes to publish. */
export function copyWith(copy: StudioCopy, page: { html: string; css: string }, now: string): Pick<StudioCopy, "state" | "body"> {
  return { state: copy.state === "live" ? "changed" : copy.state === "new" ? "draft" : copy.state, body: { ...copy.body, html: page.html, css: page.css, outside: now } };
}
