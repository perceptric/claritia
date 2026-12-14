import { NextResponse, type NextRequest } from "next/server";

// The app lives on app.tryclaritia.com. The marketing site is static (perceptric/claritia-site); if a request for
// tryclaritia.com ever reaches the app, it goes to the app.
// Any other host (localhost, the onrender.com address) passes straight through.

const SITE = process.env.SITE_HOST?.trim() || "tryclaritia.com";
const APP = process.env.APP_HOST?.trim() || "app.tryclaritia.com";

export function proxy(request: NextRequest) {
  const raw = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const host = raw.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
  const { pathname, search } = request.nextUrl;
  const go = (to: string, path: string) => NextResponse.redirect(`https://${to}${path}${search}`, 308);

  if (host === `www.${SITE}`) return go(SITE, pathname);
  if (host === SITE) return go(APP, pathname === "/" ? "/tests" : pathname);
  if (host === APP && (pathname === "/" || pathname === "/start")) return go(APP, "/tests");
  return NextResponse.next();
}

// Next.js files, icons and the tracking path (/_clr) answer on any host.
export const config = {
  matcher: ["/((?!api/|_clr/|_next/|favicon\\.ico|icon|apple-icon|.*\\.[a-zA-Z0-9]+$).*)"],
};
