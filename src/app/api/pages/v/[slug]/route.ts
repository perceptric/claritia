import { headers } from "next/headers";
import { looksLikeScanner } from "@/lib/email/track";
import { dayOf, ipOf, isPrefetch, visitorHash } from "@/lib/pages/visit";
import { serviceClient } from "@/lib/serviceClient";

// /api/pages/v/<slug>: the visit picture in a landing page's plain copy (WordPress, Shopify, a path on the team's
// site, the link domain). It counts a visit the way /l/<slug> does (landing_page_visit: once a visitor a day, the same
// hash), and answers a 1x1 clear GIF whatever happens, never cached. Scanners, link checkers (HEAD) and prefetches
// count nothing. /l/<slug> counts its own visits and has no picture, so nothing counts twice.

export const dynamic = "force-dynamic";

const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const gif = () => new Response(GIF, { status: 200, headers: { "content-type": "image/gif", "content-length": String(GIF.length), "cache-control": "no-store, max-age=0", "access-control-allow-origin": "*" } });
// A landing page's address (197): "spring-sale" matches; "-sale" and "ab" don't.
// https://regex101.com/?regex=%5E%5Ba-z0-9%5D%5Ba-z0-9-%5D%7B1%2C58%7D%5Ba-z0-9%5D%24&testString=spring-sale
const PAGE = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug.toLowerCase();
  const h = await headers();
  const ua = h.get("user-agent") ?? "";
  const db = serviceClient();
  if (db && PAGE.test(slug) && !looksLikeScanner(request.method, ua) && !isPrefetch(h)) {
    try {
      await db.rpc("landing_page_visit", { p_slug: slug, p_visitor: visitorHash(ipOf(h), ua, slug, dayOf(new Date())) });
    } catch {
      // A visit that can't be counted still answers the picture.
    }
  }
  return gif();
}

export const HEAD = () => gif();
