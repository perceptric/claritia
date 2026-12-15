import { test } from "node:test";
import assert from "node:assert/strict";
import { readEmailDoc, type Block, type EmailDoc } from "../src/lib/design/email/doc.ts";
import { canWrite, carried, docToPage, pageToBlocks, pageToDoc, pageWords, type WNode } from "../src/lib/newsletters/writerDoc.ts";

// The writer (docs/newsletter-v3-plan.md): a post opens as one page and saves back as blocks with the same ids, so
// nothing a writer didn't touch changes; blocks the page can't edit come back as they were.

const VOID = new Set(["br", "hr", "img"]);
// A tag or a run of words in well-formed HTML: "<p a="1">" and "hi" match; nothing else is in the page's HTML.
// https://regex101.com/?regex=%3C(%5C%2F%3F)(%5Ba-z0-9%5D%2B)(%5B%5E%3E%5D*)%3E%7C(%5B%5E%3C%5D%2B)&testString=%3Cp%20a%3D%221%22%3Ehi%3C%2Fp%3E
const TOKEN = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/g;
// One attribute: data-id="x" matches; a bare word doesn't. https://regex101.com/?regex=(%5B%5Cw-%5D%2B)%3D%22(%5B%5E%22%5D*)%22&testString=data-id%3D%22x%22
const ATTR = /([\w-]+)="([^"]*)"/g;
const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&amp;": "&" };
// One of the four entities the page writes: "&amp;" matches; "&nbsp;" doesn't. https://regex101.com/?regex=%26(lt%7Cgt%7Cquot%7Camp)%3B&testString=a%20%26amp%3B%20b
const ENTITY = /&(lt|gt|quot|amp);/g;
const unescape = (s: string) => s.replace(ENTITY, (m) => ENTITIES[m]!);

type El = Extract<WNode, { tag: string }>;

/** The page's HTML as the browser would hand it over: a small parser, enough for what docToPage writes. */
function parse(html: string): WNode[] {
  const root: El = { tag: "root", attrs: {}, children: [] };
  [...html.matchAll(TOKEN)].reduce<El[]>((stack, m) => {
    const top = stack[stack.length - 1]!;
    if (m[4] !== undefined) {
      top.children.push({ text: unescape(m[4]) });
      return stack;
    }
    if (m[1]) return stack.slice(0, -1);
    const attrs = Object.fromEntries([...m[3]!.matchAll(ATTR)].map((a) => [a[1]!, unescape(a[2]!)]));
    const node: El = { tag: m[2]!, attrs, children: [] };
    top.children.push(node);
    return VOID.has(node.tag) ? stack : [...stack, node];
  }, [root]);
  return root.children;
}

const el = (tag: string, attrs: Record<string, string> = {}, ...children: (WNode | string)[]): WNode => ({ tag, attrs, children: children.map((c) => (typeof c === "string" ? { text: c } : c)) });

const FULL = 100;
const HALF = 50;
const IMAGE_WIDTH = 480;
const SMALL_HEADING = 4;
const TWO = 2;
const doc = (blocks: unknown[]): EmailDoc => readEmailDoc({ v: 1, sections: [{ id: "s1", columns: [{ id: "c1", width: FULL, blocks }] }] });

const POST = doc([
  { id: "h1", type: "heading", text: "Why we moved", level: TWO },
  { id: "t1", type: "text", html: "<p>First <b>bold</b> line.</p><ul><li>One</li></ul>" },
  { id: "q1", type: "quote", text: "Line one\nLine two", cite: "Ana" },
  { id: "d1", type: "divider" },
  { id: "i1", type: "image", src: "https://cdn.example.com/a.png", alt: "A view", align: "center", width: IMAGE_WIDTH },
  { id: "b1", type: "button", label: "Read more", url: "https://example.com", align: "left" },
  { id: "v1", type: "video", url: "https://youtube.com/watch?v=1", thumb: "https://cdn.example.com/t.png", alt: "Watch" },
  { id: "h3", type: "heading", text: "Small", level: SMALL_HEADING },
  { id: "f1", type: "footer", text: "Thanks" },
]);

test("a post opens and saves back unchanged", () => {
  const saved = pageToDoc(parse(docToPage(POST)), POST, POST.settings.preheader);
  assert.deepEqual(saved.sections[0]!.columns[0]!.blocks, POST.sections[0]!.columns[0]!.blocks);
  assert.equal(saved.sections[0]!.id, "s1");
});

test("the footer stays off the page and comes back last", () => {
  const page = docToPage(POST);
  assert.equal(page.includes("Thanks"), false);
  const blocks = pageToDoc(parse(page), POST, "").sections[0]!.columns[0]!.blocks;
  assert.equal(blocks[blocks.length - 1]!.type, "footer");
});

test("a doc without a footer gets one", () => {
  const plain = doc([{ id: "t1", type: "text", html: "<p>Hi</p>" }]);
  const blocks = pageToDoc(parse(docToPage(plain)), plain, "").sections[0]!.columns[0]!.blocks;
  assert.deepEqual(blocks.map((b) => b.type), ["text", "footer"]);
});

test("what the browser makes on Enter reads as paragraphs, and empty lines drop", () => {
  const was = doc([]);
  const blocks = pageToBlocks([el("div", {}, "One"), el("div", {}, el("br")), el("p", {}, "Two ", el("i", {}, "three")), { text: "loose" }], was);
  assert.equal(blocks.length, 1);
  assert.equal((blocks[0] as Extract<Block, { type: "text" }>).html, "<p>One</p><p>Two <i>three</i></p><p>loose</p>");
});

test("unsafe links and unknown tags drop, their words stay", () => {
  const blocks = pageToBlocks([el("p", {}, el("a", { href: "javascript:alert(1)" }, "click"), " ", el("font", { color: "red" }, "red"), " ", el("a", { href: "https://ok.com" }, "ok"))], doc([]));
  assert.equal((blocks[0] as Extract<Block, { type: "text" }>).html, '<p>click red <a href="https://ok.com">ok</a></p>');
});

test("a pasted copy of a part gets its own id", () => {
  const blocks = pageToBlocks([el("h2", { "data-id": "h1" }, "A"), el("h2", { "data-id": "h1" }, "B")], doc([]));
  assert.equal(blocks.length, TWO);
  assert.notEqual(blocks[0]!.id, blocks[1]!.id);
  assert.equal(blocks[0]!.id, "h1");
});

test("a locked card comes back once, and only from the doc it opened", () => {
  const nodes = [el("div", { "data-kind": "locked", "data-id": "v1" }), el("div", { "data-kind": "locked", "data-id": "v1" }), el("div", { "data-kind": "locked", "data-id": "nope" })];
  const blocks = pageToBlocks(nodes, POST);
  assert.deepEqual(blocks.map((b) => b.type), ["video"]);
});

test("headings: h2 and h3, kept levels stay only when the tag still fits", () => {
  const blocks = pageToBlocks([el("h2", { "data-level": "1" }, "a"), el("h3", { "data-level": "1" }, "b"), el("h1", {}, "c"), el("h4", {}, "d")], doc([]));
  const LEVELS = [1, 3, 2, 3];
  assert.deepEqual(blocks.map((b) => (b as Extract<Block, { type: "heading" }>).level), LEVELS);
});

test("a doc laid out in columns or from a component stays on the canvas", () => {
  assert.equal(canWrite(POST), true);
  const cols = readEmailDoc({ v: 1, sections: [{ id: "s1", columns: [{ id: "a", width: HALF, blocks: [] }, { id: "b", width: HALF, blocks: [] }] }] });
  assert.equal(canWrite(cols), false);
});

test("words are counted across the page", () => {
  const WORDS = 5;
  assert.equal(pageWords([el("h2", {}, "Two words"), el("p", {}, "and ", el("b", {}, "three"), " more")]), WORDS);
});

test("a writer block (204: Sponsor, Paywall line, Referral, Recommendations, Product) opens as a card and saves back whole", () => {
  const withNl = doc([
    { id: "t1", type: "text", html: "<p>Hi</p>" },
    { id: "n1", type: "newsletter", kind: "sponsor", title: "Acme", text: "Tools", url: "https://acme.example.com", button: "Try it", sponsor: "1a2b3c4d-0000-4000-8000-000000000001" },
  ]);
  const page = docToPage(withNl);
  assert.ok(page.includes('data-kind="block"'));
  const saved = pageToDoc(parse(page), withNl, "").sections[0]!.columns[0]!.blocks;
  assert.deepEqual(saved.slice(0, TWO), withNl.sections[0]!.columns[0]!.blocks.slice(0, TWO));
  // A card the Add menu put on the page comes in as a new block with its own id.
  const added = readEmailDoc({ sections: [{ id: "x", columns: [{ id: "y", blocks: [{ id: "new1", type: "newsletter", kind: "paywall", title: "Keep reading", url: "https://x.test/up", button: "Upgrade" }] }] }] }).sections[0]!.columns[0]!.blocks[0]!;
  const fresh = pageToBlocks(parse(`<p>Hi</p>${carried(added, "Paywall line", "Keep reading")}`), doc([{ id: "t1", type: "text", html: "<p>Hi</p>" }]));
  const line = fresh.find((b) => b.type === "newsletter") as { kind?: string; title?: string } | undefined;
  assert.equal(line?.kind, "paywall");
  assert.equal(line?.title, "Keep reading");
  // A broken card is dropped, never saved as something else.
  const broken = pageToBlocks(parse('<p>Hi</p><div contenteditable="false" data-kind="block" data-id="z" data-block="{nope"><span>x</span></div>'), doc([]));
  assert.ok(broken.every((b) => b.type !== "newsletter"));
});
