// Newsletters v4 stage K-B (docs/transactional-newsletter-v4-plan.md K1-K3, docs/v4-kb.md): the snippet language (each
// form and each error), the / menu's search, each new block both ways through the writer's page and the email doc
// (and on to the email and the web page), paste cleanup, the countdown picture, the social card, title ideas and the
// post templates.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyConditions, compileEmail } from "../src/lib/design/email/compile.ts";
import { newWidget, readEmailDoc, type Block, type EmailDoc } from "../src/lib/design/email/doc.ts";
import { WIDGETS, condWords, countdownAt, networkOf, youtubeId } from "../src/lib/design/email/widgets.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { renderMessage, READER_POLL, type Claimed } from "../src/lib/email/render.ts";
import { readToken } from "../src/lib/email/track.ts";
import { COUNTDOWN_FRAMES, clockWords, countdownGif } from "../src/lib/emails/countdownGif.ts";
import { expandBlockSnippets, fillInlineSnippets, fillValues, markReaderVars, needsReaderVars, parseSnippet, renderSnippet, SNIPPET_ERRORS, snippetIds, type SnippetRow } from "../src/lib/emails/snippets.ts";
import { DEFAULT_TOKENS } from "../src/lib/forms/brand.ts";
import { matchRank, menuItems, menuSearch } from "../src/lib/newsletters/blockMenu.ts";
import { cleanPasteNodes, outsidePictures } from "../src/lib/newsletters/paste.ts";
import { socialCard } from "../src/lib/newsletters/socialCard.ts";
import { abTitles, readSubjects } from "../src/lib/newsletters/subjects.ts";
import { STARTERS, starterDoc, templateDoc } from "../src/lib/newsletters/templates.ts";
import { postWebHtml, videoPlayer, webBlocksHtml } from "../src/lib/newsletters/webBlocks.ts";
import { blockToPage, docToPage, pageStats, pageToBlocks, type WNode } from "../src/lib/newsletters/writerDoc.ts";

const FULL = 100;
const TWO = 2;
const THREE = 3;
const FIVE = 5;
const SIX = 6;
const SECOND = 1000;
const HOUR_S = 3600;
const DAY_S = 86_400;
const GIF_HEADER = 6;
const STARTER_COUNT = 12;
const SNIP_ID = "6f0c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const MESSAGE = "3b1d3e5f-2b3c-4d5e-9f0a-1b2c3d4e5f61";
const OTHER_ID = "7a1d3e5f-2b3c-4d5e-9f0a-1b2c3d4e5f60";
const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
const FOUR = 4;
const YEAR = 2030;
const EXT = 0x21;
const GCE = 0xf9;
const GCE_SIZE = 4;
const TRAILER = 0x3b;
const DEC = 11;
const LAST_DAY = 31;
const sys = () => readSystem({}, DEFAULT_TOKENS);
const doc = (blocks: unknown[]): EmailDoc => readEmailDoc({ v: 1, sections: [{ id: "s1", columns: [{ id: "c1", width: FULL, blocks }] }] }, { allowHtml: true });
const blocksOf = (d: EmailDoc) => d.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));
const build = (d: EmailDoc, preview = false) => compileEmail(sys(), d, { tokens: DEFAULT_TOKENS, base: "https://app.test", preview });

// The page's HTML as the browser hands it over, through a DOM-free reader: enough for what docToPage writes.
type El = Extract<WNode, { tag: string }>;
const VOID = new Set(["br", "hr", "img", "input"]);
const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&amp;": "&", "&#39;": "'" };
// A tag or a run of words: "<p a=\"1\">" and "hi" match. https://regex101.com/?regex=%3C(%5C%2F%3F)(%5Ba-z0-9%5D%2B)(%5B%5E%3E%5D*)%3E%7C(%5B%5E%3C%5D%2B)&testString=%3Cp%20a%3D%221%22%3Ehi
const TOKEN = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/g;
// One attribute: data-id="x" matches; a bare word doesn't. https://regex101.com/?regex=(%5B%5Cw-%5D%2B)%3D%22(%5B%5E%22%5D*)%22&testString=data-id%3D%22x%22
const ATTR = /([\w-]+)="([^"]*)"/g;
// The entities the page writes: "&amp;" matches; "&nbsp;" doesn't. https://regex101.com/?regex=%26(lt%7Cgt%7Cquot%7Camp%7C%2339)%3B&testString=a%20%26amp%3B
const ENTITY = /&(lt|gt|quot|amp|#39);/g;
const unescape = (s: string) => s.replace(ENTITY, (m) => ENTITIES[m]!);
function parse(html: string): WNode[] {
  const root: El = { tag: "root", attrs: {}, children: [] };
  [...html.matchAll(TOKEN)].reduce<El[]>(
    (stack, m) => {
      const top = stack[stack.length - 1]!;
      if (m[4] !== undefined) {
        top.children.push({ text: unescape(m[4]) });
        return stack;
      }
      if (m[1]) return stack.slice(0, -1);
      const node: El = { tag: m[2]!, attrs: Object.fromEntries([...m[3]!.matchAll(ATTR)].map((a) => [a[1]!, unescape(a[2]!)])), children: [] };
      top.children.push(node);
      return VOID.has(node.tag) ? stack : [...stack, node];
    },
    [root],
  );
  return root.children;
}
const el = (tag: string, attrs: Record<string, string> = {}, ...children: (WNode | string)[]): WNode => ({ tag, attrs, children: children.map((c) => (typeof c === "string" ? { text: c } : c)) });
const roundTrip = (d: EmailDoc) => pageToBlocks(parse(docToPage(d)), d, { allowHtml: true });

// The snippet language ---------------------------------------------------------------------------------------------

test("snippets: each form reads and renders for a reader", () => {
  const ada = { first_name: "Ada", email: "ada@example.com", plan: "paid", tags: "vip,early", "field.color": "green" };
  const none = { email: "x@example.com", plan: "free", tags: "" };
  const cases: [string, Record<string, string>, string][] = [
    ["Plain words", ada, "Plain words"],
    ['Hi {{first_name | "there"}}!', ada, "Hi Ada!"],
    ['Hi {{first_name | "there"}}!', none, "Hi there!"],
    ["Hi {{ first_name | 'friend' }}", none, "Hi friend"],
    ["{{email}}", ada, "ada@example.com"],
    ["{{first_name}}", none, ""],
    ["{{subscriber.color}}", ada, "green"],
    ["{{color}}", ada, "green"],
    ['{% if subscriber.plan == "paid" %}Thanks{% endif %}', ada, "Thanks"],
    ['{% if plan == "paid" %}Thanks{% endif %}', none, ""],
    ['{% if plan != "paid" %}Upgrade{% else %}Thanks{% endif %}', none, "Upgrade"],
    ['{% if plan != "paid" %}Upgrade{% else %}Thanks{% endif %}', ada, "Thanks"],
    ['{% if tags contains "vip" %}VIP{% endif %}', ada, "VIP"],
    ['{% if tags contains "vi" %}VIP{% endif %}', ada, ""],
    ['{% unless tags contains "vip" %}Join{% endunless %}', none, "Join"],
    ['{% unless tags contains "vip" %}Join{% else %}Hi VIP{% endunless %}', ada, "Hi VIP"],
    ["{% if first_name %}Hi {{first_name}}{% else %}Hello{% endif %}", none, "Hello"],
    ['{% if color == "green" %}G{% endif %}', ada, "G"],
    ['{% if plan == "paid" %}{% if tags contains "early" %}Early{% endif %}{% endif %}', ada, "Early"],
  ];
  cases.forEach(([text, vars, want]) => {
    const p = parseSnippet(text);
    assert.ok(p.ok, `${text} reads`);
    assert.equal(renderSnippet(p.ok ? p.nodes : [], vars), want, text);
  });
});

test("snippets: each error has its own message", () => {
  const cases: [string, string][] = [
    ["x".repeat(SNIPPET_ERRORS.long.length * FULL * FULL), SNIPPET_ERRORS.long],
    ["Hi {{first_name", SNIPPET_ERRORS.openVal],
    ["{% if plan", SNIPPET_ERRORS.openTag],
    ["Hi }} there", SNIPPET_ERRORS.strayClose],
    ["{{ }}", SNIPPET_ERRORS.emptyVal],
    ["{{first name}}", SNIPPET_ERRORS.badName("first name")],
    ["{{first_name | upcase}}", SNIPPET_ERRORS.filter],
    ['{{first_name | "a" | "b"}}', SNIPPET_ERRORS.filter],
    ["{% for x in y %}{% endfor %}", SNIPPET_ERRORS.unknownTag("for")],
    ['{% if plan == "paid" and tags contains "a" %}x{% endif %}', SNIPPET_ERRORS.andOr],
    ["{% if plan == paid %}x{% endif %}", SNIPPET_ERRORS.quotes],
    ['{% if plan > "1" %}x{% endif %}', SNIPPET_ERRORS.badTest],
    ["{% else %}", SNIPPET_ERRORS.elseAlone],
    ['{% if plan == "paid" %}a{% else %}b{% else %}c{% endif %}', SNIPPET_ERRORS.twoElse],
    ["{% endif %}", SNIPPET_ERRORS.endAlone],
    ['{% if plan == "paid" %}x{% endunless %}', SNIPPET_ERRORS.endMismatch],
    ['{% if plan == "paid" %}x', SNIPPET_ERRORS.notClosed],
    ['{% if plan %}{% if plan %}{% if plan %}{% if plan %}{% if plan %}{% if plan %}x{% endif %}{% endif %}{% endif %}{% endif %}{% endif %}{% endif %}', SNIPPET_ERRORS.deep],
    ["{% if %}x{% endif %}", SNIPPET_ERRORS.noTest],
  ];
  cases.forEach(([text, want]) => {
    const p = parseSnippet(text);
    assert.equal(p.ok, false, text.slice(0, FULL));
    assert.equal(p.ok ? "" : p.error, want, text.slice(0, FULL));
  });
});

test("snippets: an inline snippet becomes markers the send fills per reader, escaped in HTML", () => {
  const rows = new Map<string, SnippetRow>([[SNIP_ID, { id: SNIP_ID, name: "Greeting", kind: "inline", doc: null, text: 'Hi {{first_name | "there"}}{% if plan == "paid" %}, thanks{% endif %}' }]]);
  const out = fillInlineSnippets(`<p>{{snippet:${SNIP_ID}}}.</p>`, rows, true);
  assert.ok("body" in out);
  const body = "body" in out ? out.body : "";
  assert.ok(needsReaderVars(body));
  const ada = fillValues(applyConditions(body, { first_name: "<Ada>", plan: "paid" }), { first_name: "<Ada>", plan: "paid" }, true);
  assert.equal(ada, "<p>Hi &lt;Ada&gt;, thanks.</p>");
  const anon = fillValues(applyConditions(body, { plan: "free" }), { plan: "free" }, true);
  assert.equal(anon, "<p>Hi there.</p>");
  assert.deepEqual(fillInlineSnippets(`{{snippet:${OTHER_ID}}}`, rows, true), { error: "The snippet was deleted or archived. Take it out or restore it." });
  const broken = new Map<string, SnippetRow>([[SNIP_ID, { id: SNIP_ID, name: "Bad", kind: "inline", doc: null, text: "{{x" }]]);
  assert.deepEqual(fillInlineSnippets(`{{snippet:${SNIP_ID}}}`, broken, false), { error: `The snippet "Bad": ${SNIPPET_ERRORS.openVal}` });
  assert.ok(markReaderVars(`<html><head></head><body>${body}</body></html>`).includes("<!--clr-vars--></head>"), "the send is told to load the reader's values");
  assert.equal(markReaderVars("<html><head></head><body>x</body></html>").includes("clr-vars"), false, "only when it needs them");
});

test("snippets: a block snippet fills in its blocks with new ids; a missing one stops the build", () => {
  const rows = new Map<string, SnippetRow>([[SNIP_ID, { id: SNIP_ID, name: "Sign-off", kind: "block", doc: { blocks: [{ id: "a1", type: "text", html: "<p>Bye</p>" }, { id: "a2", type: "html", html: "<b>x</b>" }] }, text: null }]]);
  const d = doc([{ id: "t1", type: "text", html: "<p>Hi</p>" }, { id: "w1", type: "widget", kind: "snippet", props: { snippetId: SNIP_ID, name: "Sign-off" } }]);
  assert.deepEqual(snippetIds(d), [SNIP_ID]);
  const out = expandBlockSnippets(d, rows);
  assert.ok("doc" in out);
  const blocks = "doc" in out ? blocksOf(out.doc) : [];
  assert.deepEqual(blocks.map((b) => b.type), ["text", "text"], "HTML blocks never come in through a snippet");
  assert.notEqual(blocks[1]!.id, "a1");
  assert.deepEqual(expandBlockSnippets(d, new Map()), { error: 'The snippet "Sign-off" was deleted or archived. Take it out or restore it.' });
  const empty = doc([{ id: "w1", type: "widget", kind: "snippet", props: {} }]);
  assert.deepEqual(expandBlockSnippets(empty, rows), { error: "A Snippet block has no snippet picked." });
});

// The / menu ---------------------------------------------------------------------------------------------------------

test("the / menu: every block is in it, search finds by name first, then by word", () => {
  const all = menuItems();
  const kinds = Object.values(WIDGETS).filter((w) => w.kind !== "snippet" && !w.hidden).map((w) => `w:${w.kind}`);
  kinds.forEach((k) => assert.ok(all.some((i) => i.id === k), k));
  assert.ok(all.some((i) => i.id === "snippet"));
  assert.equal(menuSearch(all, "", true).length, all.length);
  assert.equal(menuSearch(all, "po", true)[0]!.label, "Poll");
  assert.equal(menuSearch(all, "head", true)[0]!.label, "Heading");
  assert.equal(menuSearch(all, "heading", true)[1]!.label, "Small heading", "a word inside the name comes after the name's start");
  assert.equal(menuSearch(all, "youtube", true)[0]!.label, "Video", "keywords find too");
  assert.equal(menuSearch(all, "TIMER", true)[0]!.label, "Countdown", "case doesn't matter");
  assert.deepEqual(menuSearch(all, "zzz", true), []);
  assert.equal(menuSearch(all, "html", false).length, 0, "HTML is for owners");
  assert.equal(menuSearch(all, "html", true)[0]!.label, "HTML");
  const poll = all.find((i) => i.id === "w:poll")!;
  assert.ok(matchRank(poll, "poll") < matchRank(poll, "vote"));
});

// Each block both ways ----------------------------------------------------------------------------------------------

const COND_PAID = { field: "plan", op: "is", value: "paid" };
const NEW_BLOCKS: unknown[] = [
  { id: "w1", type: "widget", kind: "columns", props: { cells: [{ html: "<p>Left</p>", image: "https://cdn.example.com/a.png", alt: "A", url: "https://a.io" }, { html: "<p>Right</p>" }, { html: "<p>Third</p>" }] } },
  { id: "w2", type: "widget", kind: "caption", props: { text: "Photo by Ana" } },
  { id: "w3", type: "widget", kind: "poll", props: { question: "Which next?", answers: ["Cats", "Dogs", "Birds"] } },
  { id: "w4", type: "widget", kind: "countdown", props: { until: "2030-01-01T00:00:00.000Z", label: "Until launch" } },
  { id: "w5", type: "widget", kind: "social_post", props: { url: "https://x.com/ana/status/1", author: "Ana", text: "Hello", image: "https://cdn.example.com/p.png" } },
  { id: "w6", type: "widget", kind: "showto", props: { cond: COND_PAID, html: "<p>Members only</p>" } },
  { id: "w7", type: "widget", kind: "snippet", props: { snippetId: SNIP_ID, name: "Sign-off" } },
  { id: "v1", type: "video", url: "https://youtu.be/dQw4w9WgXcQ", thumb: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg", alt: "Watch" },
  { id: "x1", type: "html", html: "<table><tr><td>Raw</td></tr></table>" },
  { id: "t1", type: "text", html: `<p>Hi {{snippet:${SNIP_ID}}} there</p>` },
];
const POST = doc(NEW_BLOCKS);

test("each new block opens in the writer and saves back as it was", () => {
  assert.equal(blocksOf(POST).length, NEW_BLOCKS.length, "every block reads");
  assert.deepEqual(roundTrip(POST), blocksOf(POST));
  const page = docToPage(POST);
  assert.ok(page.includes(`data-snippet="${SNIP_ID}"`), "an inline snippet is a chip");
  assert.ok(page.includes('data-kind="widget"') && page.includes('data-kind="block"'));
});

test("a widget's slots are typed in place; an HTML block needs an owner unless it was on the post", () => {
  const caption = parse(docToPage(doc([NEW_BLOCKS[1]])));
  const slot = (caption[0] as El).children.find((c) => "tag" in c && c.attrs["data-slot"]) as El;
  slot.children = [{ text: "New words" }];
  const back = pageToBlocks(caption, POST);
  assert.deepEqual(back[0], { id: "w2", type: "widget", kind: "caption", props: { text: "New words" } });
  const showto = parse(docToPage(doc([NEW_BLOCKS[FIVE]])));
  const box = ((showto[0] as El).children.find((c) => "tag" in c && c.attrs["data-slot"]) as El);
  box.children = [el("p", {}, "Paid ", el("b", {}, "only")), el("ul", {}, el("li", {}, "one"))];
  const read = pageToBlocks(showto, POST)[0] as Extract<Block, { type: "widget" }>;
  assert.equal(read.props.html, "<p>Paid <b>only</b></p><ul><li>one</li></ul>");
  const html = parse(docToPage(doc([NEW_BLOCKS[NEW_BLOCKS.length - TWO]])));
  assert.equal(pageToBlocks(html, doc([]))[0], undefined, "a member can't add HTML");
  assert.equal(pageToBlocks(html, POST)[0]!.type, "html", "HTML already on the post stays");
  const fresh = parse(blockToPage(newWidget("poll", "n1")));
  assert.equal(pageToBlocks(fresh, doc([]))[0]!.type, "widget");
});

test("each new block builds into the email: columns stack, polls link per answer, countdown is a picture, Show to is a rule", () => {
  const out = build(POST);
  const html = out.html;
  assert.ok(html.includes("clr-stack") && html.includes("Left") && html.includes("Third"), "columns");
  assert.ok(html.includes("Photo by Ana"), "caption");
  ["0", "1", "2"].forEach((n) => assert.ok(html.includes(`{{poll_url:w3:${n}}}`), `poll answer ${n}`));
  assert.ok(html.includes(`https://app.test/api/countdown/${countdownAt({ until: "2030-01-01T00:00:00.000Z" })}-`), "countdown");
  assert.ok(html.includes("on X") && html.includes("View the post"), "social post");
  assert.ok(html.includes("<!--clr-if:") && html.includes("Members only"), "show to");
  assert.ok(html.includes("<!--clr-w:w3-->") && html.includes("<!--clr-w:v1-->"), "blocks with a web version are marked");
  assert.equal(build(POST, true).html.includes("<!--clr-w:"), false, "previews carry no marks");
  assert.ok(build(POST, true).html.includes("Snippet: Sign-off"), "a snippet shows where it goes in a preview");
  assert.ok(out.text.includes("Which next?") && out.text.includes("Cats: {{poll_url:w3:0}}"), "plain text");
  const free = applyConditions(html, { plan: "free" });
  assert.equal(free.includes("Members only"), false, "a free reader doesn't see the paid part");
  assert.ok(applyConditions(html, { plan: "paid" }).includes("Members only"));
});

test("each new block on the web page: a grid, a player, a poll form, a live countdown", () => {
  const html = build(POST).html;
  const now = new Date(Date.UTC(YEAR - 1, DEC, LAST_DAY, 0, 0, 0));
  const ctx = (formKey: string) => ({ base: "https://app.test", postUrl: "https://app.test/n/pub/post", formKey, now, poll: () => ({ counts: [THREE, 1, 0], total: FOUR, mine: null }) });
  const web = webBlocksHtml(html, POST, ctx("k1"));
  assert.ok(web.includes('class="clr-cols"'), "columns are a grid");
  assert.ok(web.includes("youtube-nocookie.com/embed/dQw4w9WgXcQ"), "video plays");
  assert.ok(web.includes('action="https://app.test/n/pub/post/poll/w3"') && web.includes('name="k" value="k1"'), "a signed-in reader votes in place");
  assert.ok(web.includes("75%"), "with the counts");
  assert.ok(web.includes("<b>01</b><small>days</small>"), "countdown as plain HTML");
  const signedOut = webBlocksHtml(html, POST, ctx(""));
  assert.ok(signedOut.includes("Sign in to vote") && !signedOut.includes("<form"));
  const free = postWebHtml(html, POST, { plan: "free" }, ctx(""));
  assert.equal(free.includes("Members only"), false, "a signed-out reader gets the free version");
  assert.equal(videoPlayer("https://vimeo.com/76979871"), "https://player.vimeo.com/video/76979871");
  assert.equal(videoPlayer("https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184"), "https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184");
  assert.equal(videoPlayer("https://evil.example/x"), "");
});

test("a poll link in a sent email is the reader's own signed link to that answer", () => {
  const html = build(POST).html;
  const m: Claimed = { id: MESSAGE, to: "a@b.c", contact_id: "c1", email_id: "e1", kind: "broadcast", marketing: true, subject: "S", preheader: null, html, text: "Cats: {{poll_url:w3:2}}", links: [], from_name: null, from_email: "x@y.z", reply_to: null, address: "1 Main St", topic: null, mail_from: null, per_second: 1, vars: {} };
  const out = renderMessage(m, { base: "https://app.test", secret: SECRET });
  assert.equal(out.html.includes("{{poll_url"), false);
  // The reader link of the first answer: "/r/<token>?b=w3". https://regex101.com/?regex=%2Fr%2F(%5B%5E%3F%22%5D%2B)%5C%3Fb%3Dw3&testString=%2Fr%2Fabc%3Fb%3Dw3
  const POLL_LINK = /\/r\/([^?"]+)\?b=w3/;
  const token = POLL_LINK.exec(out.html)?.[1] ?? "";
  assert.deepEqual(readToken(token, SECRET), { kind: "reader", message: MESSAGE, link: READER_POLL });
  const t = POLL_LINK.exec(out.text ?? "")?.[1] ?? "";
  assert.equal(readToken(t, SECRET)?.link, READER_POLL + TWO);
});

test("widgets read props safely and say their rule in plain words", () => {
  const poll = WIDGETS.poll!.read({ question: "Q\nnext", answers: ["a", "", "b", "c", "d", "e", "f"] });
  assert.equal(poll.question, "Q next");
  assert.equal((poll.answers as string[]).length, FIVE, "5 answers at most");
  assert.equal((WIDGETS.poll!.read({ answers: [] }).answers as string[]).length, TWO, "2 at least");
  assert.equal((WIDGETS.columns!.read({ cells: [{}, {}, {}, {}] }).cells as unknown[]).length, THREE);
  assert.equal(WIDGETS.social_post!.read({ url: "javascript:alert(1)" }).url, "");
  assert.equal(WIDGETS.social_post!.read({ url: "https://www.linkedin.com/posts/x" }).network, "linkedin");
  assert.equal(networkOf("https://threads.net/@a/post/1"), "threads");
  assert.equal(networkOf("https://example.com"), "");
  assert.equal(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1"), "dQw4w9WgXcQ");
  assert.equal(condWords({ field: "plan", op: "is", value: "paid" }), "Paid readers only");
  assert.equal(condWords({ field: "plan", op: "is", value: "free" }), "Free readers only");
  assert.equal(condWords({ field: "tags", op: "contains", value: "vip" }), "Readers tagged vip");
  assert.equal(condWords({ field: "field.favorite_color", op: "is", value: "red" }), "favorite color is red");
  assert.equal(readEmailDoc({ v: 1, sections: [{ id: "s", columns: [{ id: "c", width: FULL, blocks: [{ id: "u1", type: "widget", kind: "nope", props: {} }] }] }] }).sections[0]!.columns[0]!.blocks.length, 0, "an unknown block is left out");
});

// Paste, word count, pictures ---------------------------------------------------------------------------------------

test("paste from Google Docs, Word and Notion keeps headings, lists, links and bold; pictures become picture parts", () => {
  const gdocs = [el("b", { style: "font-weight:normal" }, el("h1", {}, "Title"), el("p", {}, el("span", { style: "font-weight:700" }, "Bold"), " and ", el("span", { style: "font-style:italic" }, "it"), " ", el("a", { href: "https://a.io", style: "color:red" }, "link")), el("p", {}, el("img", { src: "https://lh3.googleusercontent.com/x.png" })))];
  const blocks = pageToBlocks(cleanPasteNodes(gdocs), doc([]));
  assert.deepEqual(blocks.map((b) => b.type), ["heading", "text", "image"]);
  assert.equal((blocks[1] as Extract<Block, { type: "text" }>).html, '<p><b>Bold</b> and <i>it</i> <a href="https://a.io">link</a></p>');
  const word = [el("p", { class: "MsoTitle" }, "Big"), el("p", { class: "MsoHeading3" }, "Small"), el("p", { class: "MsoListParagraphCxSpFirst" }, el("span", { style: "mso-list:Ignore" }, "1."), "first"), el("p", { class: "MsoListParagraphCxSpLast" }, el("span", { style: "mso-list:Ignore" }, "2."), "second"), el("o:p", {}, "x"), el("p", { class: "MsoListParagraph" }, el("span", { style: "mso-list:Ignore" }, "·"), "dot")];
  const w = pageToBlocks(cleanPasteNodes(word), doc([]));
  assert.deepEqual(w.map((b) => (b.type === "heading" ? `h${b.level}` : b.type)), ["h2", "h3", "text"]);
  assert.equal((w[TWO] as Extract<Block, { type: "text" }>).html, "<ol><li>first</li><li>second</li></ol><ul><li>dot</li></ul>");
  const notion = [el("h2", {}, "Head"), el("ul", {}, el("li", {}, "a"), el("li", {}, el("strong", {}, "b")))];
  assert.deepEqual(pageToBlocks(cleanPasteNodes(notion), doc([])).map((b) => b.type), ["heading", "text"]);
  const cards = [el("div", { "data-kind": "block", "data-type": "html" }, "x")];
  assert.equal(cleanPasteNodes(cards).some((n) => "tag" in n && n.attrs["data-kind"]), false, "a paste can't bring a card");
  assert.deepEqual(outsidePictures(["https://store.test/assets/a.png", "https://lh3.google.com/b.png", "data:image/png;base64,AA", "file:///c.png", "https://lh3.google.com/b.png"], "https://store.test/assets/"), ["https://lh3.google.com/b.png", "data:image/png;base64,AA"]);
});

test("the word count's detail: characters, words and paragraphs", () => {
  const nodes = parse("<h2>Two words</h2><p>Three more words</p><p></p><ul><li>one</li><li>two</li></ul>");
  assert.deepEqual(pageStats(nodes), { characters: "Two words".length + "Three more words".length + "one".length + "two".length, words: SIX + 1, paragraphs: FOUR });
});

// Countdown, social card, title ideas -------------------------------------------------------------------------------

test("the countdown picture: a GIF of 60 one-second frames that stops at zero", () => {
  const now = Date.UTC(YEAR, 0, 1);
  const until = now / SECOND + DAY_S + HOUR_S + 1;
  assert.equal(clockWords(until, now), "01:01:00:01");
  assert.equal(clockWords(until, now + SECOND), "01:01:00:00");
  assert.equal(clockWords(until - DAY_S * FULL, now), "00:00:00:00", "past the time it reads zero");
  const gif = countdownGif(until, "#1f8a5b", now);
  assert.equal(Buffer.from(gif.slice(0, GIF_HEADER)).toString(), "GIF89a");
  const frames = gif.reduce((n, b, i) => n + (b === EXT && gif[i + 1] === GCE && gif[i + TWO] === GCE_SIZE ? 1 : 0), 0);
  assert.equal(frames, COUNTDOWN_FRAMES);
  assert.equal(gif[gif.length - 1], TRAILER);
  const done = countdownGif(now / SECOND - 1, "#000000", now);
  assert.equal(done.reduce((n, b, i) => n + (b === EXT && done[i + 1] === GCE ? 1 : 0), 0), 1, "one frame once it's over");
});

test("a social card comes from the post page's share tags, only for the four networks", () => {
  const page = `<meta property="og:title" content="Ana Lee on X"><meta property="og:description" content="&quot;Hello &amp; welcome&quot;"><meta content="https://pbs.twimg.com/a.jpg" property="og:image">`;
  assert.deepEqual(socialCard("https://x.com/ana/status/1", page), { url: "https://x.com/ana/status/1", network: "x", author: "Ana Lee", text: "Hello & welcome", image: "https://pbs.twimg.com/a.jpg" });
  assert.equal(socialCard("https://example.com/post", page), null);
  assert.equal(socialCard("https://www.instagram.com/p/1", '<meta property="og:image" content="http://x/a.jpg">')!.image, "", "only https pictures");
});

test("title ideas: 5 at most, no repeats; an A/B test takes 2 to 5", () => {
  assert.deepEqual(readSubjects('Here: {"titles":["A","\\"B\\"","A"," ","C","D","E","F"]}'), ["A", "B", "C", "D", "E"]);
  assert.deepEqual(readSubjects("no json"), []);
  assert.equal(abTitles(["A"]), null);
  assert.deepEqual(abTitles(["A", "B", "A"]), ["A", "B"]);
  assert.equal(abTitles(["A", "B", "C", "D", "E", "F"]), null);
});

// Templates ---------------------------------------------------------------------------------------------------------

test("12 starters, each a clean post that ends in its footer and builds", () => {
  assert.equal(STARTERS.length, STARTER_COUNT);
  assert.equal(new Set(STARTERS.map((s) => s.id)).size, STARTER_COUNT);
  STARTERS.forEach((s) => {
    const d = starterDoc(s);
    const blocks = blocksOf(d);
    assert.equal(blocks[blocks.length - 1]!.type, "footer", s.name);
    assert.equal(d.kitId, undefined, `${s.name} takes the newsletter's look`);
    assert.deepEqual(blocksOf(readEmailDoc(JSON.parse(JSON.stringify(d)))), blocks, `${s.name} reads back the same`);
    assert.ok(build(d).html.length > FULL, s.name);
  });
});

test("Save as template keeps the words, or only the layout; the newsletter's brand always applies", () => {
  const post: EmailDoc = { ...doc([{ id: "h1", type: "heading", text: "Real title", level: TWO }, { id: "t1", type: "text", html: "<p>Real words</p>" }, { id: "l1", type: "list", items: ["a", "b"] }, { id: "b1", type: "button", label: "Go", url: "https://a.io" }]), kitId: "kit1", styles: { email: {}, h1: {} }, classes: { email: ["x"] } };
  const kept = templateDoc(post, true);
  assert.deepEqual(blocksOf(kept), blocksOf(post));
  assert.equal(kept.kitId, undefined);
  assert.deepEqual(Object.keys(kept.styles ?? {}), ["h1"], "block styles stay, the email's own colors go");
  const layout = blocksOf(templateDoc(post, false));
  assert.deepEqual(layout.map((b) => b.type), ["heading", "text", "list", "button"]);
  assert.equal((layout[0] as Extract<Block, { type: "heading" }>).text, "Heading");
  assert.deepEqual((layout[TWO] as Extract<Block, { type: "list" }>).items, ["A point", "A point"]);
});
