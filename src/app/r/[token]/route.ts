import { serviceClient } from "@/lib/serviceClient";
import { linkBase, READER_COMMENT, READER_POLL } from "@/lib/email/render";
import { looksLikeScanner } from "@/lib/email/track";
import { fromMessage, messageFor, postPath } from "@/lib/newsletters/emailLinks";
import { newReaderToken, readerCookie } from "@/lib/newsletters/reader";
import { seeOther } from "@/lib/newsletters/readerRoutes";

// Like and Comment in a sent post: sign the reader in to the post's page and open it at Like or the comments. Nothing
// is liked or posted from the email itself: mail filters open every link. A Poll block's answer (docs/v4-kb.md) is
// the one thing a click records: not for a mail filter, and two different answers within seconds count as none
// (post_poll_vote); then the poll's results open.

// A block id as the doc saves it: "ab12cd34" matches; "../x" doesn't. https://regex101.com/?regex=%5E%5Ba-z0-9%5D%7B1%2C24%7D%24&testString=ab12cd34
const BLOCK = /^[a-z0-9]{1,24}$/;

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const home = `https://${process.env.SITE_HOST?.trim() || "tryclaritia.com"}`;
  const t = messageFor(token, "reader");
  const db = serviceClient();
  const from = t && db ? await fromMessage(db, t.message) : null;
  if (!t || !db || !from) return seeOther(home);
  const where = `${linkBase()}${postPath(from.slug, from.email_id)}`;
  const part = t.link === READER_COMMENT ? "#comments" : "#like";
  const scanner = looksLikeScanner(request.method, request.headers.get("user-agent"));
  if (t.link >= READER_POLL) {
    const block = new URL(request.url).searchParams.get("b") ?? "";
    if (!BLOCK.test(block)) return seeOther(where);
    const results = `${where}/poll/${block}`;
    if (scanner) return seeOther(results);
    await db.rpc("post_poll_vote", { p_email: from.email_id, p_block: block, p_contact: from.contact_id, p_answer: t.link - READER_POLL });
    const s = newReaderToken();
    const on = await db.rpc("reader_session_start", { p_topic: from.topic_id, p_contact: from.contact_id, p_token: s });
    return seeOther(results, on.error ? [] : [readerCookie(from.slug, s)]);
  }
  if (scanner) return seeOther(`${where}${part}`);
  const session = newReaderToken();
  const started = await db.rpc("reader_session_start", { p_topic: from.topic_id, p_contact: from.contact_id, p_token: session });
  if (started.error) return seeOther(`${where}${part}`);
  return seeOther(`${where}?n=in${part}`, [readerCookie(from.slug, session)]);
}
