import { plainBodyFor, plainDocumentFor } from "@/lib/pages/plainCopy";

// /l/<slug>/html: a Live landing page's plain copy (docs/landing-sites-plan.md section 2, src/lib/pages/plain.ts), the
// whole document; ?part=body is the part that goes inside a WordPress or Shopify page. A team's own rewrite (Cloudflare,
// Vercel, Netlify, Next.js; src/lib/pages/snippets.ts) serves it at a path on their site, so it carries no noindex
// and its canonical address is the page's own. Visits count through the picture inside it, never here, so a fetch
// by a rewrite or a cache counts nothing.

export const dynamic = "force-dynamic";

const NOT_FOUND = 404;
const CACHE = "public, max-age=60, stale-while-revalidate=300";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const body = new URL(request.url).searchParams.get("part") === "body";
  const html = body ? await plainBodyFor(slug) : await plainDocumentFor(slug);
  if (html === null) return new Response("<!doctype html><title>Page not found</title><p>Page not found.</p>", { status: NOT_FOUND, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": CACHE, "access-control-allow-origin": "*" } });
}
