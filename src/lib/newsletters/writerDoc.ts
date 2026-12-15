// The writer's page and a post's email doc (docs/newsletter-v3-plan.md, The writer). The writer is one editable page:
// paragraphs and lists, headings, quotes, lines, pictures and buttons. A post is one section of blocks ending in the
// Footer. Opening a post turns its blocks into the page's HTML; saving reads the page back into blocks, keeping each
// block's id so its styles stay. Blocks the writer can't edit (a video, a product) sit on the page as locked cards
// and come back as they were. Widgets (docs/v4-kb.md), videos and HTML sit as cards whose props ride in data-props and
// are edited in a box; a widget's slots (a caption's words, a Show to's inside) are typed in place. Inline snippets
// are chips that save as {{snippet:<id>}}. No DOM here: the browser turns its page into WNodes, so this runs in tests the same way.

import { newEmailId, newSection, readBlock, type Block, type EmailDoc } from "../design/email/doc.ts";
import { NL_LABEL } from "../design/email/newsletterBlocks.ts";
import { widgetDef } from "../design/email/widgets.ts";
import { cleanHtml, escapeAttr, escapeText, safeHref } from "../design/email/html.ts";

export type WNode = { text: string } | { tag: string; attrs: Record<string, string>; children: WNode[] };
type WEl = Extract<WNode, { tag: string }>;

const HEADING_TOP = 2;
const HEADING_SUB = 3;
const ID_MAX = 24;
const FULL_WIDTH = 100;
const HTML_PREVIEW = 140;
/** Block types with no place on the writer's page, by the name their locked card shows. */
const LOCKED_LABEL: Partial<Record<Block["type"], string>> = {
  logo: "Logo",
  spacer: "Space",
  social: "Social links",
  product: "Product",
  event: "Event",
  meeting: "Meeting link",
  signature: "Signature",
};
const INLINE = new Set(["b", "strong", "i", "em", "u", "s", "a", "br", "span", "code", "font", "sub", "sup", "small", "mark"]);
const KEEP_INLINE = new Set(["b", "strong", "i", "em", "u", "s", "a", "br"]);

/** A doc the writer can open without losing its layout: every section one column, none from a component. */
export function canWrite(doc: EmailDoc): boolean {
  return doc.sections.every((s) => s.columns.length === 1 && !s.component);
}

const blocksOf = (doc: EmailDoc) => doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));

const dataAttrs = (o: Record<string, string | number | boolean | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== "" && v !== false)
    .map(([k, v]) => ` data-${k}="${escapeAttr(String(v))}"`)
    .join("");

// The first tag of a text block's HTML when it opens a paragraph or a list: "<p>" in "<p>Hi</p>"; nothing in "Hi <b>x</b>".
// https://regex101.com/?regex=%5E%3C(p%7Cul%7Col)%3E&testString=%3Cp%3EHi%3C%2Fp%3E
const OPENS_PART = /^<(p|ul|ol)>/;
// Where a text block's loose words end and its first paragraph or list starts: "<p>" in "Hi<p>x</p>"; nothing in "Hi".
// https://regex101.com/?regex=%3C(p%7Cul%7Col)%3E&testString=Hi%3Cp%3Ex%3C%2Fp%3E
const PART_START = /<(p|ul|ol)>/;
// Runs of white space: "a \n b" matches; "ab" doesn't. https://regex101.com/?regex=%5Cs%2B&testString=a%20%0A%20b
const SPACES = /\s+/g;
// Spaces and tabs inside one line: "a \t b" matches; "a\nb" doesn't. https://regex101.com/?regex=%5B%20%5Ct%5D%2B&testString=a%20%09%20b
const LINE_SPACES = /[ \t]+/g;
// A line break the cleaner writes: "<br>" matches; "<b>" doesn't. https://regex101.com/?regex=%3Cbr%3E&testString=a%3Cbr%3Eb
const BR = /<br>/g;
// Any tag: "<p>" and "</b>" match; "a < b" doesn't. https://regex101.com/?regex=%3C%5B%5E%3E%5D%2B%3E&testString=%3Cp%3Ea%3C%2Fp%3E
const TAG = /<[^>]+>/g;

function textHtml(id: string, html: string): string {
  const h = html.trim() || "<p></p>";
  if (OPENS_PART.test(h)) return h.replace(OPENS_PART, `<$1 data-id="${id}">`);
  const at = h.search(PART_START);
  const loose = at < 0 ? h : h.slice(0, at);
  return `<p data-id="${id}">${loose}</p>${at < 0 ? "" : h.slice(at)}`;
}

const multiline = (s: string) => escapeText(s).split("\n").join("<br>");

const headingTag = (level: number) => (level <= HEADING_TOP ? "h2" : "h3");
const keptLevel = (level: number) => (level === HEADING_TOP || level === HEADING_SUB ? "" : ` data-level="${level}"`);
/** A card's props as the page carries them: the block without its id and type. */
const propsOf = (b: Block) => {
  const { id: _id, type: _type, ...rest } = b as Block & Record<string, unknown>;
  return JSON.stringify(rest);
};
const widgetCard = (b: Of<"widget">) => {
  const def = widgetDef(b.kind);
  const inner = def ? def.writer(def.read(b.props)) : "";
  return `<div contenteditable="false" data-kind="widget" data-id="${b.id}" data-widget="${escapeAttr(b.kind)}" data-props="${escapeAttr(JSON.stringify(b.props))}"><span class="w-label">${escapeText(def?.label ?? "Block")}</span>${inner}</div>`;
};
const blockCard = (b: Of<"video"> | Of<"html">, inner: string) =>
  `<div contenteditable="false" data-kind="block" data-id="${b.id}" data-type="${b.type}" data-props="${escapeAttr(propsOf(b))}"><span class="w-label">${b.type === "video" ? "Video" : "HTML"}</span>${inner}</div>`;
const videoInner = (b: Of<"video">) =>
  b.thumb ? `<span class="w-video"><img src="${escapeAttr(b.thumb)}" alt="${escapeAttr(b.alt)}"><i aria-hidden="true"></i></span>` : `<p class="w-muted">${escapeText(b.url || "Add the video's address")}</p>`;

// An inline snippet's token in a text block, its id in group 1: "{{snippet:6f0c…}}" matches; "{{first_name}}" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7Bsnippet%3A(%5B0-9a-f-%5D%7B36%7D)%5C%7D%5C%7D&testString=%7B%7Bsnippet%3A6f0c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f%7D%7D
const SNIPPET_TOKEN = /\{\{snippet:([0-9a-f-]{36})\}\}/g;
// A snippet chip's id: a uuid matches; "x" doesn't. https://regex101.com/?regex=%5E%5B0-9a-f-%5D%7B36%7D%24&testString=6f0c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f
const SNIPPET_ID = /^[0-9a-f-]{36}$/;
/** The chip an inline snippet shows as; the writer puts each snippet's name in it once the list loads. */
export const snippetChip = (id: string, name = "Snippet") => `<span contenteditable="false" data-snippet="${id}">${escapeText(name)}</span>`;
const withChips = (html: string) => html.replace(SNIPPET_TOKEN, (_, id: string) => snippetChip(id));

const lockedCard = (b: Block) => `<div contenteditable="false" data-kind="locked" data-id="${b.id}"><span>${escapeText(LOCKED_LABEL[b.type] ?? b.type)}</span></div>`;

type Of<T extends Block["type"]> = Extract<Block, { type: T }>;
const BLOCK_HTML: { [T in Block["type"]]?: (b: Of<T>) => string } = {
  text: (b) => textHtml(b.id, withChips(b.html)),
  heading: (b) => `<${headingTag(b.level)} data-id="${b.id}"${keptLevel(b.level)}>${escapeText(b.text)}</${headingTag(b.level)}>`,
  quote: (b) => `<blockquote data-id="${b.id}"${dataAttrs({ cite: b.cite })}>${multiline(b.text)}</blockquote>`,
  list: (b) => {
    const tag = b.ordered ? "ol" : "ul";
    return `<${tag} data-id="${b.id}">${b.items.map((i) => `<li>${escapeText(i)}</li>`).join("")}</${tag}>`;
  },
  divider: (b) => `<hr data-id="${b.id}">`,
  image: (b) =>
    `<figure contenteditable="false" data-kind="image" data-id="${b.id}"${dataAttrs({ src: b.src, alt: b.alt, url: b.url, width: b.width, align: b.align })}>${b.src ? `<img src="${escapeAttr(b.src)}" alt="${escapeAttr(b.alt)}">` : ""}</figure>`,
  button: (b) => `<div contenteditable="false" data-kind="button" data-id="${b.id}"${dataAttrs({ label: b.label, url: b.url, align: b.align, full: b.full })}><span>${escapeText(b.label)}</span></div>`,
  footer: () => "",
  newsletter: (b) => carried(b, NL_LABEL[b.kind], b.title),
  product: (b) => carried(b, "Product", b.title),
  widget: widgetCard,
  video: (b) => blockCard(b, videoInner(b)),
  html: (b) => blockCard(b, `<p class="w-muted">${escapeText(b.html.replace(TAG, " ").replace(SPACES, " ").trim().slice(0, HTML_PREVIEW) || "Empty")}</p>`),
};

/**
 * A block the writer inserts but doesn't edit in place (a Sponsor, a Paywall line, a Product): a card that carries
 * the whole block, so one added on this page (with no copy in the doc it opened from) comes back on save.
 */
export const carried = (b: Block, label: string, title?: string) =>
  `<div contenteditable="false" data-kind="block" data-id="${b.id}" data-block="${escapeAttr(JSON.stringify(b))}"><span>${escapeText(title ? `${label}: ${title}` : label)}</span></div>`;

function blockHtml(b: Block): string {
  const make = BLOCK_HTML[b.type] as ((x: Block) => string) | undefined;
  return make ? make(b) : lockedCard(b);
}

/** One block as the writer's page shows it (a new card from the / menu, or a card after its edit box saves). */
export const blockToPage = blockHtml;

/** The writer's page for a doc. Its footer stays out of the page and comes back on save. */
export function docToPage(doc: EmailDoc): string {
  return blocksOf(doc).map(blockHtml).join("");
}

// Reading the page back ------------------------------------------------------------------------------------------------

const isEl = (n: WNode): n is WEl => "tag" in n;
const textOf = (n: WNode): string => (isEl(n) ? (n.tag === "br" ? "\n" : n.children.map(textOf).join("")) : n.text);
const flat = (s: string) => s.replace(SPACES, " ").trim();

function inline(n: WNode): string {
  if (!isEl(n)) return escapeText(n.text);
  const inner = n.children.map(inline).join("");
  if (n.tag === "br") return "<br>";
  const snip = n.attrs["data-snippet"];
  if (snip && SNIPPET_ID.test(snip)) return `{{snippet:${snip}}}`;
  if (!KEEP_INLINE.has(n.tag)) return inner;
  if (n.tag === "a") {
    const href = safeHref(n.attrs.href ?? "");
    return href ? `<a href="${escapeAttr(href)}">${inner}</a>` : inner;
  }
  return `<${n.tag}>${inner}</${n.tag}>`;
}

const listHtml = (n: WEl) => `<${n.tag}>${n.children.filter((c) => isEl(c) && c.tag === "li").map((c) => `<li>${(c as WEl).children.map(inline).join("")}</li>`).join("")}</${n.tag}>`;
const isBlank = (html: string) => !flat(html.replace(BR, " ").replace(TAG, ""));

type Run = { id: string; parts: string[] };
type Level = 1 | 2 | 3 | 4 | 5 | 6;

const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const TOP_LEVELS: Level[] = [1, 2];
const SUB_LEVELS: Level[] = [3, 4, 5, 6];
const parseProps = (raw: string | undefined): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(raw ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
const findSlots = (n: WNode): WEl[] => (isEl(n) ? (n.attrs["data-slot"] ? [n] : n.children.flatMap(findSlots)) : []);
/** A slot's words: plain text for a one-line slot (a p), rich HTML for a box (a div). */
function slotValue(n: WEl): string {
  if (n.tag === "p") return flat(textOf(n));
  const parts = n.children.map((c) => (isEl(c) && (c.tag === "ul" || c.tag === "ol") ? listHtml(c) : `<p>${isEl(c) && !INLINE.has(c.tag) ? c.children.map(inline).join("") : inline(c)}</p>`));
  return cleanHtml(parts.filter((h) => !isBlank(h)).join(""), "rich");
}

/**
 * A widget, video or HTML card read back: its props from data-props, its slots from the page. An HTML block stays
 * only when it was on the post already with this id, or `allowHtml` (an owner) says so.
 */
function cardBlock(n: WEl, id: string, old: Map<string, Block>, allowHtml: boolean): Block | null {
  const props = parseProps(n.attrs["data-props"]);
  if (n.attrs["data-kind"] === "widget") {
    const slots = Object.fromEntries(findSlots(n).map((el) => [el.attrs["data-slot"]!, slotValue(el)]));
    return readBlock({ id, type: "widget", kind: n.attrs["data-widget"] ?? "", props: { ...props, ...slots } }, new Set(), allowHtml);
  }
  const type = n.attrs["data-type"] === "html" ? "html" : "video";
  const was = old.get(n.attrs["data-id"] ?? "");
  return readBlock({ ...props, id, type }, new Set(), allowHtml || was?.type === "html");
}

/** h2 is a heading, h3 a smaller one; a level the page kept (an h1, an h4) stays when the tag still fits it. */
function headingLevel(tag: string, kept: number): Level {
  const top = tag === "h1" || tag === "h2";
  const allowed = top ? TOP_LEVELS : SUB_LEVELS;
  return allowed.find((l) => l === kept) ?? (top ? HEADING_TOP : HEADING_SUB);
}

/**
 * The blocks on the writer's page. `was` is the doc it opened from: locked cards come back from it by id. Ids stay
 * unless two parts claim one (a pasted copy), then the second gets a new one.
 */
export function pageToBlocks(nodes: WNode[], was: EmailDoc, opts: { allowHtml?: boolean } = {}): Block[] {
  const old = new Map(blocksOf(was).map((b) => [b.id, b]));
  const seen = new Set<string>();
  const out: Block[] = [];
  let run: Run | null = null;
  const claim = (raw: string | undefined) => {
    const id = raw && raw.length <= ID_MAX && !seen.has(raw) && raw !== "email" ? raw : newEmailId();
    seen.add(id);
    return id;
  };
  const endRun = () => {
    if (!run) return;
    const html = cleanHtml(run.parts.join(""), "rich");
    if (run.parts.length) out.push({ id: run.id, type: "text", html });
    run = null;
  };
  const addPart = (html: string, id?: string) => {
    if (isBlank(html)) return;
    if (!run) run = { id: claim(id), parts: [] };
    run.parts.push(html);
  };
  const looseInline: WNode[] = [];
  const flushLoose = () => {
    if (looseInline.length) addPart(`<p>${looseInline.map(inline).join("")}</p>`);
    looseInline.length = 0;
  };
  const visit = (n: WNode) => {
    if (!isEl(n) || INLINE.has(n.tag)) return void looseInline.push(n);
    flushLoose();
    const id = n.attrs["data-id"];
    const kind = n.attrs["data-kind"];
    if (kind === "image") {
      endRun();
      const src = n.attrs["data-src"] ?? "";
      const url = safeHref(n.attrs["data-url"] ?? "") ?? undefined;
      const width = Number(n.attrs["data-width"]) || undefined;
      const align = (["left", "center", "right"] as const).find((a) => a === n.attrs["data-align"]) ?? "center";
      if (src) out.push({ id: claim(id), type: "image", src, alt: n.attrs["data-alt"] ?? "", align, ...(url ? { url } : {}), ...(width ? { width } : {}) });
      return;
    }
    if (kind === "button") {
      endRun();
      const align = (["left", "center", "right"] as const).find((a) => a === n.attrs["data-align"]) ?? "left";
      out.push({ id: claim(id), type: "button", label: n.attrs["data-label"] ?? "", url: safeHref(n.attrs["data-url"] ?? "") ?? "", align, ...(n.attrs["data-full"] === "true" ? { full: true } : {}) });
      return;
    }
    if (kind === "block" && n.attrs["data-block"]) {
      // A newsletter block carried whole (204): its block as JSON.
      endRun();
      const read = (() => {
        try {
          return readBlock({ ...(JSON.parse(n.attrs["data-block"] ?? "") as object), id: claim(id) }, new Set(), false);
        } catch {
          return null;
        }
      })();
      if (read) out.push(read);
    } else if (kind === "widget" || kind === "block") {
      endRun();
      const b = cardBlock(n, claim(id), old, !!opts.allowHtml);
      if (b) out.push(b);
      return;
    }
    if (kind === "locked") {
      endRun();
      const b = id ? old.get(id) : undefined;
      if (b && !seen.has(b.id)) {
        seen.add(b.id);
        out.push(b);
      }
      return;
    }
    if (HEADINGS.has(n.tag)) {
      endRun();
      const text = flat(textOf(n));
      if (text) out.push({ id: claim(id), type: "heading", text, level: headingLevel(n.tag, Number(n.attrs["data-level"])) });
      return;
    }
    if (n.tag === "blockquote") {
      endRun();
      const text = textOf(n).split("\n").map((l) => l.replace(LINE_SPACES, " ").trim()).join("\n").trim();
      const cite = n.attrs["data-cite"];
      if (text) out.push({ id: claim(id), type: "quote", text, ...(cite ? { cite } : {}) });
      return;
    }
    if (n.tag === "hr") {
      endRun();
      out.push({ id: claim(id), type: "divider" });
      return;
    }
    if (n.tag === "ul" || n.tag === "ol") return addPart(listHtml(n), id);
    if (n.tag === "p" || n.tag === "li") return addPart(`<p>${n.children.map(inline).join("")}</p>`, id);
    // A div the browser made on Enter, a figure without a kind, anything else: its parts, or its words as a paragraph.
    const blocky = n.children.some((c) => isEl(c) && !INLINE.has(c.tag));
    if (blocky) return n.children.forEach(visit);
    addPart(`<p>${n.children.map(inline).join("")}</p>`, id);
  };
  nodes.forEach(visit);
  flushLoose();
  endRun();
  return out;
}

/** The doc to save: the page's blocks in one section, the footer last, and the doc's settings and styles kept. */
export function pageToDoc(nodes: WNode[], was: EmailDoc, preheader: string, opts: { allowHtml?: boolean } = {}): EmailDoc {
  const blocks = pageToBlocks(nodes, was, opts);
  const footer = blocksOf(was).find((b) => b.type === "footer") ?? { id: newEmailId(), type: "footer" as const };
  const first = was.sections[0];
  const section = first ? { ...first, columns: [{ ...first.columns[0]!, width: FULL_WIDTH, blocks: [...blocks, footer] }] } : newSection([...blocks, footer]);
  return { ...was, settings: { ...was.settings, preheader }, sections: [section] };
}

/** Words on the page, for the word count and reading time. */
export function pageWords(nodes: WNode[]): number {
  return nodes.map(spacedText).join(" ").split(SPACES).filter(Boolean).length;
}

// Line breaks between parts: "a\nb" matches; "ab" doesn't. https://regex101.com/?regex=%5Cn&testString=a%0Ab
const LINE_BREAKS = /\n/g;
const PARAGRAPH_TAGS = new Set(["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote"]);
/** The words of a part with a space between its paragraphs and list items, so "<li>a</li><li>b</li>" is two words. */
function spacedText(n: WNode): string {
  if (!isEl(n)) return n.text;
  const inner = n.children.map(spacedText).join("");
  return PARAGRAPH_TAGS.has(n.tag) || n.tag === "br" ? ` ${inner} ` : inner;
}

function paragraphs(n: WNode): number {
  if (!isEl(n)) return 0;
  if (PARAGRAPH_TAGS.has(n.tag) && flat(textOf(n))) return 1;
  return n.children.map(paragraphs).reduce((a, b) => a + b, 0);
}

/** The word count's detail: characters (without line breaks), words and paragraphs with words in them. */
export function pageStats(nodes: WNode[]): { characters: number; words: number; paragraphs: number } {
  const text = nodes.map(textOf).join("\n");
  return { characters: text.replace(LINE_BREAKS, "").length, words: pageWords(nodes), paragraphs: nodes.map(paragraphs).reduce((a, b) => a + b, 0) };
}
