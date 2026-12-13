import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { fromMessage, messageFor, postPath } from "@/lib/newsletters/emailLinks";
import { seeOther } from "@/lib/newsletters/readerRoutes";

// Share in a sent post: the post's page with the reader's referral code, so a friend who subscribes there counts for
// them. Nobody is signed in: the link is meant to be passed on.

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const home = `https://${process.env.SITE_HOST?.trim() || "tryclaritia.com"}`;
  const t = messageFor(token, "share");
  const db = serviceClient();
  const from = t && db ? await fromMessage(db, t.message) : null;
  if (!from) return seeOther(home);
  return seeOther(`${linkBase()}${postPath(from.slug, from.email_id)}?ref=${from.code}`);
}
