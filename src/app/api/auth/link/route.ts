import { bodyOf } from "@/lib/body";
import { cleanEmail, LINK_LIMITS, retryIn, trustedIp } from "@/lib/authLimits";
import { cleanEmail as checkAddress, isRejected } from "@/lib/email/address";
import { bucketOf, take } from "@/lib/rateTake";

// Asked before the sign-in screen sends a link (src/components/app/AuthScreen.tsx): counts one link for the address and
// one for the visitor's IP (168_auth_limits.sql), and says to wait when either is over its limit. The link itself is
// still sent by the browser, so its sign-in stays in this browser (PKCE). Tries that skip the app meet the sign-in
// service's own email limits and its bot check.

const noStore = { "Cache-Control": "no-store" };
export async function POST(request: Request) {
  const body = (await bodyOf(request)) as { email?: unknown };
  const email = cleanEmail(body.email);
  if (!email) return Response.json({ error: "Enter your email address." }, { status: 400, headers: noStore });
  // Throwaway inboxes (the disposable-email list forms use) can't make accounts.
  const checked = checkAddress(email);
  if (isRejected(checked) && checked.rejected === "disposable") return Response.json({ error: "Use your work or personal email. Disposable addresses aren't accepted." }, { status: 400, headers: noStore });
  const ip = trustedIp(request.headers);
  const waits = await Promise.all([take(bucketOf("link:email", email), LINK_LIMITS.email), ip ? take(bucketOf("link:ip", ip), LINK_LIMITS.ip) : Promise.resolve(0)]);
  const wait = Math.max(...waits);
  if (wait) return Response.json({ error: `Too many sign-in emails. ${retryIn(wait)}` }, { status: 429, headers: { ...noStore, "Retry-After": String(wait) } });
  return Response.json({ ok: true }, { headers: noStore });
}
