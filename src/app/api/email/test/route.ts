import { bodyOf } from "@/lib/body";
import { testEmail } from "@/lib/email/testMail";
import { appBase } from "@/lib/billing";
import { readEmailDoc } from "@/lib/design/email/doc";
import { buildForSend } from "@/lib/emails/server";
import { extractLinks } from "@/lib/email/track";
import { rpcOr } from "@/lib/rpcCompat";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { notReady, sendReady } from "@/lib/email/ready";
import { isUuid } from "@/lib/uuid";
import { fail } from "@/lib/http";

type Db = NonNullable<ReturnType<typeof serviceClient>>;

// Settings › Sender › Send test: one email to the member who asked, through the whole pipeline (guard, tracked
// link, footer, one-click unsubscribe). POST { workspaceId }. The email builder's Test sends the email being built:
// POST { workspaceId, subject, doc, fromName?, fromEmail? }, built as a real send builds it (buildForSend), snippets and
// HTML blocks included. A campaign's test goes from its own sender.
//
// Round trips: whether sending is ready (email_test_ready) and the build are done together, then the email is made and
// queued in one call (email_test_send). Both are always read fresh: a pause or a new From address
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
  const body = (await bodyOf(request)) as { workspaceId?: unknown; subject?: unknown; doc?: unknown; fromName?: unknown; fromEmail?: unknown };
  const ws = typeof body.workspaceId === "string" && isUuid(body.workspaceId) ? body.workspaceId : null;
  if (!ws) return Response.json({ error: "Workspace not found." }, { status: 404 });
  const role = await roleIn(auth, ws);
  if (!role) return Response.json({ error: "Workspace not found." }, { status: 404 });
  const db = serviceClient();
  if (!db) return Response.json({ error: "The server is not set up for this." }, { status: 500 });

  if (body.doc && typeof body.doc === "object") {
    const doc = readEmailDoc(body.doc, { allowHtml: true });
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    const sender = { from_name: text(body.fromName, 80), from_email: text(body.fromEmail, 254) };
    const [s, built] = await Promise.all([sendReady(db, ws, sender.from_email), buildForSend(db, ws, doc)]);
    const no = notReady(s);
    if (no) return no;
    if ("error" in built) return Response.json(built, { status: 400 });
    const words = typeof body.subject === "string" ? body.subject.trim() : "";
    const subject = words ? `[Test] ${words.slice(0, 190)}` : "[Test] Email";
    const values = { kind: "test", name: "Test", subject, preheader: built.preheader, html: built.html, text: built.text, links: built.links, marketing: true, ...sender };
    const { data: messageId, error } = await send(db, ws, auth.user.id, values);
    if (error) return fail(error, 500);
    return Response.json({ ok: true, messageId });
  }

  const s = await sendReady(db, ws);
  const no = notReady(s);
  if (no) return no;
  const from = s.from_email!;
  const mail = testEmail(from, appBase());
  const { data: messageId, error } = await send(db, ws, auth.user.id, { kind: "test", name: "Test", subject: mail.subject, preheader: "", html: mail.html, text: mail.text, links: extractLinks(mail.html), marketing: true });
  if (error) return fail(error, 500);
  return Response.json({ ok: true, messageId });
}
