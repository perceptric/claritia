import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";
import { linkBase } from "@/lib/email/render";
import { confirmEmail } from "@/lib/newsletters/confirm";
import { confirmPath } from "@/lib/newsletters/paths";

// Resend the confirm email (docs/newsletter-v2-plan.md W2.2, 182): POST { topicId }. Any member of the newsletter's
// workspace. newsletter_resend marks each person so they get it once, only after waiting 1 to 7 days; this sends them.
// Returns { sent }. With contactIds (v4 K7: a reader's panel and the bulk action), only those readers, each at most
// once a day (newsletter_resend_some).

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { topicId?: unknown; contactIds?: unknown };
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : null;
  if (!topic) return bad("Newsletter not found.", 404);
  const can = await auth.sb.rpc("newsletter_can_resend", { p_topic: topic });
  if (can.error) return fail(can.error, 500);
  if (can.data !== true) return bad("Newsletter not found.", 404);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const some = Array.isArray(b.contactIds) ? [...new Set(b.contactIds.filter((x): x is string => typeof x === "string" && isUuid(x)))].slice(0, 1000) : null;
  if (some && !some.length) return bad("Pick who gets it.");
  const { data, error } = some ? await db.rpc("newsletter_resend_some", { p_topic: topic, p_contacts: some }) : await db.rpc("newsletter_resend", { p_topic: topic });
  if (error) return fail(error, 500);
  const r = data as { name: string; logo_url: string | null; confirm_subject: string | null; confirm_text: string | null; tokens: string[] };
  const base = linkBase();
  const results = await Promise.all(
    r.tokens.map(async (token) => {
      const mail = confirmEmail(r.name, `${base}${confirmPath(token)}`, { subject: r.confirm_subject, text: r.confirm_text, logo_url: r.logo_url });
      const sent = await db.rpc("newsletter_confirm_send", { p_token: token, p_subject: mail.subject, p_html: mail.html, p_text: mail.text });
      return !sent.error;
    }),
  );
  return Response.json({ sent: results.filter(Boolean).length });
}
