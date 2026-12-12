import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { rssFeed, type PublicPub } from "@/lib/newsletters/archive";

// A newsletter's RSS feed (docs/newsletter-v2-plan.md W2.1): the newest 50 sent, shown issues. Only subjects,
// addresses, dates and preheaders: nothing about any reader. Off with the archive or with RSS turned off.

const CACHE = "public, max-age=300";
type Home = PublicPub & { issues: { id: string; subject: string; preheader: string; at: string }[] };

export async function GET(_request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const db = serviceClient();
  const { data } = db ? await db.rpc("newsletter_public", { p_slug: pub }) : { data: null };
  const home = data as Home | null;
  if (!home || home.rss_on === false) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  return new Response(rssFeed(linkBase(), home, home.issues), { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": CACHE, "X-Content-Type-Options": "nosniff" } });
}
