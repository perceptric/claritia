import { fail } from "@/lib/http";
import { allowed } from "@/lib/forms/server";
import { lookupRegistrar, typedHost } from "@/lib/pages/registrar";
import { workspaceContext } from "@/lib/pages/siteServer";

// Landing pages › Publishing › Connect custom domain (docs/landing-sites-plan.md section 9): who the typed domain is
// registered with, for the row with the registrar's logo and its DNS page. Any member.
//   GET ?workspaceId=&domain=go.acme.com  → { registrar: { name, key, dnsKey, dnsUrl } | null }
// The lookup (RDAP through rdap.org, 5 s at most) fails quietly: null, never an error.

/** Lookups a member may make in a minute (one per pause in typing). */
const LOOKUPS_A_MINUTE = 30;
const TOO_MANY = 429;

export async function GET(request: Request) {
  try {
    const q = new URL(request.url).searchParams;
    const c = await workspaceContext(request, q.get("workspaceId"));
    if ("denied" in c) return c.denied;
    const host = typedHost(q.get("domain") ?? "");
    if (!host) return Response.json({ registrar: null });
    if (!allowed(`pages-registrar:${c.auth.user.id}`, LOOKUPS_A_MINUTE)) return Response.json({ error: "Too many attempts. Wait a minute." }, { status: TOO_MANY });
    return Response.json({ registrar: await lookupRegistrar(host) });
  } catch (e) {
    return fail(e);
  }
}
