import { appBase } from "@/lib/billing";
import { readEmailDoc } from "@/lib/design/email/doc";
import { compileWithKit, loadKits } from "@/lib/design/email/server";
import { extractLinks } from "@/lib/email/track";
import { rpcOr } from "@/lib/rpcCompat";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { notReady, sendReady } from "@/lib/email/ready";
import { applyConditions } from "@/lib/design/email/compile";
import { HTML_FIELDS, isSystemKey, sampleVars } from "@/lib/meetings/systemEmails";
import { fillFields, type Vars } from "@/lib/meetings/systemSend";
import { isUuid } from "@/lib/uuid";
import { fail } from "@/lib/http";
import { testAddresses } from "@/lib/newsletters/links";

type Db = NonNullable<ReturnType<typeof serviceClient>>;

// Settings › Sending › Send test: one email to the member who asked, through the whole pipeline (guard, tracked
// link, footer, one-click unsubscribe). POST { workspaceId }. The email builder's Test sends the email being built:
// POST { workspaceId, subject, doc }, compiled with its brand kit's draft styles. A System email (system: its key) is
// filled with a sample meeting's values (docs/system-emails.md). With to (up to 5 addresses), it goes to them instead.
//
// Round trips: whether sending is ready (one call, email_test_ready) and the brand kit are read together, then the
// email is made and queued in one call (email_test_send). Both are always read fresh: a pause or a new From address
// counts at once.

/** Make the test email and queue it to the asker, as one call (or the two old calls before the migration). */
async function send(db: Db, ws: string, user: string, values: Record<string, unknown>) {
  return rpcOr<string>((fn, args) => db.rpc(fn, args), "email_test_send", { p_ws: ws, p_user: user, p_values: values }, async () => {
    const { data: emailId, error: e1 } = await db.rpc("email_create", { p_ws: ws, p_user: user, p_values: values });
    if (e1) return { data: null, error: e1 };
    const { data: messageId, error: e2 } = await db.rpc("email_queue_test", { p_email: emailId, p_user: user });
    return { data: (messageId as string | null) ?? null, error: e2 };
  });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const body = (await request.json().catch(() => ({}))) as { workspaceId?: unknown; subject?: unknown; doc?: unknown; system?: unknown; to?: unknown };
  const ws = typeof body.workspaceId === "string" && isUuid(body.workspaceId) ? body.workspaceId : null;
  if (!ws) return Response.json({ error: "Workspace not found." }, { status: 404 });
  const role = await roleIn(auth, ws);
  if (!role) return Response.json({ error: "Workspace not found." }, { status: 404 });
  const db = serviceClient();
  if (!db) return Response.json({ error: "The server is not set up for this." }, { status: 500 });

  if (body.doc && typeof body.doc === "object") {
    const doc = readEmailDoc(body.doc, { allowHtml: role === "owner" });
    const [s, kits] = await Promise.all([sendReady(db, ws), loadKits(db, ws, [doc.kitId])]);
    const no = notReady(s);
    if (no) return no;
    let built;
    try {
      built = compileWithKit(doc, kits, "draft");
    } catch {
      return Response.json({ error: "This email couldn't be built." }, { status: 400 });
    }
    const blocked = built.notes.find((n) => n.level === "block");
    if (blocked) return Response.json({ error: blocked.text }, { status: 400 });
    let words = typeof body.subject === "string" ? body.subject.trim() : "";
    let preheader = doc.settings.preheader;
    if (isSystemKey(body.system)) {
      const s = sampleVars();
      const vars: Vars = { text: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, HTML_FIELDS.includes(k as never) ? v.replace(/<br>/g, "\n").replace(/<[^>]+>/g, "") : v])), html: { answers: s.answers, open_times: s.open_times, about: s.about } };
      const conds = vars.text as Record<string, string>;
      built = { ...built, html: fillFields(applyConditions(built.html, conds), vars, true), text: fillFields(applyConditions(built.text, conds), vars, false) };
      words = fillFields(words, vars, false);
      preheader = fillFields(preheader, vars, false);
    }
    const subject = words ? `[Test] ${words.slice(0, 190)}` : "[Test] Email";
    const values = { kind: "test", name: "Test", subject, preheader, html: built.html, text: built.text, links: extractLinks(built.html), marketing: true };
    // A newsletter issue's test goes to up to 5 addresses (docs/newsletter-v2-plan.md W2.5, 183).
    if (Array.isArray(body.to)) {
      const to = testAddresses(body.to.filter((x): x is string => typeof x === "string").join(" "));
      if ("bad" in to) return Response.json({ error: `${to.bad}.` }, { status: 400 });
      const { data: count, error } = await db.rpc("email_test_send_to", { p_ws: ws, p_user: auth.user.id, p_values: values, p_to: to.ok });
      if (error) return /Too many tests|Check the address/.test(error.message) ? Response.json({ error: `${error.message}.` }, { status: 400 }) : fail(error, 500);
      return Response.json({ ok: true, sent: count });
    }
    const { data: messageId, error } = await send(db, ws, auth.user.id, values);
    if (error) return fail(error, 500);
    return Response.json({ ok: true, messageId });
  }

  const s = await sendReady(db, ws);
  const no = notReady(s);
  if (no) return no;
  const from = s.from_email!;
  const site = appBase();
  const html = `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#fafafa"><div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #eaeaea;padding:32px;font:15px/1.6 -apple-system,Segoe UI,Arial,sans-serif;color:#0c0c0b">
<p style="margin:0 0 16px;font-size:20px;font-weight:600">Sending works</p>
<p style="margin:0 0 24px">This test came from ${from} through Claritia. The button below is a tracked link, and the footer has the unsubscribe link mail apps show as a button.</p>
<p style="margin:0"><a href="${site}/settings" style="display:inline-block;background:#266df0;color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px">Open Claritia</a></p>
</div></body></html>`;
  const text = `Sending works\n\nThis test came from ${from} through Claritia.\n\nOpen Claritia: ${site}/settings\n`;
  const { data: messageId, error } = await send(db, ws, auth.user.id, { kind: "test", name: "Test", subject: "Test email from Claritia", preheader: "Sending works.", html, text, links: extractLinks(html), marketing: true });
  if (error) return fail(error, 500);
  return Response.json({ ok: true, messageId });
}
