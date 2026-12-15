import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { referHubPage, referSignInPage, type Hub } from "@/lib/newsletters/growPages";
import { readerSession } from "@/lib/newsletters/reader";
import { notice, NO_STORE, NOT_FOUND, type SignupInfo } from "@/lib/newsletters/readerRoutes";

// The referral hub (docs/v4-ke.md, K14): a signed-in reader's link, share buttons, friends so far and each reward.

export async function GET(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const db = serviceClient();
  const info = db ? ((await db.rpc("newsletter_signup_info", { p_slug: pub })).data as SignupInfo | null) : null;
  if (!db || !info) return notice(NOT_FOUND, "Not found", "This newsletter isn't here.");
  const who = { name: info.name, logo_url: info.logo_url, slug: info.slug };
  const session = readerSession(request);
  const hub = session ? ((await db.rpc("referral_hub", { p_slug: info.slug, p_session: session })).data as Hub | null) : null;
  if (!hub) return new Response(referSignInPage(linkBase(), who), { headers: NO_STORE });
  if (!hub.on) return notice(NOT_FOUND, "Not available", "This newsletter has no rewards right now.");
  return new Response(referHubPage(linkBase(), who, hub), { headers: NO_STORE });
}
