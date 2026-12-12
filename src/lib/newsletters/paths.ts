// Newsletter addresses (docs/newsletter-plan.md N2). The archive's home is /n/<slug>; an issue is
// /n/<slug>/<its subject in words>-<the first 8 characters of its id>, so a changed subject still finds it.
// Safe for screens: no server code.

/** How much of an issue's id ends its address. */
export const ISSUE_KEY_LENGTH = 8;
const MAX_WORDS = 60;

/** A subject as words for an address: "Spring is here!" is "spring-is-here". */
export function wordsOf(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_WORDS)
    .replace(/-+$/g, "");
}

export const homePath = (slug: string) => `/n/${slug}`;
export const subscribePath = (slug: string) => `/n/${slug}/subscribe`;
export const rssPath = (slug: string) => `/n/${slug}/rss.xml`;
export const sitemapPath = (slug: string) => `/n/${slug}/sitemap.xml`;
export const preferencesPath = (token: string) => `/p/${token}`;
export const confirmPath = (token: string) => `/n/confirm/${token}`;

export function issuePath(slug: string, subject: string, id: string): string {
  const w = wordsOf(subject);
  const key = id.slice(0, ISSUE_KEY_LENGTH);
  return `/n/${slug}/${w ? `${w}-${key}` : key}`;
}

/** The id start at the end of an issue's address, or null when the address can't be one. */
export function issueKey(param: string): string | null {
  const key = param.slice(-ISSUE_KEY_LENGTH).toLowerCase();
  return /^[0-9a-f]{8}$/.test(key) && (param.length === ISSUE_KEY_LENGTH || param.at(-ISSUE_KEY_LENGTH - 1) === "-") ? key : null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The signup form to paste on any site: a plain form that posts to the newsletter, with a hidden field bots fill. */
export function embedSnippet(base: string, slug: string, name: string): string {
  return [
    `<form action="${esc(base)}${subscribePath(slug)}" method="post" style="display:flex;flex-wrap:wrap;gap:8px;max-width:420px;font:14px/1.4 Inter,system-ui,sans-serif">`,
    `  <input type="hidden" name="source" value="embed">`,
    `  <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px">`,
    `  <input type="email" name="email" required placeholder="you@example.com" aria-label="Email address" style="flex:1;min-width:200px;height:40px;padding:0 12px;border:1px solid #d4d4d0;border-radius:8px">`,
    `  <button type="submit" style="height:40px;padding:0 18px;border:0;border-radius:999px;background:#0a0a0a;color:#fff;font-weight:500;cursor:pointer">Subscribe to ${esc(name)}</button>`,
    `</form>`,
  ].join("\n");
}
