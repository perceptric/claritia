// Check now for a landing page's place (docs/landing-sites-plan.md section 3): fetch the address it lives at and
// look for the page there. The plain copy and /l/<slug> carry <meta name="claritia-page" content="<page id>"> (and
// the plain copy's root carries data-claritia-page-id, for a site that drops <meta> from page content); an embed is
// found by its <div data-claritia-page="<slug>">. Only a page that shows it is "ok": an error, a redirect loop, a
// private address or another page is a plain line, never a false "live".

import { PAGE_META } from "./plain.ts";

export const CHECK_TIMEOUT_MS = 10_000;
const MAX_HOPS = 3;
const MAX_BYTES = 2_000_000;
const OK_FROM = 200;
const OK_TO = 300;
const REDIRECT_FROM = 300;
const REDIRECT_TO = 400;

// A <meta> tag: '<meta name="claritia-page" content="x">' matches; '<metadata>' doesn't.
// https://regex101.com/?regex=%3Cmeta%5Cs%5B%5E%3E%5D*%3E&flags=gi&testString=%3Cmeta%20name%3D%22claritia-page%22%20content%3D%22x%22%3E
const META = /<meta\s[^>]*>/gi;
// One attribute in a tag: 'name="claritia-page"' and "content='x'" match (name, value); 'async' doesn't.
// https://regex101.com/?regex=(%5B%5Cw%3A-%5D%2B)%5Cs*%3D%5Cs*(%3F%3A%22(%5B%5E%22%5D*)%22%7C%27(%5B%5E%27%5D*)%27)&flags=g&testString=name%3D%22claritia-page%22%20content%3D%27x%27
const ATTR = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function attrsOf(tag: string): Record<string, string> {
  return Object.fromEntries([...tag.matchAll(ATTR)].map((m) => [m[1]!.toLowerCase(), m[2] ?? m[3] ?? ""]));
}

const quoted = (name: string, value: string) => [`${name}="${value}"`, `${name}='${value}'`];

/** Whether a page's HTML shows this landing page: its id (meta or root), or for an embed its div. */
export function showsPage(html: string, o: { id: string; slug: string; embed: boolean }): boolean {
  if (o.embed) return quoted("data-claritia-page", o.slug).some((q) => html.includes(q));
  const metas = [...html.matchAll(META)].map((m) => attrsOf(m[0]));
  if (metas.some((a) => a.name === PAGE_META && a.content === o.id)) return true;
  return quoted("data-claritia-page-id", o.id).some((q) => html.includes(q));
}

export type Fetched = { ok: true; html: string } | { ok: false; error: string };
export type PageFetchDeps = { fetcher?: typeof fetch; isPrivate: (host: string) => Promise<boolean>; timeoutMs?: number };

async function readCapped(res: Response): Promise<string> {
  const text = await res.text();
  return text.slice(0, MAX_BYTES);
}

/**
 * Fetch https://<address> as a browser would see it, following up to 3 redirects by hand, each to a public address
 * only. Every failure is a plain line.
 */
export async function fetchPage(address: string, d: PageFetchDeps): Promise<Fetched> {
  const hop = async (url: string, left: number): Promise<Fetched> => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return { ok: false, error: "That isn't a web address." };
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, error: "That isn't a web address." };
    if (await d.isPrivate(u.hostname)) return { ok: false, error: "That address isn't on the public internet." };
    let res: Response;
    try {
      res = await (d.fetcher ?? fetch)(u.toString(), { redirect: "manual", cache: "no-store", headers: { accept: "text/html", "user-agent": "ClaritiaPageCheck/1.0" }, signal: AbortSignal.timeout(d.timeoutMs ?? CHECK_TIMEOUT_MS) });
    } catch {
      return { ok: false, error: `${u.host}${u.pathname === "/" ? "" : u.pathname} didn't answer.` };
    }
    const location = res.headers.get("location");
    if (res.status >= REDIRECT_FROM && res.status < REDIRECT_TO && location) {
      if (left <= 0) return { ok: false, error: "That address redirects too many times." };
      return hop(new URL(location, u).toString(), left - 1);
    }
    if (res.status < OK_FROM || res.status >= OK_TO) return { ok: false, error: `That address answered ${res.status}.` };
    return { ok: true, html: await readCapped(res) };
  };
  return hop(`https://${address}`, MAX_HOPS);
}

/** The whole check: { ok, error } as saved on the page. */
export async function checkPlace(address: string | null, page: { id: string; slug: string; embed: boolean }, d: PageFetchDeps): Promise<{ ok: boolean; error: string | null }> {
  if (!address) return { ok: false, error: "Add the address of the page it's on first." };
  const got = await fetchPage(address, d);
  if (!got.ok) return { ok: false, error: got.error };
  if (showsPage(got.html, page)) return { ok: true, error: null };
  return { ok: false, error: page.embed ? "The embed code isn't on that page yet." : "That address doesn't show this page yet." };
}
