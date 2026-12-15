import { linkBase } from "@/lib/email/render";
import { formScript } from "@/lib/newsletters/formScript";

// The newsletter signup forms script (src/lib/newsletters/formScript.ts, docs/v4-kd.md). Cached 5 minutes, so a new
// version reaches every site soon.

export function GET() {
  return new Response(formScript(linkBase()), {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" },
  });
}
