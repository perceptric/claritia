import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { sitemap, type PublicPub } from "@/lib/newsletters/archive";

// A newsletter's sitemap (docs/newsletter-v2-plan.md W2.1): its home and every shown issue, or an empty one when the
// owner hid the archive from search engines.

const CACHE = "public, max-age=3600";
type Home = PublicPub & { issues: { id: string; subject: string; at: string }[] };

export async function GET(_request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const db = serviceClient();
  const { data } = db ? await db.rpc("newsletter_public", { p_slug: pub }) : { data: null };
  const home = data as Home | null;
  if (!home) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  return new Response(sitemap(linkBase(), home, home.issues), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": CACHE, "X-Content-Type-Options": "nosniff" } });
}
