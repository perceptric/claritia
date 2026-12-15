import { serviceClient } from "@/lib/serviceClient";
import { notePage, PAGE_HEADERS, type PublicPub } from "@/lib/newsletters/archive";
import { NOT_FOUND } from "@/lib/newsletters/readerRoutes";
import { siteCategory, type Issue } from "@/lib/newsletters/siteRender";
import { countVisit, loadSite, siteBase } from "@/lib/newsletters/siteServer";

// A category's posts at /n/<slug>/c/<category> (docs/v4-kd.md), in the site's theme.

const CACHE = "public, max-age=0, must-revalidate";
const notFound = () => new Response(notePage("Not found", "This category isn't here."), { status: NOT_FOUND, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: { params: Promise<{ pub: string; cat: string }> }) {
  const { pub, cat } = await params;
  const db = serviceClient();
  if (!db) return notFound();
  const [home, site] = await Promise.all([db.rpc("newsletter_public", { p_slug: pub }).then((r) => r.data as (PublicPub & { issues: Issue[] }) | null), loadSite(db, pub)]);
  const found = site?.categories.find((c) => c.slug === cat.toLowerCase());
  if (!home || !site || !found) return notFound();
  await countVisit(db, home.slug, request);
  const robots: Record<string, string> = home.noindex ? { "X-Robots-Tag": "noindex" } : {};
  return new Response(siteCategory(siteBase(request, site), home, site, found, home.issues), { headers: { ...PAGE_HEADERS, ...robots, "Cache-Control": CACHE } });
}
