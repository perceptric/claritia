// Typing in place on the canvas (docs/email-canvas-b3.md): which blocks type and how, the words a block shows while
// it's typed in (merge tags as written), the block change from what was typed, and the paste rules (rich HTML cut to
// the Text block's allow list, plain text as paragraphs, Markdown as inline formatting or as new blocks). Pure; no DOM.

import { cleanHtml, escapeText, safeHref } from "./html.ts";
import { EMAIL_LIMITS, type Block } from "./doc.ts";

export type TypeMode = "line" | "rich" | "items" | "lines";
type Typable = Extract<Block, { type: "heading" | "text" | "button" | "meeting" | "list" | "quote" }>;

/** How a block types: one plain line, rich text, one item per line, or plain lines. Null when it doesn't type. */
export function typeMode(b: Block): TypeMode | null {
  switch (b.type) {
    case "heading":
    case "button":
    case "meeting":
      return "line";
    case "text":
      return "rich";
    case "list":
      return "items";
    case "quote":
      return "lines";
    default:
      return null;
  }
}
export const typable = (b: Block): b is Typable => typeMode(b) !== null;

/** The part a block's words sit in, for its class (`c<id>-<part>`). */
export const typePart = (b: Typable): "heading" | "text" | "button" | "list" | "quote" => (b.type === "meeting" ? "button" : b.type);

/** The HTML put into the part when typing starts: the words as written (merge tags as {{first_name}}). */
export function typeSource(b: Typable): string {
  switch (b.type) {
    case "heading":
      return escapeText(b.text);
    case "button":
    case "meeting":
      return escapeText(b.label);
    case "text":
      return b.html || "<p><br></p>";
    case "list":
      return (b.items.length ? b.items : [""]).map((i) => `<li style="margin:0 0 6px">${escapeText(i) || "<br>"}</li>`).join("");
    case "quote":
      return escapeText(b.text).replace(/\n/g, "<br>") || "<br>";
  }
}

/** What the browser wrote, as the Text block keeps it: div lines as paragraphs, strike as s, then the allow list. */
export function cleanTyped(html: string): string {
  let h = html
    .replace(/<div(\s[^>]*)?>/gi, "<p>")
    .replace(/<\/div>/gi, "</p>")
    .replace(/<(\/?)(strike|del)(\s[^>]*)?>/gi, "<$1s>")
    .replace(/<(\/?)strong(\s[^>]*)?>/gi, "<$1b>")
    .replace(/<(\/?)em(\s[^>]*)?>/gi, "<$1i>")
    .replace(/&nbsp;/g, " ");
  h = cleanHtml(h, "rich")
    .replace(/<span>([\s\S]*?)<\/span>/g, "$1")
    .replace(/<p>\s*(<br>)?\s*<\/p>/g, "<p><br></p>");
  // Words loose at the top level go into a paragraph, and empty paragraphs at the ends go.
  if (h && !/^<(p|ul|ol)>/.test(h)) h = h.replace(/^([\s\S]*?)(?=<(p|ul|ol)>|$)/, (m) => (m.trim() ? `<p>${m}</p>` : ""));
  h = h.replace(/^(<p><br><\/p>)+/, "").replace(/(<p><br><\/p>)+$/, "");
  return h;
}

// One tag, its slash, name and attributes in groups 1 to 3: '<b class="x">' and "</p>" match; "a < b" doesn't.
// https://regex101.com/?regex=%3C(%5C%2F%3F)(%5Ba-z%5D%5Ba-z0-9%5D*)%5Cb(%5B%5E%3C%3E%5D*)%3E&testString=%3Cb%20class%3D%22x%22%3E
const TAG = /<(\/?)([a-z][a-z0-9]*)\b([^<>]*)>/gi;
// A style that makes words bold: "font-weight:700" and "font-weight: bold" match; "font-weight:400" doesn't.
// https://regex101.com/?regex=font-weight%3A%5Cs*(%3F%3Abold%7C%5B6-9%5D00)&testString=font-weight%3A700
const BOLD = /font-weight:\s*(?:bold|[6-9]00)/i;
// One that makes a bold tag plain, as around everything Google Docs copies: "font-weight:normal" matches; "font-weight:700" doesn't.
// https://regex101.com/?regex=font-weight%3A%5Cs*(%3F%3Anormal%7C%5B1-5%5D00)&testString=font-weight%3Anormal
const PLAIN = /font-weight:\s*(?:normal|[1-5]00)/i;
// "font-style:italic" matches; "font-style:normal" doesn't. https://regex101.com/?regex=font-style%3A%5Cs*italic&testString=font-style%3Aitalic
const ITALIC = /font-style:\s*italic/i;
// Line breaks right after a paragraph or list, as Google Docs puts between them: "</p><br>" matches; "a<br>" doesn't.
// https://regex101.com/?regex=(%3C%5C%2F(%3F%3Ap%7Cul%7Col)%3E)(%3F%3A%5Cs*%3Cbr%3E)%2B&testString=%3C%2Fp%3E%3Cbr%3E
const LOOSE_BREAKS = /(<\/(?:p|ul|ol)>)(?:\s*<br>)+/g;
const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const BLOCKS = new Set([...HEADINGS, "p", "div", "blockquote", "section", "article", "ul", "ol", "table"]);

/**
 * What another app or a web page copied, as the Text block keeps it. Google Docs and Word write bold and italic as
 * styles, so those become tags; a heading becomes a bold paragraph, and a table a line per row.
 */
export function cleanPasted(html: string): string {
  // Each open tag, and what closes it here.
  const open: { tag: string; close: string }[] = [];
  const inside = (...tags: string[]) => open.some((o) => tags.includes(o.tag));
  const body = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(style|script|head)\b[\s\S]*?<\/\1\s*>/gi, "");
  const start = (tag: string, attrs: string, rest: string): [string, string] => {
    if (tag === "tr") return ["<p>", "</p>"];
    if (tag === "td" || tag === "th") return ["", " "];
    if (BLOCKS.has(tag) && tag !== "ul" && tag !== "ol" && tag !== "table") {
      // Inside a list item or table cell its words stay on that line; around other blocks only those count.
      if (inside("li", "td", "th")) return ["", " "];
      for (const [, slash, name] of rest.matchAll(TAG)) {
        if (!BLOCKS.has(name!.toLowerCase())) continue;
        if (!slash) return ["", ""];
        break;
      }
      return HEADINGS.has(tag) ? ["<p><b>", "</b></p>"] : ["<p>", "</p>"];
    }
    if (tag === "b" || tag === "strong") return PLAIN.test(attrs) ? ["", ""] : ["<b>", "</b>"];
    if (tag === "span") {
      const marks = [...(BOLD.test(attrs) && !open.some((o) => o.close.includes("</b>")) ? ["b"] : []), ...(ITALIC.test(attrs) ? ["i"] : [])];
      return [marks.map((m) => `<${m}>`).join(""), marks.reverse().map((m) => `</${m}>`).join("")];
    }
    return [`<${tag}${attrs}>`, `</${tag}>`];
  };
  const out = body.replace(TAG, (_m, slash: string, name: string, attrs: string, at: number) => {
    const tag = name.toLowerCase();
    if (tag === "br" || tag === "img" || tag === "hr" || tag === "meta" || tag === "col") return tag === "br" ? "<br>" : "";
    if (!slash) {
      const [first, close] = start(tag, attrs, body.slice(at + _m.length));
      open.push({ tag, close });
      return first;
    }
    const i = open.map((o) => o.tag).lastIndexOf(tag);
    return i < 0 ? "" : open.splice(i).reverse().map((o) => o.close).join("");
  });
  return cleanTyped(out).replace(LOOSE_BREAKS, "$1").replace(/ {2,}/g, " ").replace(/\s+<\/(p|li)>/g, "</$1>");
}

const oneLine = (t: string) => t.replace(/\s+/g, " ").trim();

/** The block change from what was typed: `html` is the part's HTML, `text` its words with line breaks. */
export function typedPatch(b: Typable, typed: { html: string; text: string; items?: string[] }): Partial<Block> {
  switch (b.type) {
    case "heading":
      return { text: oneLine(typed.text) } as Partial<Block>;
    case "button":
    case "meeting":
      return { label: oneLine(typed.text) } as Partial<Block>;
    case "text":
      return { html: cleanTyped(typed.html) } as Partial<Block>;
    case "list": {
      const items = (typed.items ?? typed.text.split("\n")).map(oneLine).filter(Boolean);
      return { items: items.length ? items : [""] } as Partial<Block>;
    }
    case "quote":
      return { text: typed.text.replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() } as Partial<Block>;
  }
}

// Paste -------------------------------------------------------------------------------------------------------------

/** Plain text as paragraphs: a blank line starts one, a single line break stays a break. */
export function plainToRich(text: string): string {
  return text
    .replace(/\r/g, "")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeText(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

// The bullet or number before a list line: "- one", "• one" and "2. one" match; "one" doesn't.
// https://regex101.com/?regex=%5E%5Cs*(%3F%3A%5B-*%2B%E2%80%A2%5D%7C%5Cd%2B%5B.)%5D)%5Cs%2B&testString=-%20one
const BULLET = /^\s*(?:[-*+•]|\d+[.)])\s+/;
/** Pasted lines as list items, without their bullets or numbers. */
export const itemLines = (text: string): string[] => text.split("\n").map((l) => oneLine(l.replace(BULLET, ""))).filter(Boolean);

/** Rich text as pieces that each fit a Text block, cut between paragraphs and lists. */
export function textPieces(html: string, max = EMAIL_LIMITS.text): string[] {
  const out: string[] = [];
  for (const part of html.split(/(?<=<\/(?:p|ul|ol)>)/)) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + part.length <= max) out[out.length - 1] = last + part;
    else out.push(part);
  }
  return out.filter(Boolean);
}

/** Markdown's inline marks as the Text block's HTML: bold, italic, strike and links (unsafe links stay words). */
export function inlineMarkdown(text: string): string {
  let h = escapeText(text);
  h = h.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t: string, url: string) => {
    const href = safeHref(url.replace(/&amp;/g, "&"));
    return href ? `<a href="${href.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${t}</a>` : t;
  });
  h = h.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/__([^_]+)__/g, "<b>$1</b>");
  h = h.replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\*)/g, "$1<i>$2</i>").replace(/(^|[^_\w])_([^_\s][^_]*)_(?!_)/g, "$1<i>$2</i>");
  h = h.replace(/~~([^~]+)~~/g, "<s>$1</s>");
  return h;
}

export type PasteBlock = { type: "heading"; text: string; level: 1 | 2 | 3 | 4 | 5 | 6 } | { type: "list"; items: string[]; ordered: boolean } | { type: "text"; html: string };

const HEAD = /^(#{1,6})\s+(.+)$/;
const ITEM = /^\s*(?:[-*+]|(\d+)[.)])\s+(.+)$/;
const INLINE = /\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\[[^\]]+\]\([^)\s]+\)|(^|\s)\*[^*\s][^*]*\*(\s|$)/;

/** Whether plain text reads as Markdown: a heading or list line, or inline marks. */
export function looksLikeMarkdown(text: string): boolean {
  const lines = text.replace(/\r/g, "").split("\n");
  return lines.some((l) => HEAD.test(l) || ITEM.test(l)) || INLINE.test(text);
}

/** Markdown as blocks: headings, lists (bulleted or numbered) and runs of paragraphs. Strips the marks it reads. */
export function markdownBlocks(text: string): PasteBlock[] {
  const out: PasteBlock[] = [];
  let para: string[] = [];
  let list: { items: string[]; ordered: boolean } | null = null;
  const flushPara = () => {
    const ps = para.join("\n").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    for (const html of textPieces(ps.map((p) => `<p>${inlineMarkdown(p).replace(/\n/g, "<br>")}</p>`).join(""))) out.push({ type: "text", html });
    para = [];
  };
  const flushList = () => {
    if (list?.items.length) out.push({ type: "list", items: list.items, ordered: list.ordered });
    list = null;
  };
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const h = HEAD.exec(raw);
    const it = ITEM.exec(raw);
    if (h) {
      flushPara();
      flushList();
      out.push({ type: "heading", text: stripMarks(h[2]!), level: Math.min(6, h[1]!.length) as 1 | 2 | 3 | 4 | 5 | 6 });
    } else if (it) {
      flushPara();
      const ordered = !!it[1];
      if (list && (list.ordered !== ordered || list.items.length >= EMAIL_LIMITS.items)) flushList();
      list ??= { items: [], ordered };
      list.items.push(stripMarks(it[2]!));
    } else {
      flushList();
      para.push(raw);
    }
  }
  flushPara();
  flushList();
  return out;
}

/** Words without Markdown's marks (lists and headings keep plain words). */
export function stripMarks(t: string): string {
  return t
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, "$1$2")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, "$1$2")
    .trim();
}

/**
 * What a Markdown paste does in a text block: one paragraph of inline marks goes in at the caret (`inline`); anything
 * with a heading or list becomes blocks after this one (`blocks`).
 */
export function markdownPaste(text: string): { inline: string } | { blocks: PasteBlock[] } {
  const blocks = markdownBlocks(text);
  if (blocks.length === 1 && blocks[0]!.type === "text") {
    const one = blocks[0].html.replace(/^<p>([\s\S]*)<\/p>$/, "$1");
    if (!one.includes("<p>")) return { inline: one };
  }
  return { blocks };
}
