import { serviceClient } from "@/lib/serviceClient";
import { notePage, PAGE_HEADERS, type PublicPub } from "@/lib/newsletters/archive";
import { cleanCode, NOT_FOUND } from "@/lib/newsletters/readerRoutes";
import { siteHome, type Issue } from "@/lib/newsletters/siteRender";
import { countVisit, loadSite, siteBase } from "@/lib/newsletters/siteServer";

// A newsletter's website home (docs/newsletter-plan.md N2, docs/transactional-newsletter-v4-plan.md K12): its name,
// the subscribe box, the featured post and every post, drawn in the newsletter's theme. Off when the owner turned the
// site off; noindex when they hid it from search engines (182). Each visit counts, with its referrer and UTM tags.

const CACHE = "public, max-age=0, must-revalidate";

export async function GET(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const db = serviceClient();
  const [home, site] = db ? await Promise.all([db.rpc("newsletter_public", { p_slug: pub }).then((r) => r.data as (PublicPub & { issues: Issue[] }) | null), loadSite(db, pub)]) : [null, null];
  if (!home || !site || !db) return new Response(notePage("Not found", "This newsletter isn't here."), { status: NOT_FOUND, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });
  await countVisit(db, home.slug, request);
  const robots: Record<string, string> = home.noindex ? { "X-Robots-Tag": "noindex" } : {};
  const html = siteHome(siteBase(request, site), home, site, home.issues, cleanCode(new URL(request.url).searchParams.get("ref")));
  return new Response(html, { headers: { ...PAGE_HEADERS, ...robots, "Cache-Control": CACHE } });
}
