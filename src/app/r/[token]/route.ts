import { serviceClient } from "@/lib/serviceClient";
import { linkBase, READER_COMMENT } from "@/lib/email/render";
import { looksLikeScanner } from "@/lib/email/track";
import { fromMessage, messageFor, postPath } from "@/lib/newsletters/emailLinks";
import { newReaderToken, readerCookie } from "@/lib/newsletters/reader";
import { seeOther } from "@/lib/newsletters/readerRoutes";

// Like and Comment in a sent post: sign the reader in to the post's page and open it at Like or the comments. Nothing
// is liked or posted from the email itself: mail filters open every link.

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const home = `https://${process.env.SITE_HOST?.trim() || "tryclaritia.com"}`;
  const t = messageFor(token, "reader");
  const db = serviceClient();
  const from = t && db ? await fromMessage(db, t.message) : null;
  if (!t || !db || !from) return seeOther(home);
  const where = `${linkBase()}${postPath(from.slug, from.email_id)}`;
  const part = t.link === READER_COMMENT ? "#comments" : "#like";
  if (looksLikeScanner(request.method, request.headers.get("user-agent"))) return seeOther(`${where}${part}`);
  const session = newReaderToken();
  const started = await db.rpc("reader_session_start", { p_topic: from.topic_id, p_contact: from.contact_id, p_token: session });
  if (started.error) return seeOther(`${where}${part}`);
  return seeOther(`${where}?n=in${part}`, [readerCookie(from.slug, session)]);
}
