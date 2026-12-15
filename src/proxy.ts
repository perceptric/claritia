import { NextResponse, type NextRequest } from "next/server";
import { appShellPath } from "./lib/appPaths";
import { hostKind, linkPath, plainHost } from "./lib/domains/hosts";
import { domainSlug } from "./lib/domains/resolve";
import { NEWSLETTER_HOST_HEADER, newsletterPath, newsletterSlug } from "./lib/newsletters/domainResolve";

// One app on two domains: the app on app.tryclaritia.com, and on tryclaritia.com only the embed guide and booking
// pages (the marketing site itself is static, perceptric/claritia-site). A workspace's own
// link hosts (docs/sharing-plan.md step 4), its subdomain acme.tryclaritia.com (with LINK_SUBDOMAINS=1, once the
// wildcard DNS and certificate are set up) and an active custom domain, answer with its links only, never the app
// (src/lib/domains/hosts.ts). Any other host (localhost, the onrender.com address) serves every page, as before.

const SITE = process.env.SITE_HOST?.trim() || "tryclaritia.com";
const APP = process.env.APP_HOST?.trim() || "app.tryclaritia.com";
const MARKETING = new Set(["/developers/embed", "/docs/api"]);
// Booking pages answer on the site's short address: tryclaritia.com/booking/<handle> and tryclaritia.com/book/....
const SHARED = (path: string) => path === "/booking" || path.startsWith("/booking/") || path.startsWith("/book/");

const SUBS = process.env.LINK_SUBDOMAINS === "1";

/** A workspace's link host: its links, or "not found". */
function onLinkHost(request: NextRequest, slug: string) {
  const { pathname, search } = request.nextUrl;
  const to = linkPath(slug, pathname);
  if (!to) return new NextResponse("<!doctype html><title>Not found</title><p style=\"font:16px system-ui;text-align:center;padding:64px\">Page not found.</p>", { status: 404, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
  // The pages behind it know they're on a link host (a moved form ending redirects on the same host).
  const headers = new Headers(request.headers);
  headers.set("x-claritia-link-host", "1");
  headers.set("x-claritia-link-url", `${request.nextUrl.origin}${pathname}`);
  return NextResponse.rewrite(new URL(`${to}${search}`, request.url), { request: { headers } });
}

/** A newsletter's own domain (docs/v4-kd.md): its website, and nothing of the app. */
function onNewsletterHost(request: NextRequest, slug: string, host: string) {
  const { pathname, search } = request.nextUrl;
  const headers = new Headers(request.headers);
  headers.set(NEWSLETTER_HOST_HEADER, host);
  return NextResponse.rewrite(new URL(`${newsletterPath(slug, pathname)}${search}`, request.url), { request: { headers } });
}

export async function proxy(request: NextRequest) {
  const raw = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const host = raw.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
  const { pathname, search } = request.nextUrl;
  const go = (to: string, path: string) => NextResponse.redirect(`https://${to}${path}${search}`, 308);

  const kind = hostKind(host, SITE, APP);
  if (kind.kind === "sub" && SUBS) return onLinkHost(request, kind.slug);
  if (kind.kind === "other" && !plainHost(host)) {
    const slug = await domainSlug(host);
    if (slug) return onLinkHost(request, slug);
    const letter = await newsletterSlug(host);
    if (letter) return onNewsletterHost(request, letter, host);
  }
  if (host === `www.${SITE}`) return go(SITE, pathname);
  if (host === SITE && !MARKETING.has(pathname) && !SHARED(pathname)) return go(APP, pathname);
  // The app opens on Forms. Temporary (307), so a browser never keeps the start page.
  if (host === APP && (pathname === "/" || pathname === "/start")) return NextResponse.redirect(`https://${APP}/emails/campaigns${search}`, 307);
  // A form's own page (/forms/<id>) would be caught by the form script's route: show the app there instead.
  const shell = appShellPath(pathname);
  if (shell) return NextResponse.rewrite(new URL(`${shell}${search}`, request.url));
  return NextResponse.next();
}

// Next.js files and icons answer on any host.
export const config = {
  matcher: ["/((?!api/|_next/|favicon\\.ico|icon|apple-icon|.*\\.[a-zA-Z0-9]+$).*)"],
};
