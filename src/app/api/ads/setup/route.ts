import { oauthReady } from "@/lib/sources/oauth";
import { requireUser } from "@/lib/serverAuth";
import type { AdPlatform } from "@/lib/ads/types";

// Which ad platforms this server can connect: Google Ads and LinkedIn Ads need Claritia's sign-in app for each
// (GOOGLE_* and LINKEDIN_* client id and secret); Meta takes the team's pasted token, so it's always ready.

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const ready: Record<AdPlatform, boolean> = { google_ads: oauthReady("google_ads"), meta_ads: true, linkedin_ads: oauthReady("linkedin_ads") };
  return Response.json(ready);
}
