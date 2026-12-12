import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { homePage, notePage, PAGE_HEADERS, type PublicPub } from "@/lib/newsletters/archive";

// A newsletter's archive home (docs/newsletter-plan.md N2): its name, the subscribe box and every sent issue.
// Off when the owner turned the archive off.

const CACHE = "public, max-age=0, must-revalidate";

export async function GET(_request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const db = serviceClient();
  const { data } = db ? await db.rpc("newsletter_public", { p_slug: pub }) : { data: null };
  const home = data as (PublicPub & { issues: { id: string; subject: string; preheader: string; at: string }[] }) | null;
  if (!home) return new Response(notePage("Not found", "This newsletter isn't here."), { status: 404, headers: { ...PAGE_HEADERS, "Cache-Control": "no-store" } });
  return new Response(homePage(linkBase(), home, home.issues), { headers: { ...PAGE_HEADERS, "Cache-Control": CACHE } });
}
