import { bodyOf } from "@/lib/body";
import { requireUser } from "@/lib/serverAuth";
import { cleanBody } from "@/lib/workflows/check";
import { dateMissed, fillMerge, tracePath, waitUntil } from "@/lib/workflows/engine";
import { compileWithKit, loadKits } from "@/lib/design/email/server";
import { serviceClient } from "@/lib/serviceClient";
import { valuesOf, type Facts } from "@/lib/workflows/facts";
import { isUuid } from "@/lib/uuid";
import { bad } from "@/lib/http";
import { merge } from "@/lib/forms/notify";

const NAME_MAX = 120;

// Try a contact (docs/enrich-workflows-reports.md 2.4): POST { body, contactId } answers the path that contact would
// take through the draft, with each email as they'd read it (its design built in the brand kit, merge fields filled)
// and when each Delay would end if they entered now (docs/email-unify-plan.md, E4: the panel's Test tab). Nothing is
// sent or saved.

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { body?: unknown; contactId?: unknown; form?: unknown };
  const id = typeof b.contactId === "string" && isUuid(b.contactId) ? b.contactId : "";
  if (!id) return bad("Select a contact.");
  const { data, error } = await auth.sb.rpc("workflow_preview_facts", { p_contact: id });
  if (error || !data) return bad("Contact not found.", 404);
  const f = data as Facts;
  const body = cleanBody(b.body);
  const values = valuesOf(f);
  const t = tracePath(body, { values, lifecycle: f.contact.lifecycle, outcome: f.contact.qualify_outcome, timezone: f.tz }, id);
  const vars = { first_name: f.contact.first_name, last_name: f.contact.last_name, company: (f.company?.name as string | undefined) ?? null, title: f.contact.title };
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const htmlVars = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v ? esc(v) : v]));
  // Emails with a design are built with the brand kit's draft styles, as the canvas shows them.
  const db = serviceClient();
  const docs = t.lines.flatMap((l) => (l.step.kind === "email" && l.step.email.doc ? [l.step.email.doc] : []));
  const ws = docs.length ? ((await auth.sb.from("contacts").select("workspace_id").eq("id", id).maybeSingle()).data as { workspace_id: string } | null)?.workspace_id : null;
  const kits = db && ws ? await loadKits(db, ws, docs.map((d) => d.kitId)).catch(() => []) : [];
  // Delays end at times counted from now, in the contact's zone.
  let clock = Date.now();
  const ends = new Map<string, number>();
  for (const [i, l] of t.lines.entries()) {
    if (l.step.kind !== "wait") continue;
    // Late, and only the email worded for that day is missed: the rest goes on.
    if (l.step.late === "skip" && l.step.date && dateMissed(l.step, clock, f.tz)) {
      l.note = "too late";
      if (t.lines[i + 1]?.step.kind === "email") t.lines.splice(i + 1, 1);
      continue;
    }
    // Too late for a date: the run ends there, so the steps after it aren't reached.
    if (dateMissed(l.step, clock, f.tz)) {
      l.note = l.step.date ? "too late" : "no date";
      t.lines.length = i + 1;
      break;
    }
    ends.set(l.step.id, (clock = waitUntil(l.step, clock, f.tz)));
  }
  // A form's own emails (234): the words and names its answers fill in.
  const lead = { ...vars, name: [vars.first_name, vars.last_name].filter(Boolean).join(" "), email: f.contact.email, form: typeof b.form === "string" ? b.form.slice(0, NAME_MAX) : "" };
  const ofForm = (s: (typeof t.lines)[number]["step"]) => {
    if (s.kind === "reply") return { subject: merge(s.subject, lead), paragraphs: merge(s.body, lead).split(/\n{2,}/), cta: null, suppressed: false, html: null };
    if (s.kind === "team") return { to: s.to.join(", "), subject: merge(s.subject, lead), paragraphs: s.answers ? ["All submissions are listed here."] : [], cta: null, suppressed: false, html: null };
    return null;
  };
  const build = (doc: NonNullable<Extract<(typeof t.lines)[number]["step"], { kind: "email" }>["email"]["doc"]>) => {
    try {
      return fillMerge(compileWithKit(doc, kits, "draft").html, htmlVars);
    } catch {
      return null;
    }
  };
  return Response.json({
    entered: t.entered,
    who: { name: [f.contact.first_name, f.contact.last_name].filter(Boolean).join(" "), email: f.contact.email, tz: f.tz },
    lines: t.lines.map((l) => ({
      step: l.step.id,
      path: l.path ?? null,
      note: l.note ?? null,
      at: ends.has(l.step.id) ? new Date(ends.get(l.step.id)!).toISOString() : null,
      email:
        l.step.kind === "email"
          ? { subject: fillMerge(l.step.email.subject, vars), paragraphs: l.step.email.paragraphs.map((p) => fillMerge(p, vars)), cta: l.step.email.cta_label ? fillMerge(l.step.email.cta_label, vars) : null, suppressed: f.contact.suppressed, html: l.step.email.doc ? build(l.step.email.doc) : null }
          : ofForm(l.step),
    })),
  });
}
