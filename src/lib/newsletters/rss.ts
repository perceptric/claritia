// RSS to email (docs/transactional-newsletter-v4-plan.md K18, docs/v4-kf.md): reading a feed safely, parsing RSS 2.0
// and Atom without a library, and making a post's document from the feed's items. Runs on the worker (rss_check) and
// in tests. The template is a post written in the writer: a section with {{item.…}} repeats once per item; else a
// text block holding {{rss_items}} becomes the items; else the items go before the footer.

import { hostIsPrivate } from "../privateNet.ts";
import { cleanHtml, escapeText, safeHref } from "../design/email/html.ts";
import { newBlock, newEmailId, newSection, readEmailDoc, type Block, type EmailDoc, type Section } from "../design/email/doc.ts";

export type FeedItem = { guid: string | null; url: string | null; title: string; author: string | null; summary: string | null; content: string | null; categories: string[]; published_at: string | null };
export type Feed = { title: string | null; items: FeedItem[] };
/** An item as rss_take gives it back. */
export type TakenItem = { id: string; guid: string; url: string | null; title: string; author: string | null; summary: string | null; content: string | null; categories: string[]; published_at: string | null };
export type ItemField = "title" | "author" | "date" | "categories" | "summary" | "content" | "button";
export type FeedForPost = { id: string; name: string | null; newsletter: string; mode: "each" | "digest"; item_fields: ItemField[]; template: { subject: string | null; doc: unknown } | null };

const KB = 1024;
const FEED_MB = 3;
export const FEED_TIMEOUT_MS = 10_000;
export const FEED_MAX_BYTES = FEED_MB * KB * KB;
const MAX_REDIRECTS = 3;
const MAX_ITEMS = 100;
const SUMMARY_CHARS = 300;
const PREHEADER_CHARS = 150;
const SUBJECT_CHARS = 300;
const URL_CHARS = 2000;
const ERROR_CHARS = 200;
const NOT_MODIFIED = 304;
const REDIRECT_MIN = 300;
const REDIRECT_MAX = 399;
const HEX = 16;
const DEC = 10;
const MAX_CODE_POINT = 0x10ffff;
const WEB_PORTS = ["80", "443", "8080", "8443"];
const ITEM_HEADING = 2;
const DEFAULT_FIELDS: ItemField[] = ["title", "summary", "button"];

// Fetching ------------------------------------------------------------------------------------------------------------

export class FeedError extends Error {}

export type FetchOpts = { fetcher?: typeof fetch; isPrivate?: (host: string) => Promise<boolean>; timeoutMs?: number; maxBytes?: number };
export type Fetched = { status: "not_modified" } | { status: "ok"; body: string; etag: string | null; modified: string | null };

/** Whether an address may be fetched: http or https, a normal port, and a host that isn't local or private. */
export async function feedUrlProblem(raw: string, isPrivate: (host: string) => Promise<boolean> = hostIsPrivate): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "That isn't a web address.";
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "Use an http or https address.";
  if (u.username || u.password) return "Leave the sign-in out of the address.";
  if (u.port && !WEB_PORTS.includes(u.port)) return "Use a normal web port.";
  if (await isPrivate(u.hostname)) return "That address is on a private network.";
  return null;
}

type Hop = { url: string; hop: number; since: { etag?: string | null; modified?: string | null }; o: Required<Pick<FetchOpts, "fetcher" | "isPrivate" | "maxBytes">>; signal: AbortSignal };

async function fetchHop(h: Hop): Promise<Fetched> {
  if (h.hop > MAX_REDIRECTS) throw new FeedError("The feed redirects too many times.");
  const problem = await feedUrlProblem(h.url, h.o.isPrivate);
  if (problem) throw new FeedError(problem);
  const headers: Record<string, string> = { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5", "user-agent": "ClaritiaFeedReader/1.0" };
  if (h.hop === 0 && h.since.etag) headers["if-none-match"] = h.since.etag;
  if (h.hop === 0 && h.since.modified) headers["if-modified-since"] = h.since.modified;
  const res = await h.o.fetcher(h.url, { headers, redirect: "manual", signal: h.signal }).catch((e: Error) => {
    throw new FeedError(h.signal.aborted ? "The feed took too long to answer." : `The feed couldn't be reached (${e.message}).`.slice(0, ERROR_CHARS));
  });
  if (res.status === NOT_MODIFIED) return { status: "not_modified" };
  if (res.status >= REDIRECT_MIN && res.status <= REDIRECT_MAX) {
    const loc = res.headers.get("location");
    if (!loc) throw new FeedError("The feed moved without saying where.");
    return fetchHop({ ...h, url: new URL(loc, h.url).toString(), hop: h.hop + 1 });
  }
  if (!res.ok) throw new FeedError(`The feed answered ${res.status}.`);
  if (Number(res.headers.get("content-length") ?? "0") > h.o.maxBytes) throw new FeedError("The feed is too big.");
  const body = await readCapped(res, h.o.maxBytes, h.signal);
  return { status: "ok", body, etag: res.headers.get("etag"), modified: res.headers.get("last-modified") };
}

/**
 * Read a feed with If-None-Match and If-Modified-Since: at most 10 seconds and 3 MB, redirects followed only to
 * public addresses (each checked), never a private or local one. Throws FeedError with a short reason.
 */
export async function fetchFeed(url: string, since: { etag?: string | null; modified?: string | null }, o: FetchOpts = {}): Promise<Fetched> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? FEED_TIMEOUT_MS);
  try {
    return await fetchHop({ url, hop: 0, since, o: { fetcher: o.fetcher ?? fetch, isPrivate: o.isPrivate ?? hostIsPrivate, maxBytes: o.maxBytes ?? FEED_MAX_BYTES }, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readParts(reader: ReadableStreamDefaultReader<Uint8Array>, max: number, parts: Uint8Array[], size: number): Promise<Uint8Array[]> {
  const { done, value } = await reader.read();
  if (done) return parts;
  if (size + value.byteLength > max) throw new FeedError("The feed is too big.");
  return readParts(reader, max, [...parts, value], size + value.byteLength);
}

async function readCapped(res: Response, max: number, signal: AbortSignal): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  try {
    return new TextDecoder().decode(Buffer.concat(await readParts(reader, max, [], 0)));
  } catch (e) {
    if (e instanceof FeedError) throw e;
    throw new FeedError(signal.aborted ? "The feed took too long to answer." : "The feed stopped halfway.");
  } finally {
    reader.releaseLock();
  }
}

// Parsing -------------------------------------------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const HEX_DIGITS_AT = 2;
const codePoint = (e: string) => (e[1] === "x" || e[1] === "X" ? parseInt(e.slice(HEX_DIGITS_AT), HEX) : parseInt(e.slice(1), DEC));
// An entity: "&amp;", "&#39;", "&#x27;" match; "& x" and "&;" don't.
// https://regex101.com/?regex=%26%28%23x%5B0-9a-f%5D%7B1%2C6%7D%7C%23%5Cd%7B1%2C7%7D%7C%5Ba-z%5D%7B2%2C6%7D%29%3B&flags=gi&testString=%26amp%3B%0A%26%2339%3B%0A%26%23x27%3B%0A%26%20x%0A%26%3B
const ENTITY = /&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6});/gi;
export function decodeEntities(s: string): string {
  return s.replace(ENTITY, (m, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
    const code = codePoint(e);
    return Number.isFinite(code) && code > 0 && code <= MAX_CODE_POINT ? String.fromCodePoint(code) : "";
  });
}

// A tag's whole text in CDATA: "<![CDATA[<b>Hi</b>]]>" matches; "a <![CDATA[b]]>" doesn't.
// https://regex101.com/?regex=%5E%5Cs%2A%3C%21%5C%5BCDATA%5C%5B%28%5B%5Cs%5CS%5D%2A%3F%29%5C%5D%5C%5D%3E%5Cs%2A%24&flags=&testString=%3C%21%5BCDATA%5B%3Cb%3EHi%3C%2Fb%3E%5D%5D%3E%0Aa%20%3C%21%5BCDATA%5Bb%5D%5D%3E
const ONLY_CDATA = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/;
// Any CDATA part: "x <![CDATA[y]]>" matches "<![CDATA[y]]>"; "<![CDATA[" alone doesn't.
// https://regex101.com/?regex=%3C%21%5C%5BCDATA%5C%5B%28%5B%5Cs%5CS%5D%2A%3F%29%5C%5D%5C%5D%3E&flags=g&testString=x%20%3C%21%5BCDATA%5By%5D%5D%3E%0A%3C%21%5BCDATA%5By%5D%5D%3E%0A%3C%21%5BCDATA%5B
const CDATA = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
/** A tag's text: CDATA kept as written, anything else decoded. */
function textOf(inner: string): string {
  const cdata = ONLY_CDATA.exec(inner);
  if (cdata) return cdata[1]!.trim();
  return decodeEntities(inner.replace(CDATA, "$1")).trim();
}

// A name's ":" and "." escaped for a pattern: "content:encoded" becomes "content\:encoded"; "title" stays.
// https://regex101.com/?regex=%5B%3A.%5D&flags=g&testString=%3A%0A.%0Acontent%3Aencoded%0Acontent%5C%3Aencoded%0Atitle
const NAME_CHARS = /[:.]/g;
const esc = (name: string) => name.replace(NAME_CHARS, (c) => `\\${c}`);
function tags(xml: string, name: string): { attrs: string; inner: string }[] {
  // <name attrs>inner</name> or <name attrs/>: for "item", "<item>a</item>" and "<item/>" match; "<items>" doesn't.
  const re = new RegExp(`<${esc(name)}(\\s[^>]*)?(?:/>|>([\\s\\S]*?)</${esc(name)}\\s*>)`, "gi");
  return [...xml.matchAll(re)].map((m) => ({ attrs: m[1] ?? "", inner: m[2] ?? "" }));
}
const first = (xml: string, ...names: string[]) =>
  names
    .map((n) => tags(xml, n)[0])
    .map((t) => (t ? textOf(t.inner) : ""))
    .find(Boolean) ?? null;
const attr = (attrs: string, name: string) => {
  // name="value" or name='value': for href, ' href="https://a.b"' matches; ' hreflang="en"' doesn't.
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(attrs);
  return m ? decodeEntities(m[2] ?? m[3] ?? "") : null;
};
const isoDate = (raw: string | null) => {
  const t = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
// A web address: "https://a.b/x" and "http://a.b" match; "ftp://a.b" and "/x" don't.
// https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F&flags=i&testString=https%3A%2F%2Fa.b%2Fx%0Ahttp%3A%2F%2Fa.b%0Aftp%3A%2F%2Fa.b%0A%2Fx
const HTTP = /^https?:\/\//i;
const httpUrl = (raw: string | null) => (raw && HTTP.test(raw.trim()) ? raw.trim().slice(0, URL_CHARS) : null);

// Script and style with what's inside: "<script>x()</script>" matches; "<b>x</b>" doesn't.
// https://regex101.com/?regex=%3C%28script%7Cstyle%29%5B%5Cs%5CS%5D%2A%3F%3C%5C%2F%5C1%3E&flags=gi&testString=%3Cscript%3Ex%28%29%3C%2Fscript%3E%0A%3Cb%3Ex%3C%2Fb%3E
const SCRIPTS = /<(script|style)[\s\S]*?<\/\1>/gi;
// Any tag: "<p>", "</a>" and "<br/>" match; "a < b" doesn't.
// https://regex101.com/?regex=%3C%5B%5E%3E%5D%2A%3E&flags=g&testString=%3Cp%3E%0A%3C%2Fa%3E%0A%3Cbr%2F%3E%0Aa%20%3C%20b
const TAG = /<[^>]*>/g;
// Runs of white space: "a \n b" matches " \n "; "ab" doesn't.
// https://regex101.com/?regex=%5Cs%2B&flags=g&testString=a%20%5Cn%20b%0A%20%5Cn%20%0Aab
const SPACES = /\s+/g;
// A last part-word before cutting: "Hello wor" matches " wor"; "Hello" doesn't.
// https://regex101.com/?regex=%5Cs%2B%5CS%2A%24&flags=&testString=Hello%20wor%0A%20wor%0AHello
const LAST_WORD = /\s+\S*$/;
/** Plain text from HTML, for a summary. */
export function plainText(html: string): string {
  return decodeEntities(html.replace(SCRIPTS, " ").replace(TAG, " "))
    .replace(SPACES, " ")
    .trim();
}
const shorten = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(LAST_WORD, "")}…`);
const summaryOf = (...html: (string | null)[]) => {
  const h = html.find(Boolean);
  return h ? shorten(plainText(h), SUMMARY_CHARS) : null;
};

// Comments: "<!-- x -->" matches; "<!- x ->" doesn't.
// https://regex101.com/?regex=%3C%21--%5B%5Cs%5CS%5D%2A%3F--%3E&flags=g&testString=%3C%21--%20x%20--%3E%0A%3C%21-%20x%20-%3E
const COMMENTS = /<!--[\s\S]*?-->/g;
// An Atom feed's root: "<feed xmlns=…>" and "<feed>" match; "<feedback>" doesn't.
// https://regex101.com/?regex=%3Cfeed%5B%5Cs%3E%5D&flags=i&testString=%3Cfeed%20xmlns%3D%E2%80%A6%3E%0A%3Cfeed%3E%0A%3Cfeedback%3E
const ATOM_ROOT = /<feed[\s>]/i;
// An RSS root: "<rss version=…>", "<rdf:RDF>" and "<channel>" match; "<rsstext>" doesn't.
// https://regex101.com/?regex=%3C%28rss%7Crdf%3ARDF%7Cchannel%29%5B%5Cs%3E%5D&flags=i&testString=%3Crss%20version%3D%E2%80%A6%3E%0A%3Crdf%3ARDF%3E%0A%3Cchannel%3E%0A%3Crsstext%3E
const RSS_ROOT = /<(rss|rdf:RDF|channel)[\s>]/i;
// Where the first entry starts: "<entry>" and "<entry xml:lang=…>" match; "<entryway>" doesn't.
// https://regex101.com/?regex=%3Centry%5B%5Cs%3E%5D&flags=i&testString=%3Centry%3E%0A%3Centry%20xml%3Alang%3D%E2%80%A6%3E%0A%3Centryway%3E
const ENTRY_START = /<entry[\s>]/i;
// Where the first item starts: "<item>" matches; "<items>" doesn't.
// https://regex101.com/?regex=%3Citem%5B%5Cs%3E%5D&flags=i&testString=%3Citem%3E%0A%3Citems%3E
const ITEM_START = /<item[\s>]/i;

function atomItem(inner: string): FeedItem {
  const links = tags(inner, "link");
  const alt = links.find((l) => !attr(l.attrs, "rel") || attr(l.attrs, "rel") === "alternate") ?? links[0];
  const content = first(inner, "content");
  const summary = first(inner, "summary");
  return {
    guid: first(inner, "id"),
    url: httpUrl(alt ? attr(alt.attrs, "href") : null),
    title: plainText(first(inner, "title") ?? ""),
    author: first(tags(inner, "author")[0]?.inner ?? "", "name"),
    summary: summaryOf(summary, content),
    content: content ?? summary,
    categories: tags(inner, "category")
      .map((c) => attr(c.attrs, "term") ?? textOf(c.inner))
      .filter((c): c is string => !!c),
    published_at: isoDate(first(inner, "published", "updated")),
  };
}

function rssItem(inner: string): FeedItem {
  const description = first(inner, "description");
  const encoded = first(inner, "content:encoded");
  const permalink = tags(inner, "guid").some((g) => attr(g.attrs, "isPermaLink") !== "false");
  return {
    guid: first(inner, "guid"),
    url: httpUrl(first(inner, "link")) ?? (permalink ? httpUrl(first(inner, "guid")) : null),
    title: plainText(first(inner, "title") ?? ""),
    author: first(inner, "dc:creator", "author"),
    summary: summaryOf(description, encoded),
    content: encoded ?? description,
    categories: tags(inner, "category")
      .map((c) => textOf(c.inner))
      .filter(Boolean),
    published_at: isoDate(first(inner, "pubDate", "dc:date")),
  };
}

/** RSS 2.0 (and 0.9x, RDF) or Atom. Null when it's neither. */
export function parseFeed(xml: string): Feed | null {
  const body = xml.replace(COMMENTS, "");
  const atom = ATOM_ROOT.test(body) && !RSS_ROOT.test(body);
  if (atom) {
    const head = body.split(ENTRY_START)[0] ?? "";
    return { title: first(head, "title"), items: tags(body, "entry").slice(0, MAX_ITEMS).map(({ inner }) => atomItem(inner)) };
  }
  if (!RSS_ROOT.test(body)) return null;
  const channel = tags(body, "channel")[0]?.inner ?? body;
  const head = channel.split(ITEM_START)[0] ?? "";
  return { title: first(head, "title"), items: tags(body, "item").slice(0, MAX_ITEMS).map(({ inner }) => rssItem(inner)) };
}

// Making the post ----------------------------------------------------------------------------------------------------

const dateWords = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

/** An item's value for a placeholder, as plain text (content is HTML and handled apart). */
const VALUES: Record<string, (it: TakenItem) => string> = {
  title: (it) => it.title,
  author: (it) => it.author ?? "",
  date: (it) => dateWords(it.published_at),
  categories: (it) => it.categories.join(", "),
  url: (it) => it.url ?? "",
  summary: (it) => it.summary ?? "",
  content: (it) => plainText(it.content ?? ""),
};
const itemValue = (it: TakenItem, key: string) => VALUES[key]?.(it) ?? "";

// A placeholder: "{{item.title}}" and "{{ item.url }}" match; "{{title}}" and "{{item.}}" don't.
// https://regex101.com/?regex=%5C%7B%5C%7B%5Cs%2Aitem%5C.%28%5Ba-z%5D%2B%29%5Cs%2A%5C%7D%5C%7D&flags=g&testString=%7B%7Bitem.title%7D%7D%0A%7B%7B%20item.url%20%7D%7D%0A%7B%7Btitle%7D%7D%0A%7B%7Bitem.%7D%7D
const PLACEHOLDER = /\{\{\s*item\.([a-z]+)\s*\}\}/g;
// Any placeholder in a value: "Read {{item.title}}" matches; "{{rss_items}}" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7B%5Cs%2Aitem%5C.&flags=&testString=Read%20%7B%7Bitem.title%7D%7D%0A%7B%7Brss_items%7D%7D
const HAS_PLACEHOLDER = /\{\{\s*item\./;
// The marker for where items go: "{{rss_items}}" and "{{ rss_items }}" match; "{{rss}}" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7B%5Cs%2Arss_items%5Cs%2A%5C%7D%5C%7D&flags=&testString=%7B%7Brss_items%7D%7D%0A%7B%7B%20rss_items%20%7D%7D%0A%7B%7Brss%7D%7D
const ITEMS_MARK = /\{\{\s*rss_items\s*\}\}/;
/** Fill {{item.…}} in rich text: values escaped, content cleaned to the writer's rich text. */
export function fillHtml(html: string, it: TakenItem): string {
  return html.replace(PLACEHOLDER, (_m, k: string) => {
    if (k === "content") return cleanHtml(it.content ?? "");
    if (k === "url") return escapeText(safeHref(it.url ?? "") ?? "");
    return escapeText(itemValue(it, k));
  });
}
/** Fill {{item.…}} in plain text (a heading, a button's label). */
export const fillText = (s: string, it: TakenItem) => s.replace(PLACEHOLDER, (_m, k: string) => itemValue(it, k));

const LINK_KEYS = new Set(["url", "src"]);
function fillValue(k: string, v: string, it: TakenItem): string {
  if (k === "html") return fillHtml(v, it);
  if (LINK_KEYS.has(k)) return HAS_PLACEHOLDER.test(v) ? (safeHref(fillText(v, it)) ?? "") : v;
  return fillText(v, it);
}
function fillBlock(b: Block, it: TakenItem): Block {
  const filled = Object.entries(b).map(([k, v]) => [k, typeof v === "string" && k !== "id" && k !== "type" ? fillValue(k, v, it) : v]);
  return { ...Object.fromEntries(filled), id: newEmailId() } as Block;
}
const hasItemTag = (b: Block) => Object.values(b).some((v) => typeof v === "string" && HAS_PLACEHOLDER.test(v));

/** The blocks for one item, from the feed's chosen parts. */
export function itemBlocks(it: TakenItem, fields: ItemField[]): Block[] {
  const on = new Set(fields);
  const href = safeHref(it.url ?? "");
  const meta = [on.has("author") ? it.author : null, on.has("date") ? dateWords(it.published_at) : null, on.has("categories") && it.categories.length ? it.categories.join(", ") : null].filter(Boolean) as string[];
  const showContent = on.has("content") && !!it.content;
  const parts: (Block | null)[] = [
    on.has("title") && it.title ? { id: newEmailId(), type: "heading", text: it.title.slice(0, SUBJECT_CHARS), level: ITEM_HEADING } : null,
    meta.length ? { id: newEmailId(), type: "text", html: `<p>${escapeText(meta.join(" · "))}</p>` } : null,
    showContent ? { id: newEmailId(), type: "text", html: cleanHtml(it.content!) || `<p>${escapeText(plainText(it.content!))}</p>` } : null,
    !showContent && on.has("summary") && it.summary ? { id: newEmailId(), type: "text", html: `<p>${escapeText(it.summary)}</p>` } : null,
    on.has("button") && href ? { id: newEmailId(), type: "button", label: "Read more", url: href, align: "left" } : null,
  ];
  return parts.filter((b): b is Block => !!b);
}

const withDividers = (groups: Block[][]): Block[] => groups.flatMap((g, i) => (i ? [{ id: newEmailId(), type: "divider" } as Block, ...g] : g));

/** Items in place of the first {{rss_items}} block, else in a section before the footer. */
function placeItems(sections: Section[], blocks: Block[]): Section[] {
  const at = sections.flatMap((s, si) => s.columns.flatMap((c, ci) => c.blocks.map((b, bi) => ({ si, ci, bi, b })))).find((x) => x.b.type === "text" && ITEMS_MARK.test(x.b.html));
  if (at) return sections.map((s, si) => (si !== at.si ? s : { ...s, columns: s.columns.map((c, ci) => (ci !== at.ci ? c : { ...c, blocks: [...c.blocks.slice(0, at.bi), ...blocks, ...c.blocks.slice(at.bi + 1)] })) }));
  const foot = sections.findIndex((s) => s.columns.some((c) => c.blocks.some((b) => b.type === "footer")));
  const end = foot >= 0 ? foot : sections.length;
  return [...sections.slice(0, end), newSection(blocks), ...sections.slice(end)];
}

/** A section with {{item.…}} repeated once per item. */
function repeatSection(sections: Section[], repeat: number, items: TakenItem[]): Section[] {
  const sec = sections[repeat]!;
  const copies = items.map((it) => ({ ...sec, id: newEmailId(), component: undefined, columns: sec.columns.map((c) => ({ ...c, id: newEmailId(), blocks: c.blocks.map((b) => fillBlock(b, it)) })) }));
  return [...sections.slice(0, repeat), ...copies, ...sections.slice(repeat + 1)];
}

function postSections(tpl: EmailDoc | null, items: TakenItem[], fields: ItemField[]): Section[] {
  const generated = () => withDividers(items.map((it) => itemBlocks(it, fields)));
  if (!tpl) return [newSection(generated()), newSection([newBlock("footer")])];
  const repeat = tpl.sections.findIndex((s) => s.columns.some((c) => c.blocks.some(hasItemTag)));
  return repeat >= 0 ? repeatSection(tpl.sections, repeat, items) : placeItems(tpl.sections, generated());
}

function postSubject(feed: FeedForPost, items: TakenItem[]): string {
  const one = items[0]!;
  const named = feed.template?.subject?.trim();
  const digest = `${feed.name || feed.newsletter}: ${items.length === 1 ? one.title : `${items.length} new posts`}`;
  const subjects: Record<"named" | "each" | "digest", () => string> = { named: () => fillText(named ?? "", one), each: () => one.title, digest: () => digest };
  return subjects[named ? "named" : feed.mode]().trim().slice(0, SUBJECT_CHARS) || "New post";
}

/**
 * A post for one group of items (one item in each-post mode, all of them in a digest), in the writer's document, with
 * its title. Throws when there are no items.
 */
export function buildRssPost(feed: FeedForPost, items: TakenItem[]): { subject: string; doc: EmailDoc } {
  if (!items.length) throw new Error("No items");
  const fields = feed.item_fields.length ? feed.item_fields : DEFAULT_FIELDS;
  const tpl = feed.template?.doc ? readEmailDoc(feed.template.doc, { allowHtml: true }) : null;
  const doc = readEmailDoc({ ...(tpl ?? readEmailDoc({})), sections: postSections(tpl, items, fields) }, { allowHtml: true });
  if (!doc.settings.preheader && items[0]!.summary) doc.settings.preheader = shorten(items[0]!.summary, PREHEADER_CHARS);
  return { subject: postSubject(feed, items), doc };
}
