import { compileWithKit, hasHtmlBlock, loadKits } from "@/lib/design/email/server";
import { extractLinks } from "@/lib/email/track";
import { stepEmail } from "@/lib/nurture/email";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { cleanBody, problems } from "@/lib/workflows/check";
import { neededData } from "@/lib/workflows/merge";
import { walk } from "@/lib/workflows/tree";
import { txEmails } from "@/lib/workflows/tx";
import type { Step } from "@/lib/workflows/types";
import { mergeCopies, withFooter, type EmailCopy } from "@/lib/workflows/stepEmails";
import { isUuid } from "@/lib/uuid";
import { fail } from "@/lib/http";

// Make live (docs/enrich-workflows-reports.md 2.4): POST { workflowId, note } checks the saved draft, renders each
// email, and publishes a new version. An email built with blocks is compiled here with its brand kit's published
// styles (docs/design-system.md Part 4.5), and the HTML is stored with the version, so later style changes never
// reach mail already going out. Each email is the one on the Emails page (its editing copy, 163), as it is now, with
// the Footer block added when it has none. A transactional email (tx.ts) gets no Footer block, and keeps the details it
// needs beside it. Refused with the problems listed while any is left. Runs already going stay
// on the version they started on.

const bad = (error: string, status = 400, extra: object = {}) => Response.json({ error, ...extra }, { status });

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { workflowId?: unknown; note?: unknown };
  const id = typeof b.workflowId === "string" && isUuid(b.workflowId) ? b.workflowId : "";
  // Read through the person's own client: no row means not their workspace.
  const { data: w } = await auth.sb.from("workflows").select("id, workspace_id, draft").eq("id", id).maybeSingle();
  if (!w) return bad("Workflow not found.", 404);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  // One email per step (docs/workflows.md): the one on the Emails page, with any words changed there since the
  // editor last saved.
  const copies = await db.from("emails").select("id, step_id, subject, preheader, doc").eq("workflow_id", id).eq("kind", "journey");
  if (copies.error) return bad("Couldn't read the emails. Try again in a moment.", 503);
  const body = mergeCopies(cleanBody(w.draft), (copies.data ?? []).map((c) => ({ id: c.id as string, step: c.step_id as string, subject: (c.subject as string) ?? "", preheader: (c.preheader as string) ?? "", doc: c.doc })) as EmailCopy[]).body;
  const left = problems(body);
  if (left.length) return bad(`Fix this first: ${left[0]!.text}`, 400, { problems: left });
  const tx = txEmails(body);
  const docs: Extract<Step, { kind: "email" }>[] = [];
  walk(body.steps, (s: Step) => {
    if (s.kind === "email" && s.email.doc) docs.push(s);
  });
  // Brand kits for emails built with blocks: the one each names, else the workspace's first.
  const html = docs.some((s) => hasHtmlBlock(s.email.doc!));
  const [kits, role] = await Promise.all([docs.length ? loadKits(db, w.workspace_id, docs.map((s) => s.email.doc!.kitId)) : [], html ? roleIn(auth, w.workspace_id) : null]);
  if (html && role !== "owner") return bad("Only owners can make HTML blocks live.");
  const compiled = new Map<string, { html: string; text: string; preheader: string }>();
  for (const s of docs) {
    const doc = tx.has(s.id) ? s.email.doc! : withFooter(s.email.doc!);
    let r;
    try {
      r = compileWithKit(doc, kits, "live");
    } catch {
      return bad(`The email "${s.email.subject}" couldn't be built. Open it and try again.`);
    }
    const blocked = r.notes.find((n) => n.level === "block");
    if (blocked) return bad(`${s.email.subject}: ${blocked.text}`);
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
  const { data, error } = await db.rpc("workflow_publish", { p_id: id, p_user: auth.user.id, p_body: body, p_emails: emails, p_note: typeof b.note === "string" ? b.note.slice(0, 300) : null });
  if (error) return fail(error, 500);
  return Response.json({ version: data });
}
