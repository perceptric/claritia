// Paste cleanup in the writer (docs/transactional-newsletter-v4-plan.md K1): HTML pasted from Google Docs, Notion and
// Word keeps its headings, lists, links and bold and drops everything else. Each tool marks these its own way:
// Google Docs wraps the paste in <b style="font-weight:normal"> and marks bold and italic with styled spans; Word
// writes headings and lists as <p class="MsoHeading1"> and <p class="MsoListParagraph"> with a typed bullet in a
// mso-list:Ignore span. This turns all of that into plain tags, and pictures into the writer's picture parts, before
// the writer's own reader (writerDoc.ts pageToBlocks) takes it. Pure, over WNodes, so it runs in tests.

import type { WNode } from "./writerDoc.ts";

type WEl = Extract<WNode, { tag: string }>;

/** The attributes the paste reader keeps from the clipboard. */
export const PASTE_ATTRS = new Set(["href", "src", "alt", "style", "class"]);

// A bold weight in a style: "font-weight:700" and "font-weight: bold" match; "font-weight:400" doesn't.
// https://regex101.com/?regex=font-weight%3A%5Cs*(bold%7C%5B6-9%5D00)&testString=font-weight%3A700
const BOLD_STYLE = /font-weight:\s*(bold|[6-9]00)/i;
// A plain weight in a style: "font-weight:normal" and "font-weight:400" match; "font-weight:700" doesn't.
// https://regex101.com/?regex=font-weight%3A%5Cs*(normal%7C%5B1-5%5D00)&testString=font-weight%3Anormal
const NORMAL_STYLE = /font-weight:\s*(normal|[1-5]00)/i;
// Italic in a style: "font-style:italic" matches; "font-style:normal" doesn't. https://regex101.com/?regex=font-style%3A%5Cs*italic&testString=font-style%3Aitalic
const ITALIC_STYLE = /font-style:\s*italic/i;
// Word's typed bullet or number in a list: "mso-list:Ignore" matches; "mso-list:l0 level1" doesn't.
// https://regex101.com/?regex=mso-list%3A%5Cs*Ignore&testString=mso-list%3AIgnore
const MSO_IGNORE = /mso-list:\s*Ignore/i;
// Word's heading and title classes, the level in group 1: "MsoHeading2" matches with 2, "MsoTitle" with none; "MsoNormal" doesn't.
// https://regex101.com/?regex=%5CbMso(%3F%3AHeading(%5Cd)%7CTitle%7CSubtitle)%5Cb&testString=MsoHeading2
const MSO_HEADING = /\bMso(?:Heading(\d)|Title|Subtitle)\b/;
// Word's list paragraph class: "MsoListParagraphCxSpFirst" matches; "MsoNormal" doesn't.
// https://regex101.com/?regex=%5CbMsoListParagraph&testString=MsoListParagraphCxSpFirst
const MSO_LIST = /\bMsoListParagraph/;
// A numbered list in Word, from its typed number: "1." and "a)" match; "•" doesn't. https://regex101.com/?regex=%5E%5Cs*(%5Cd%2B%7C%5Ba-z%5D)%5B.)%5D&testString=1.
const NUMBERED = /^\s*(\d+|[a-z])[.)]/i;
// A picture's address the writer can keep or upload: "https://a.io/x.png" and "data:image/png;base64,…" match; "file:///C:/x.png" doesn't.
// https://regex101.com/?regex=%5E(https%3A%5C%2F%5C%2F%7Cdata%3Aimage%5C%2F(png%7Cjpe%3Fg%7Cgif%7Cwebp)%3B)&testString=https%3A%2F%2Fa.io%2Fx.png
const PICTURE_SRC = /^(https:\/\/|data:image\/(png|jpe?g|gif|webp);)/i;

const isEl = (n: WNode): n is WEl => "tag" in n;
const el = (tag: string, children: WNode[], attrs: Record<string, string> = {}): WEl => ({ tag, attrs, children });
const textOf = (n: WNode): string => (isEl(n) ? n.children.map(textOf).join("") : n.text);
const isFigure = (n: WNode) => isEl(n) && n.tag === "figure";
const DROP = new Set(["style", "script", "meta", "title", "head", "xml", "o:p", "colgroup"]);
const HEADING_TOP = 2;

/** Word's heading level for a paragraph's class, or 0. */
function wordHeading(cls: string): number {
  const m = MSO_HEADING.exec(cls);
  if (!m) return 0;
  return m[1] && Number(m[1]) > HEADING_TOP ? HEADING_TOP + 1 : HEADING_TOP;
}

const pictureOf = (n: WEl): WNode[] => {
  const src = n.attrs.src ?? "";
  return PICTURE_SRC.test(src) ? [el("figure", [], { "data-kind": "image", "data-src": src, "data-alt": n.attrs.alt ?? "", "data-align": "center" })] : [];
};

/** One node made plain: its styles turned into tags, Word's parts into the writer's, clutter left out. */
function clean(n: WNode): WNode[] {
  if (!isEl(n)) return [n];
  const style = n.attrs.style ?? "";
  const cls = n.attrs.class ?? "";
  if (DROP.has(n.tag) || MSO_IGNORE.test(style)) return [];
  if (n.tag === "img") return pictureOf(n);
  const kids = n.children.flatMap(clean);
  // Google Docs' wrapper around the whole paste: a <b> that says it isn't bold.
  if ((n.tag === "b" || n.tag === "strong") && NORMAL_STYLE.test(style)) return kids;
  const level = n.tag === "p" ? wordHeading(cls) : 0;
  if (level) return [el(`h${level}`, kids)];
  if (n.tag === "p" && MSO_LIST.test(cls)) return [el("li", kids, { "data-ordered": NUMBERED.test(textOf(listMarker(n))) ? "1" : "" })];
  const bold = n.tag === "span" && BOLD_STYLE.test(style) ? [el("b", kids)] : kids;
  const styled = n.tag === "span" && ITALIC_STYLE.test(style) ? [el("i", bold)] : bold;
  if (n.tag === "span") return styled;
  const href = n.attrs.href;
  // A picture inside a paragraph comes out after it, as its own part.
  const figures = kids.filter(isFigure);
  const rest = figures.length ? kids.filter((k) => !isFigure(k)) : kids;
  return [el(n.tag, rest, href ? { href } : {}), ...figures];
}

/** Word's typed bullet or number in a list paragraph (the span it marks mso-list:Ignore). */
function listMarker(n: WEl): WNode {
  const hit = n.children.find((c) => isEl(c) && (MSO_IGNORE.test(c.attrs.style ?? "") || listMarkerIn(c)));
  return hit ?? { text: "" };
}
const listMarkerIn = (n: WEl): boolean => n.children.some((c) => isEl(c) && (MSO_IGNORE.test(c.attrs.style ?? "") || listMarkerIn(c)));

/** Loose list items (from Word) gathered into lists, the kind set by the first item's mark. */
function gatherLists(nodes: WNode[]): WNode[] {
  return nodes.reduce<WNode[]>((out, n) => {
    if (!isEl(n) || n.tag !== "li" || !("data-ordered" in n.attrs)) return [...out, isEl(n) ? { ...n, children: gatherLists(n.children) } : n];
    const last = out[out.length - 1];
    const item = el("li", n.children);
    const tag = n.attrs["data-ordered"] ? "ol" : "ul";
    if (last && isEl(last) && last.attrs["data-word"] === "1" && last.tag === tag) return [...out.slice(0, -1), { ...last, children: [...last.children, item] }];
    return [...out, el(tag, [item], { "data-word": "1" })];
  }, []);
}

/** Pasted nodes made plain for the writer. */
export function cleanPasteNodes(nodes: WNode[]): WNode[] {
  return gatherLists(nodes.flatMap(clean));
}

/** Pictures on the page whose address is outside Claritia's storage, to upload: data: addresses and other hosts. */
export function outsidePictures(srcs: string[], storageBase: string): string[] {
  return [...new Set(srcs.filter((s) => PICTURE_SRC.test(s) && !(storageBase && s.startsWith(storageBase))))];
}
