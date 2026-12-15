import { serviceClient } from "@/lib/serviceClient";
import { notePage, PAGE_HEADERS, type PublicPub } from "@/lib/newsletters/archive";
import { NOT_FOUND } from "@/lib/newsletters/readerRoutes";
import { sitePage, type PublicPage } from "@/lib/newsletters/siteRender";
import { countVisit, loadSite, siteBase } from "@/lib/newsletters/siteServer";

// One of a newsletter's own pages (About, Sponsor us, Start here) at /n/<slug>/p/<page> (docs/v4-kd.md): its title
// and words from the writer, in the site's theme, with the subscribe box under them.

const CACHE = "public, max-age=0, must-revalidate";
const notFound = () => new Response(notePage("Not found", "This page isn't here."), { status: NOT_FOUND, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: { params: Promise<{ pub: string; page: string }> }) {
  const { pub, page } = await params;
  const db = serviceClient();
  if (!db) return notFound();
  const [home, site, found] = await Promise.all([
    db.rpc("newsletter_public", { p_slug: pub }).then((r) => r.data as PublicPub | null),
    loadSite(db, pub),
    db.rpc("newsletter_page_public", { p_slug: pub, p_page: page }).then((r) => r.data as PublicPage | null),
  ]);
  if (!home || !site || !found) return notFound();
  await countVisit(db, home.slug, request);
  const robots: Record<string, string> = home.noindex ? { "X-Robots-Tag": "noindex" } : {};
  return new Response(sitePage(siteBase(request, site), home, site, found), { headers: { ...PAGE_HEADERS, ...robots, "Cache-Control": CACHE } });
}
