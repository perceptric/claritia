// The link checker before an issue goes (docs/newsletter-v2-plan.md W2.5): every link in the email, each OK or
// "Check this link" with why. Links made of merge fields pass, since they're filled when it sends. Safe for screens.

import type { Block, EmailDoc } from "../design/email/doc.ts";
import { linkWorks } from "../emails/sendCheck.ts";

export type LinkCheck = { url: string; ok: boolean; why?: string };

// Hosts people leave in by mistake: "example.com", "yourdomain.com", "www.yoursite.com".
const PLACEHOLDER_HOST = /(^|\.)(example\.(com|org|net)|yourdomain\.com|yoursite\.com|yourwebsite\.com|domain\.com|website\.com|test\.com)$/i;
// A whole value that is one merge field: "{{web_url}}", "{{link|https://a.io}}".
const MERGE = /^\{\{[^}]+\}\}$/;
// The hrefs in a block of html: href="…" or href='…'.
const HREF = /<a\b[^>]*\bhref\s*=\s*("([^"]*)"|'([^']*)')/gi;

const blocksOf = (doc: EmailDoc): Block[] => doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));

function urlsOf(b: Block): string[] {
  if (b.type === "button" || b.type === "meeting") return [b.url];
  if (b.type === "product" || b.type === "event") return b.button.trim() ? [b.url] : [];
  if (b.type === "image" || b.type === "logo") return b.url?.trim() ? [b.url] : [];
  if (b.type === "social") return b.links.map((l) => l.url);
  if (b.type === "video") return b.url.trim() ? [b.url] : [];
  if (b.type === "text" || b.type === "html") return [...b.html.matchAll(HREF)].map((m) => (m[2] ?? m[3] ?? "").replace(/&amp;/g, "&"));
  return [];
}

export function checkLink(raw: string): LinkCheck {
  const url = raw.trim();
  if (MERGE.test(url) || url.startsWith("{{")) return { url, ok: true };
  if (!url || url === "#") return { url: url || "(empty)", ok: false, why: "No address" };
  if (!linkWorks(url)) return { url, ok: false, why: "Not a working address" };
  if (/^http:\/\//i.test(url)) return { url, ok: false, why: "Not https" };
  const host = /^https?:\/\/([^/?#:]+)/i.exec(url)?.[1] ?? "";
  if (PLACEHOLDER_HOST.test(host)) return { url, ok: false, why: "A placeholder address" };
  return { url, ok: true };
}

/** Each link in the email once, problems first. */
export function checkLinks(doc: EmailDoc): LinkCheck[] {
  const seen = new Set<string>();
  const out: LinkCheck[] = [];
  blocksOf(doc)
    .flatMap(urlsOf)
    .filter((u) => !/^(mailto|tel):/i.test(u.trim()))
    .forEach((u) => {
      const key = u.trim();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(checkLink(key));
    });
  return out.sort((a, b) => Number(a.ok) - Number(b.ok));
}

const ADDRESS = /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i;
export const MAX_TEST_ADDRESSES = 5;

/** Up to 5 test addresses from what was typed (commas, spaces or new lines between), or the first bad one. */
export function testAddresses(typed: string): { ok: string[] } | { bad: string } {
  const parts = typed
    .split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const bad = parts.find((p) => !ADDRESS.test(p));
  if (bad) return { bad: `Check ${bad}` };
  const ok = [...new Set(parts)];
  if (!ok.length) return { bad: "Add an address" };
  if (ok.length > MAX_TEST_ADDRESSES) return { bad: `Up to ${MAX_TEST_ADDRESSES} addresses` };
  return { ok };
}
