import { appBase } from "@/lib/billing";
import { embedScript } from "@/lib/pages/embed";

// /pages/embed.js: <div data-claritia-page="<slug>"></div> becomes an iframe of /l/<slug>?embed=1 that sizes itself
// (src/lib/pages/embed.ts). Cached an hour, on any host.
export function GET() {
  return new Response(embedScript(appBase()), {
    headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" },
  });
}
