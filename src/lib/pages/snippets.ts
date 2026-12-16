// The code a team pastes to put a landing page on their own site (docs/landing-sites-plan.md section 3): a path on
// their site through their Cloudflare Worker, Vercel, Netlify or Next.js, each fetching the page's plain copy
// (/l/<slug>/html), and the embed snippet for any site builder. Pure, for the publish answer, the screens and tests.

export type PathSnippets = { cloudflare: string; vercel: string; netlify: string; nextjs: string };

/** The path part of a target address: "acme.com/spring" → "/spring", "acme.com" → "/". */
export function pathOf(targetUrl: string): string {
  const slash = targetUrl.indexOf("/");
  return slash < 0 ? "/" : targetUrl.slice(slash) || "/";
}

/** vercel.json's indent. */
const JSON_INDENT = 2;
// The slashes at the end of a path: "/" in "/spring/" matches; "/spring" has none.
// https://regex101.com/?regex=%2F%2B%24&testString=%2Fspring%2F
const TRAILING = /\/+$/;
// The slashes at the start of a path: "/" in "/spring" matches; "spring" has none.
// https://regex101.com/?regex=%5E%5C%2F%2B&testString=%2Fspring
const LEADING = /^\/+/;

const plainCopy = (base: string, slug: string) => `${base}/l/${encodeURIComponent(slug)}/html`;

/**
 * The four ways to serve the page at `path` on the team's site. The Worker passes the visitor's address on in
 * x-forwarded-for and their browser in user-agent (check: Cloudflare keeps a Worker's own x-forwarded-for on a
 * subrequest to another zone).
 */
export function pathSnippets(o: { base: string; slug: string; path: string }): PathSnippets {
  const from = `/${o.path.replace(TRAILING, "").replace(LEADING, "")}`;
  const slashed = from === "/" ? from : `${from}/`;
  const to = plainCopy(o.base, o.slug);
  const cloudflare = [
    `// A Cloudflare Worker with the route ${from}* on your site.`,
    "export default {",
    "  async fetch(request) {",
    "    const url = new URL(request.url);",
    `    if (url.pathname !== ${JSON.stringify(from)} && url.pathname !== ${JSON.stringify(slashed)}) return fetch(request);`,
    "    const headers = new Headers({",
    '      "x-forwarded-for": request.headers.get("cf-connecting-ip") || "",',
    '      "user-agent": request.headers.get("user-agent") || "",',
    "    });",
    `    const page = await fetch(${JSON.stringify(to)}, { headers });`,
    "    return new Response(page.body, {",
    "      status: page.status,",
    '      headers: { "content-type": "text/html; charset=utf-8", "cache-control": page.headers.get("cache-control") || "no-store" },',
    "    });",
    "  },",
    "};",
  ].join("\n");
  const vercel = JSON.stringify({ rewrites: [{ source: from, destination: to }] }, null, JSON_INDENT);
  const netlify = `# In _redirects\n${from}  ${to}  200`;
  const nextjs = [
    "// next.config.js (add to your rewrites if you have some)",
    "module.exports = {",
    "  async rewrites() {",
    `    return [{ source: ${JSON.stringify(from)}, destination: ${JSON.stringify(to)} }];`,
    "  },",
    "};",
  ].join("\n");
  return { cloudflare, vercel, netlify, nextjs };
}

/** The embed snippet: the page in an iframe that sizes itself (src/lib/pages/embed.ts). */
export function embedSnippet(o: { base: string; slug: string }): string {
  return `<div data-claritia-page="${encodeURIComponent(o.slug)}"></div>\n<script src="${o.base}/pages/embed.js" async></script>`;
}
