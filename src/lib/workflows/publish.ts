import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { compileWithKit, hasHtmlBlock, loadKits } from "../design/email/server.ts";
import { extractLinks } from "../email/track.ts";
import { userMessage } from "../errors.ts";
import { stepEmail } from "../nurture/email.ts";
import { cleanBody, problems, type Problem } from "./check.ts";
import { linkedForms } from "./formLinks.ts";
import { neededData } from "./merge.ts";
import { mergeCopies, withFooter, type EmailCopy } from "./stepEmails.ts";
import { walk } from "./tree.ts";
import { txEmails } from "./tx.ts";
import type { Step } from "./types.ts";

// Publishing a workflow (docs/enrich-workflows-reports.md 2.4): the saved draft is checked, each email rendered, and a new
// version goes live. An email built with blocks is compiled here with its brand kit's published
// styles (docs/design-system.md Part 4.5), and the HTML is stored with the version, so later style changes never
// reach mail already going out. Each email is the one on the Emails page (its editing copy, 163), as it is now, with
// the Footer block added when it has none. A transactional email (tx.ts) gets no Footer block, and keeps the details it
// needs beside it. A form's thank-you and team emails (234) are built when they're sent, so they have none here. Refused
// with the problems listed while any is left. Runs already going stay on the version they started on.

export type Published = { version: number } | { error: string; status: number; problems?: Problem[]; cause?: unknown };

/** `db` is the service client: check that the person may first. `owner`: whether they own the workspace, asked only when it matters. */
export async function publishWorkflow(db: SupabaseClient, w: { id: string; workspace_id: string; draft: unknown }, o: { user: string; note?: string | null; owner: () => Promise<boolean> }): Promise<Published> {
  // One email per step (docs/workflows.md): the one on the Emails page, with any words changed there since the
  // editor last saved.
  const copies = await db.from("emails").select("id, step_id, subject, preheader, doc").eq("workflow_id", w.id).eq("kind", "journey");
  if (copies.error) return { error: "The emails couldn't be loaded. Try again in a moment.", status: 503 };
  const body = mergeCopies(cleanBody(w.draft), (copies.data ?? []).map((c) => ({ id: c.id as string, step: c.step_id as string, subject: (c.subject as string) ?? "", preheader: (c.preheader as string) ?? "", doc: c.doc })) as EmailCopy[]).body;
  const left = problems(body);
  if (left.length) return { error: `Resolve this issue first: ${left[0]!.text}`, status: 400, problems: left };
  // An email never goes out with a link to a form that isn't open yet.
  const opens = linkedForms(body);
  if (opens.length) {
    const forms = await db.from("forms").select("name, status").eq("workspace_id", w.workspace_id).in("id", opens);
    if (forms.error) return { error: "The forms couldn't be loaded. Try again in a moment.", status: 503 };
    const closed = ((forms.data ?? []) as { name: string; status: string }[]).find((f) => f.status !== "live");
    if (closed) return { error: `An email links to the form ${closed.name}, which isn't live. Publish the form first.`, status: 400 };
  }
  const tx = txEmails(body);
  const docs: Extract<Step, { kind: "email" }>[] = [];
  walk(body.steps, (s: Step) => {
    if (s.kind === "email" && s.email.doc) docs.push(s);
  });
  // Brand kits for emails built with blocks: the one each names, else the workspace's first.
  const html = docs.some((s) => hasHtmlBlock(s.email.doc!));
  const [kits, owner] = await Promise.all([docs.length ? loadKits(db, w.workspace_id, docs.map((s) => s.email.doc!.kitId)) : [], html ? o.owner() : false]);
  if (html && !owner) return { error: "Only workspace owners can publish HTML blocks.", status: 400 };
  const compiled = new Map<string, { html: string; text: string; preheader: string }>();
  for (const s of docs) {
    const doc = tx.has(s.id) ? s.email.doc! : withFooter(s.email.doc!);
    let r;
    try {
      r = compileWithKit(doc, kits, "live");
    } catch {
      return { error: `The email "${s.email.subject}" couldn't be built. Open it and try again.`, status: 400 };
    }
    const blocked = r.notes.find((n) => n.level === "block");
    if (blocked) return { error: `${s.email.subject}: ${blocked.text}`, status: 400 };
    compiled.set(s.id, { html: r.html, text: r.text, preheader: doc.settings.preheader || s.email.preheader });
  }
  const emails: object[] = [];
  const add = (e: { step: string; subject: string; preheader: string; html: string; text: string; links: string[] }) =>
    emails.push(tx.has(e.step) ? { ...e, tx: true, hide: body.tx?.hide ?? true, needs: neededData(e.subject, e.preheader, e.html, e.text) } : e);
  walk(body.steps, (s: Step) => {
    if (s.kind !== "email") return;
    const c = compiled.get(s.id);
    if (c) return void add({ step: s.id, subject: s.email.subject, preheader: c.preheader, html: c.html, text: c.text, links: extractLinks(c.html) });
    const r = stepEmail({ paragraphs: s.email.paragraphs.filter((p) => p.trim()), cta_label: s.email.cta_label, cta_url: s.email.cta_url });
    add({ step: s.id, subject: s.email.subject, preheader: s.email.preheader, html: r.html, text: r.text, links: r.links });
  });
  const { data, error } = await db.rpc("workflow_publish", { p_id: w.id, p_user: o.user, p_body: body, p_emails: emails, p_note: o.note?.slice(0, 300) ?? null });
  if (error) return { error: userMessage(error) ?? "The workflow couldn't be published. Try again in a moment.", status: 500, cause: error };
  return { version: data as number };
}

/**
 * A form went live: the workflow it was made with starts (234), unless someone turned it off or it already ran. One that
 * can't start yet (an email with no subject) stays a draft and says so in Workflows. It never stops the form.
 */
export async function startFormFlow(db: SupabaseClient, form: string, user: string): Promise<void> {
  try {
    const { data: w } = await db.from("workflows").select("id, workspace_id, draft, status, live_version").eq("form_id", form).maybeSingle();
    if (!w || w.status !== "draft" || w.live_version !== null) return;
    const owner = async () => (await db.from("workspace_members").select("role").eq("workspace_id", w.workspace_id).eq("user_id", user).maybeSingle()).data?.role === "owner";
    const r = await publishWorkflow(db, w as { id: string; workspace_id: string; draft: unknown }, { user, owner });
    if ("error" in r && r.status >= 500) console.error("[form workflow]", r.cause ?? r.error);
  } catch (e) {
    console.error("[form workflow]", e);
  }
}
