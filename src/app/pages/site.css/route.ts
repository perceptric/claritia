import { siteCss } from "@/lib/pages/siteCss";

// /pages/site.css: the landing pages' plain copy stylesheet (src/lib/pages/siteCss.ts), on any host, for any site.
const UNAVAILABLE = 503;

export async function GET(request: Request) {
  const s = await siteCss();
  if (!s) return new Response("/* Page stylesheet not built. Run: npm run build:pages */\n", { status: UNAVAILABLE, headers: { "content-type": "text/css; charset=utf-8" } });
  const forever = new URL(request.url).searchParams.get("v") === s.hash;
  return new Response(s.code as BodyInit, {
    headers: {
      "content-type": "text/css; charset=utf-8",
      "cache-control": forever ? "public, max-age=31536000, immutable" : "public, max-age=300, stale-while-revalidate=86400",
      "access-control-allow-origin": "*",
    },
  });
}
