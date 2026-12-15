// The Social post block's fill (docs/transactional-newsletter-v4-plan.md K1): a post's address on X, LinkedIn, Threads
// or Instagram gives the card its author, words and picture, read from the page's share tags (og:title,
// og:description, og:image). Only those four networks are fetched. Pure parsing here; the route does the fetch.

import { networkOf } from "../design/email/widgets.ts";

export type SocialCard = { url: string; network: string; author: string; text: string; image: string };

const MAX_AUTHOR = 120;
const MAX_TEXT = 1200;

// A meta tag, its whole text in group 0: '<meta property="og:title" content="A">' matches; "<p>" doesn't.
// https://regex101.com/?regex=%3Cmeta%5Cs%5B%5E%3E%5D*%3E&testString=%3Cmeta%20property%3D%22og%3Atitle%22%20content%3D%22A%22%3E
const META = /<meta\s[^>]*>/gi;
// One attribute of a tag, name in group 1, value in group 2 or 3: 'content="A"' matches; "content" alone doesn't.
// https://regex101.com/?regex=(%5B%5Cw%3A-%5D%2B)%5Cs*%3D%5Cs*(%3F%3A%22(%5B%5E%22%5D*)%22%7C%27(%5B%5E%27%5D*)%27)&testString=content%3D%22A%22
const ATTR = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
// The entities share tags use: "&amp;" and "&#39;" match; "&copy;" doesn't.
// https://regex101.com/?regex=%26(%3F%3Aamp%7Cquot%7C%2339%7C%23x27%7Clt%7Cgt)%3B&testString=a%20%26amp%3B%20b
const ENTITY = /&(?:amp|quot|#39|#x27|lt|gt);/g;
const ENTITIES: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&#39;": "'", "&#x27;": "'", "&lt;": "<", "&gt;": ">" };
// The " on X" or "| LinkedIn" after a name in a share title: " on X" matches; "Ada" doesn't.
// https://regex101.com/?regex=%5Cs*(%3F%3Aon%20(%3F%3AX%7CTwitter%7CThreads%7CInstagram)%7C%5B%7C%E2%80%A2%C2%B7-%5D%5Cs*(%3F%3ALinkedIn%7CThreads%7CInstagram)).*%24&testString=Ada%20on%20X
const NETWORK_TAIL = /\s*(?:on (?:X|Twitter|Threads|Instagram)|[|•·-]\s*(?:LinkedIn|Threads|Instagram)).*$/i;
// Quote marks around a post's words: '"Hello"' matches; "Hello" doesn't. https://regex101.com/?regex=%5E%5B%22%E2%80%9C%5D%7C%5B%22%E2%80%9D%5D%24&testString=%22Hello%22
const QUOTES = /^["“]|["”]$/g;

const decode = (v: string) => v.replace(ENTITY, (m) => ENTITIES[m] ?? m);

/** The page's share tags, by property or name. */
export function shareTags(html: string): Record<string, string> {
  const tags = [...html.matchAll(META)].map((m) => Object.fromEntries([...m[0].matchAll(ATTR)].map((a) => [a[1]!.toLowerCase(), a[2] ?? a[3] ?? ""])));
  return Object.fromEntries(
    tags
      .map((t) => [(t.property ?? t.name ?? "").toLowerCase(), decode(t.content ?? "")] as const)
      .filter(([k, v]) => k && v)
      .reverse(),
  );
}

/** The card for a post's page, or null when the address isn't one of the four networks. */
export function socialCard(url: string, html: string): SocialCard | null {
  const network = networkOf(url);
  if (!network) return null;
  const t = shareTags(html);
  const author = (t["og:title"] ?? t["twitter:title"] ?? "").replace(NETWORK_TAIL, "").trim().slice(0, MAX_AUTHOR);
  const text = (t["og:description"] ?? t["twitter:description"] ?? t.description ?? "").replace(QUOTES, "").trim().slice(0, MAX_TEXT);
  const pic = t["og:image"] ?? t["twitter:image"] ?? "";
  return { url, network, author, text, image: pic.startsWith("https://") ? pic : "" };
}
