// Widgets (docs/transactional-newsletter-v4-plan.md K1, docs/v4-kb.md): every block added to emails since the first 17
// is one entry here, saved as { type: "widget", kind, props }. An entry says how the block reads its props safely,
// how it looks in the email (HTML and plain text), how it shows on a post's web page, how the writer shows it, and
// which fields its edit box has. The compiler, the canvas, the layer tree, the writer and the / menu all read this
// list, so a new block is one entry in WIDGETS and nothing else. Runs in the browser and on the server.

import { readCond, type EmailCond } from "./doc.ts";
import { cleanHtml, escapeAttr, escapeText, safeHref } from "./html.ts";

type Props = Record<string, unknown>;
type Where = "left" | "center" | "right";

/** What an entry's email() gets from the compiler: the brand's parts, made for this block. */
export type WidgetKit = {
  id: string;
  /** The width the block has, in px. */
  width: number;
  /** The brand's button color as a hex (#rrggbb), for pictures made on the server. */
  brand: string;
  /** The app's address, for pictures and pages the app makes. */
  base: string;
  /** Builder previews (the canvas, the writer's preview): never true in a send. */
  preview: boolean;
  text: (part: "text" | "muted" | "card-title" | "heading", inner: string, extra?: string, tag?: string) => string;
  rich: (html: string) => string;
  button: (label: string, url: string, align?: Where, full?: boolean) => string;
  image: (src: string, alt: string, width: number, url?: string, align?: Where) => string;
  card: (inner: string) => string;
  when: (c: EmailCond, inner: string) => string;
  gap: (px: number) => string;
  warn: (text: string) => void;
};

/** What an entry's web() gets on a post's page. */
export type WebCtx = {
  base: string;
  /** The post's own page address. */
  postUrl: string;
  /** The signed-in reader's form key, or "" when nobody is signed in. */
  formKey: string;
  now: Date;
  /** A poll's counts on this post, when the page loaded them. */
  poll?: (blockId: string) => PollCounts | null;
};
export type PollCounts = { counts: number[]; total: number; mine: number | null };

export type FieldSpec = { key: string; label: string } & (
  | { kind: "text" | "area" | "url" | "image" | "datetime"; placeholder?: string }
  | { kind: "choice"; options: { value: string; label: string }[] }
  | { kind: "lines"; min: number; max: number; placeholder?: string }
  | { kind: "cond" }
  | { kind: "cells"; min: number; max: number }
  | { kind: "snippet" }
);

export type WidgetDef = {
  kind: string;
  label: string;
  /** An icon's name in src/components/Icons.tsx. */
  icon: string;
  /** Words people may search the / menu by, besides the label. */
  keywords: string[];
  /** The props a new one starts with. */
  defaults: () => Props;
  /** Props as saved or edited, made safe. */
  read: (raw: Props) => Props;
  email: (p: Props, k: WidgetKit) => string;
  /** The plain text version; `id` is the block's. */
  text: (p: Props, id: string) => string;
  /** The post's web page, when it differs from the email. Safe HTML. */
  web?: (p: Props, id: string, ctx: WebCtx) => string;
  /** The writer's card inside. Props named in `slots` are typed in place: wrap each in data-slot="<key>". Safe HTML. */
  writer: (p: Props) => string;
  slots?: string[];
  fields: FieldSpec[];
  /** The block's first words, for the layer tree. */
  words: (p: Props) => string;
  /** Only owners may add it (it carries raw HTML). */
  ownerOnly?: boolean;
  /** Left out of the writer's / menu (still in the canvas's + panel). */
  hidden?: boolean;
};

// Reading -------------------------------------------------------------------------------------------------------------

const MAX_LINE = 300;
const MAX_HTML = 20_000;
const MAX_URL = 2000;
const MAX_PICTURE = 1500;
const MAX_CAPTION = 500;
const MAX_ANSWER = 80;
const MAX_QUESTION = 200;
const MAX_LABEL = 80;
const MAX_AUTHOR = 120;
const MAX_POST_TEXT = 1200;
const MAX_DATE = 40;
const UUID_LENGTH = 36;
const POLL_MIN = 2;
const POLL_MAX = 5;
const COLS_MIN = 2;
const COLS_MAX = 3;
const GAP = 16;
const SMALL_GAP = 8;
const CARD_GAP = 12;
const CARD_PADDING = 40;
const COUNTDOWN_WIDTH = 480;
const PERCENT = 100;
const MS = 1000;
const DAY_S = 86_400;
const HOUR_S = 3600;
const MINUTE_S = 60;
const WEEK_DAYS = 7;
const WEEK_MS = WEEK_DAYS * DAY_S * MS;
const DATETIME_LOCAL = 16;
const TWO_DIGITS = 2;

// Characters that can't be in saved words: "\u0007" matches; "a" and "\n" don't.
// https://regex101.com/?regex=%5B%5Cu0000-%5Cu0008%5Cu000b%5Cu000c%5Cu000e-%5Cu001f%5D&testString=a%07b
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;
// Line breaks in a one-line field: "a\nb" matches; "a b" doesn't. https://regex101.com/?regex=%5B%5Cr%5Cn%5D%2B&testString=a%0Ab
const BREAKS = /[\r\n]+/g;
// A picture address the email can load: "https://x.io/a.png" matches; "http://x.io/a.png" doesn't.
// https://regex101.com/?regex=%5Ehttps%3A%5C%2F%5C%2F%5B%5E%5Cs%22%27%3C%3E%60%5D%7B4%2C1500%7D%24&testString=https%3A%2F%2Fx.io%2Fa.png
const PICTURE = /^https:\/\/[^\s"'<>`]{4,1500}$/;
// A saved snippet's id: "6f0c…" (a uuid) matches; "../x" doesn't. https://regex101.com/?regex=%5E%5B0-9a-f-%5D%7B36%7D%24&testString=6f0c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f
const SNIPPET_ID = /^[0-9a-f-]{36}$/;
// A tag that ends a line or a paragraph: "<br>" and "</p>" match; "<b>" doesn't. https://regex101.com/?regex=%3Cbr%5Cs*%5C%2F%3F%3E%7C%3C%5C%2Fp%3E&testString=a%3Cbr%3Eb%3C%2Fp%3E
const LINE_END_TAG = /<br\s*\/?>|<\/p>/gi;
// Any tag: "<p>" matches; "a < b" doesn't. https://regex101.com/?regex=%3C%5B%5E%3E%5D%2B%3E&testString=%3Cp%3Ea%3C%2Fp%3E
const ANY_TAG = /<[^>]+>/g;
// The entities cleanHtml writes: "&amp;" matches; "&copy;" doesn't. https://regex101.com/?regex=%26(nbsp%7Clt%7Cgt%7Cquot%7Camp)%3B&testString=a%20%26amp%3B%20b
const ENTITY = /&(nbsp|lt|gt|quot|amp);/g;
const ENTITIES: Record<string, string> = { "&nbsp;": " ", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&amp;": "&" };
// A line break in typed words: "a\nb" matches; "a b" doesn't. https://regex101.com/?regex=%5Cn&testString=a%0Ab
const NEWLINE = /\n/g;
// The www. at the start of a host: "www.x.com" matches; "x.com" doesn't. https://regex101.com/?regex=%5Ewww%5C.&testString=www.x.com
const WWW = /^www\./;
// A YouTube video's address, its id in group 1: "https://youtu.be/dQw4w9WgXcQ" matches; "https://vimeo.com/1" doesn't.
// https://regex101.com/?regex=(%3F%3Ayoutube%5C.com%5C%2F(%3F%3Awatch%5C%3F(%3F%3A.*%26)%3Fv%3D%7Cembed%5C%2F%7Cshorts%5C%2F)%7Cyoutu%5C.be%5C%2F)(%5BA-Za-z0-9_-%5D%7B6%2C20%7D)&testString=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ
const YOUTUBE = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/;
// The field. before a custom field's key: "field.color" matches; "color" doesn't. https://regex101.com/?regex=%5Efield%5C.&testString=field.color
const FIELD_PREFIX = /^field\./;
// Underscores in a field key: "first_name" matches; "name" doesn't. https://regex101.com/?regex=_&testString=first_name
const UNDERSCORE = /_/g;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(CONTROL, "").slice(0, max) : "");
const line = (v: unknown, max = MAX_LINE) => str(v, max).replace(BREAKS, " ").trim();
const href = (v: unknown) => safeHref(str(v, MAX_URL)) ?? "";
const img = (v: unknown) => {
  const t = str(v, MAX_PICTURE).trim();
  return PICTURE.test(t) ? t : "";
};
const pick = <T extends string>(v: unknown, from: readonly T[], d: T): T => (from.includes(v as T) ? (v as T) : d);
const rich = (v: unknown) => cleanHtml(str(v, MAX_HTML), "rich");
const esc = escapeText;
const attr = escapeAttr;
const s = (p: Props, k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
const list = (p: Props, k: string) => (Array.isArray(p[k]) ? (p[k] as string[]) : []);
const plain = (html: string) => html.replace(LINE_END_TAG, "\n").replace(ANY_TAG, "").replace(ENTITY, (m) => ENTITIES[m] ?? m).trim();
const padTo = <T>(items: T[], n: number, make: (i: number) => T) => [...items, ...Array.from({ length: Math.max(0, n - items.length) }, (_, i) => make(items.length + i))];
const linked = (url: string, inner: string) => (url ? `<a href="${attr(url)}">${inner}</a>` : inner);
const NETWORKS = [
  { value: "x", label: "X" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "threads", label: "Threads" },
  { value: "instagram", label: "Instagram" },
];
const NETWORK_LABEL: Record<string, string> = Object.fromEntries(NETWORKS.map((n) => [n.value, n.label]));
const NETWORK_HOSTS: { network: string; hosts: string[] }[] = [
  { network: "x", hosts: ["x.com", "twitter.com", "mobile.twitter.com"] },
  { network: "linkedin", hosts: ["linkedin.com"] },
  { network: "threads", hosts: ["threads.net", "threads.com"] },
  { network: "instagram", hosts: ["instagram.com"] },
];

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(WWW, "");
  } catch {
    return "";
  }
};

/** The network a post's address is on, or "" when it's none of the four. */
export function networkOf(url: string): string {
  const host = hostOf(url);
  return NETWORK_HOSTS.find((n) => n.hosts.some((h) => host === h || host.endsWith(`.${h}`)))?.network ?? "";
}

type Cell = { image: string; alt: string; url: string; html: string };
const asObj = (c: unknown): Props => (c && typeof c === "object" ? (c as Props) : {});
const readCells = (v: unknown): Cell[] => (Array.isArray(v) ? v : []).slice(0, COLS_MAX).map(asObj).map((c) => ({ image: img(c.image), alt: line(c.alt), url: href(c.url), html: rich(c.html) }));

/** A countdown's moment as a Unix time in seconds, or 0. */
export const countdownAt = (p: Props) => {
  const t = Date.parse(s(p, "until"));
  return Number.isFinite(t) ? Math.floor(t / MS) : 0;
};
/** Days, hours, minutes and seconds left until a Unix time. */
export function timeLeft(until: number, nowMs: number): { d: number; h: number; m: number; s: number } {
  const left = Math.max(0, until - Math.floor(nowMs / MS));
  return { d: Math.floor(left / DAY_S), h: Math.floor((left % DAY_S) / HOUR_S), m: Math.floor((left % HOUR_S) / MINUTE_S), s: left % MINUTE_S };
}
const pad = (n: number) => String(n).padStart(TWO_DIGITS, "0");
/** The countdown picture's address: /api/countdown/<unix>-<rrggbb>.gif. */
export const countdownSrc = (base: string, until: number, color: string) => `${base}/api/countdown/${until}-${color.replace("#", "").toLowerCase()}.gif`;

/** The address that records a poll answer from an email (the send turns it into the reader's own link). */
export const pollHref = (blockId: string, answer: number) => `{{poll_url:${blockId}:${answer}}}`;

/** A YouTube video's id from its address, or "". */
export const youtubeId = (url: string) => YOUTUBE.exec(url)?.[1] ?? "";

// The list ------------------------------------------------------------------------------------------------------------

const columns: WidgetDef = {
  kind: "columns",
  label: "Columns",
  icon: "Columns",
  keywords: ["grid", "side by side", "two", "three"],
  defaults: () => ({ cells: [{ html: "<p>Left side</p>" }, { html: "<p>Right side</p>" }] }),
  read: (r) => ({ cells: padTo(readCells(r.cells), COLS_MIN, () => ({ image: "", alt: "", url: "", html: "" })) }),
  email: (p, k) => {
    const cells = p.cells as Cell[];
    const w = Math.floor((k.width - GAP * (cells.length - 1)) / cells.length);
    const pic = (c: Cell) => (c.image ? k.image(c.image, c.alt, w, c.url || undefined) + (c.html ? k.gap(SMALL_GAP) : "") : "");
    const words = (c: Cell) => (c.html ? k.text("text", k.rich(c.html)) : "");
    const one = (c: Cell, i: number) =>
      `<!--[if mso]><td width="${w}" valign="top"${i ? ` style="padding-left:${GAP}px"` : ""}><![endif]--><div class="clr-col clr-stack" style="display:inline-block;vertical-align:top;width:100%;max-width:${w}px;font-size:16px;${i ? `margin-left:${GAP}px;` : ""}">${pic(c) + words(c) || "&nbsp;"}</div><!--[if mso]></td><![endif]-->`;
    return `<div style="font-size:0"><!--[if mso]><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><![endif]-->${cells.map(one).join("")}<!--[if mso]></tr></table><![endif]--></div>`;
  },
  text: (p) => (p.cells as Cell[]).map((c) => [plain(c.html), c.url].filter(Boolean).join("\n")).filter(Boolean).join("\n\n"),
  web: (p) => `<div class="clr-cols">${(p.cells as Cell[]).map((c) => `<div>${c.image ? linked(c.url, `<img src="${attr(c.image)}" alt="${attr(c.alt)}">`) : ""}${c.html}</div>`).join("")}</div>`,
  writer: (p) => `<div class="w-cols">${(p.cells as Cell[]).map((c) => `<div>${c.image ? `<img src="${attr(c.image)}" alt="${attr(c.alt)}">` : ""}${c.html || "<p></p>"}</div>`).join("")}</div>`,
  fields: [{ key: "cells", label: "Columns", kind: "cells", min: COLS_MIN, max: COLS_MAX }],
  words: (p) => `${(p.cells as Cell[]).length} columns`,
};

const caption: WidgetDef = {
  kind: "caption",
  label: "Caption",
  icon: "TypeIcon",
  keywords: ["picture", "photo", "credit", "small"],
  defaults: () => ({ text: "" }),
  read: (r) => ({ text: line(r.text, MAX_CAPTION) }),
  email: (p, k) => k.text("muted", esc(s(p, "text")) || "&nbsp;", "text-align:center;font-size:13px;"),
  text: (p) => s(p, "text"),
  writer: (p) => `<p data-slot="text" contenteditable="true">${esc(s(p, "text"))}</p>`,
  slots: ["text"],
  fields: [],
  words: (p) => s(p, "text"),
};

const pollBar = (answer: string, r: PollCounts | null, i: number) => {
  const n = r?.counts[i] ?? 0;
  const pct = r && r.total ? Math.round((n / r.total) * PERCENT) : 0;
  return `<span class="clr-poll-bar" style="width:${pct}%"></span><span class="clr-poll-a">${esc(answer)}</span><span class="clr-poll-n">${pct}%</span>`;
};
const pollRow = (answer: string, i: number, r: PollCounts | null, canVote: boolean) =>
  canVote ? `<button type="submit" name="a" value="${i}" class="clr-poll-row">${pollBar(answer, r, i)}</button>` : `<div class="clr-poll-row${r?.mine === i ? " mine" : ""}">${pollBar(answer, r, i)}</div>`;

const poll: WidgetDef = {
  kind: "poll",
  label: "Poll",
  icon: "BarChart",
  keywords: ["vote", "question", "survey", "ask"],
  defaults: () => ({ question: "What should we write about next?", answers: ["Option one", "Option two"] }),
  read: (r) => {
    const answers = list(r, "answers").map((a) => line(a, MAX_ANSWER)).filter(Boolean).slice(0, POLL_MAX);
    return { question: line(r.question, MAX_QUESTION), answers: padTo(answers, POLL_MIN, (i) => `Option ${i + 1}`) };
  },
  email: (p, k) => {
    const buttons = list(p, "answers").map((a, i) => k.button(a, pollHref(k.id, i), "left", true)).join(k.gap(SMALL_GAP));
    return k.card(`${k.text("card-title", esc(s(p, "question")))}${k.gap(CARD_GAP)}${buttons}`);
  },
  text: (p, id) => [s(p, "question"), ...list(p, "answers").map((a, i) => `${a}: ${pollHref(id, i)}`)].join("\n"),
  web: (p, id, ctx) => {
    const r = ctx.poll?.(id) ?? null;
    const voted = typeof r?.mine === "number";
    const canVote = !!ctx.formKey && !voted;
    const total = r?.total ?? 0;
    const signIn = ctx.formKey ? "" : ' · <a href="#like">Sign in to vote</a>';
    const inner = `<p class="clr-poll-q">${esc(s(p, "question"))}</p>${list(p, "answers").map((a, i) => pollRow(a, i, r, canVote)).join("")}<p class="clr-poll-t">${total} ${total === 1 ? "vote" : "votes"}${signIn}</p>`;
    return canVote ? `<form class="clr-poll" method="post" action="${attr(`${ctx.postUrl}/poll/${id}`)}"><input type="hidden" name="k" value="${attr(ctx.formKey)}">${inner}</form>` : `<div class="clr-poll">${inner}</div>`;
  },
  writer: (p) => `<div class="w-card"><p class="w-q">${esc(s(p, "question"))}</p>${list(p, "answers").map((a) => `<span class="w-btn">${esc(a)}</span>`).join("")}</div>`,
  fields: [
    { key: "question", label: "Question", kind: "text" },
    { key: "answers", label: "Answers", kind: "lines", min: POLL_MIN, max: POLL_MAX, placeholder: "One answer per line" },
  ],
  words: (p) => s(p, "question"),
};

const countdown: WidgetDef = {
  kind: "countdown",
  label: "Countdown",
  icon: "Hourglass",
  keywords: ["timer", "deadline", "clock", "launch", "sale"],
  defaults: () => ({ until: new Date(Date.now() + WEEK_MS).toISOString().slice(0, DATETIME_LOCAL), label: "Until doors close" }),
  read: (r) => {
    const t = Date.parse(str(r.until, MAX_DATE));
    return { until: Number.isFinite(t) ? new Date(t).toISOString() : "", label: line(r.label, MAX_LABEL) };
  },
  email: (p, k) => {
    const at = countdownAt(p);
    if (!at) k.warn("A countdown has no date yet.");
    const label = s(p, "label") ? k.text("muted", esc(s(p, "label")), "text-align:center;padding-bottom:8px;") : "";
    return at ? `${label}${k.image(countdownSrc(k.base, at, k.brand), "Time left", Math.min(k.width, COUNTDOWN_WIDTH), undefined, "center")}` : "";
  },
  text: (p) => [s(p, "label"), s(p, "until") ? `Ends ${new Date(s(p, "until")).toUTCString()}` : ""].filter(Boolean).join("\n"),
  web: (p, _id, ctx) => {
    const t = timeLeft(countdownAt(p), ctx.now.getTime());
    const cell = (n: number, w: string) => `<span><b>${pad(n)}</b><small>${w}</small></span>`;
    return `<div class="clr-count">${s(p, "label") ? `<p>${esc(s(p, "label"))}</p>` : ""}<div>${cell(t.d, "days")}${cell(t.h, "hours")}${cell(t.m, "min")}${cell(t.s, "sec")}</div></div>`;
  },
  writer: (p) => {
    const t = timeLeft(countdownAt(p), Date.now());
    return `<div class="w-count">${s(p, "label") ? `<p>${esc(s(p, "label"))}</p>` : ""}<b>${pad(t.d)}:${pad(t.h)}:${pad(t.m)}:${pad(t.s)}</b></div>`;
  },
  fields: [
    { key: "until", label: "Ends at", kind: "datetime" },
    { key: "label", label: "Words above", kind: "text", placeholder: "Until doors close" },
  ],
  words: (p) => s(p, "label"),
};

const socialEmail = (p: Props, k: WidgetKit) => {
  const head = k.text("card-title", `${esc(s(p, "author") || "Post")} <span style="font-weight:400;font-size:13px">on ${esc(NETWORK_LABEL[s(p, "network")] ?? "X")}</span>`, "font-size:15px;");
  const body = s(p, "text") ? k.gap(SMALL_GAP) + k.text("text", esc(s(p, "text")).replace(NEWLINE, "<br>"), "font-size:15px;") : "";
  const pic = s(p, "image") ? k.gap(CARD_GAP) + k.image(s(p, "image"), "", k.width - CARD_PADDING, s(p, "url") || undefined) : "";
  const link = s(p, "url") ? k.gap(CARD_GAP) + k.text("muted", `<a href="${attr(s(p, "url"))}" style="color:inherit">View the post</a>`) : "";
  if (!s(p, "url")) k.warn("A social post has no address.");
  return k.card(head + body + pic + link);
};

const socialPost: WidgetDef = {
  kind: "social_post",
  label: "Social post",
  icon: "Message",
  keywords: ["tweet", "x", "linkedin", "threads", "instagram", "embed"],
  defaults: () => ({ url: "", network: "x", author: "", text: "", image: "" }),
  read: (r) => {
    const url = href(r.url);
    const values = NETWORKS.map((n) => n.value);
    return { url, network: pick(r.network, values, networkOf(url) || "x"), author: line(r.author, MAX_AUTHOR), text: str(r.text, MAX_POST_TEXT).trim(), image: img(r.image) };
  },
  email: socialEmail,
  text: (p) => [s(p, "author"), s(p, "text"), s(p, "url")].filter(Boolean).join("\n"),
  writer: (p) => {
    const words = s(p, "text") ? `<p>${esc(s(p, "text"))}</p>` : '<p class="w-muted">Add the post’s address</p>';
    return `<div class="w-card"><p class="w-q">${esc(s(p, "author") || "Social post")} <small>${esc(NETWORK_LABEL[s(p, "network")] ?? "")}</small></p>${words}${s(p, "image") ? `<img src="${attr(s(p, "image"))}" alt="">` : ""}</div>`;
  },
  fields: [
    { key: "url", label: "Post address", kind: "url", placeholder: "https://x.com/…" },
    { key: "network", label: "Network", kind: "choice", options: NETWORKS },
    { key: "author", label: "Author", kind: "text" },
    { key: "text", label: "Words", kind: "area" },
    { key: "image", label: "Picture", kind: "image" },
  ],
  words: (p) => s(p, "author") || s(p, "url"),
};

const PAID_ONLY: EmailCond = { field: "plan", op: "is", value: "paid" };
const showto: WidgetDef = {
  kind: "showto",
  label: "Show to",
  icon: "Eye",
  keywords: ["paid", "free", "tag", "only", "condition", "hide", "segment"],
  defaults: () => ({ cond: PAID_ONLY, html: "<p>Thanks for supporting us.</p>" }),
  read: (r) => ({ cond: readCond(r.cond) ?? PAID_ONLY, html: rich(r.html) }),
  email: (p, k) => k.when(p.cond as EmailCond, k.text("text", k.rich(s(p, "html") || "<p></p>"))),
  text: (p) => plain(s(p, "html")),
  writer: (p) => `<p class="w-rule" contenteditable="false">${esc(condWords(p.cond as EmailCond))}</p><div data-slot="html" contenteditable="true">${s(p, "html") || "<p></p>"}</div>`,
  slots: ["html"],
  fields: [{ key: "cond", label: "Who sees it", kind: "cond" }],
  words: (p) => condWords(p.cond as EmailCond),
};

const snippet: WidgetDef = {
  kind: "snippet",
  label: "Snippet",
  icon: "Copy",
  keywords: ["saved", "reuse", "sign-off", "footer", "linked"],
  defaults: () => ({ snippetId: "", name: "" }),
  read: (r) => {
    const id = str(r.snippetId, UUID_LENGTH);
    return { snippetId: SNIPPET_ID.test(id) ? id : "", name: line(r.name, MAX_LABEL) };
  },
  // A send fills the snippet's blocks in before building (src/lib/emails/snippets.ts); a preview shows where it goes.
  email: (p, k) => (k.preview ? `<div style="padding:12px 14px;border:1px dashed #b5b5b0;border-radius:8px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#77776f">Snippet: ${esc(s(p, "name") || "not picked")}</div>` : ""),
  text: () => "",
  writer: (p) => `<p class="w-snip">${esc(s(p, "name") || "Pick a snippet")}</p>`,
  fields: [{ key: "snippetId", label: "Snippet", kind: "snippet" }],
  words: (p) => s(p, "name"),
};

/** Every widget, by kind. To add a block, add its entry here (docs/v4-kb.md, Adding a block). */
export const WIDGETS: Record<string, WidgetDef> = { columns, caption, poll, countdown, social_post: socialPost, showto, snippet };

export const widgetDef = (kind: string): WidgetDef | undefined => (Object.prototype.hasOwnProperty.call(WIDGETS, kind) ? WIDGETS[kind] : undefined);

// Words -------------------------------------------------------------------------------------------------------------

const FIELD_WORDS: Record<string, string> = { first_name: "First name", last_name: "Last name", company: "Company", title: "Job title", email: "Email", tags: "Tag", plan: "Plan" };
const OP_WORDS: Record<EmailCond["op"], string> = { is: "is", is_not: "isn't", contains: "has", not_contains: "doesn't have", is_set: "is known", is_not_set: "is unknown" };
const HAS_OPS: EmailCond["op"][] = ["is", "contains"];

const planWords = (c: EmailCond) => ((c.op === "is") === (c.value === "paid") ? "Paid readers only" : "Free readers only");
const tagWords = (c: EmailCond) => `${HAS_OPS.includes(c.op) ? "Readers tagged" : "Readers not tagged"} ${c.value ?? ""}`.trim();

/** A rule in plain words: "Paid readers only", "Readers tagged vip", "Company is Acme". */
export function condWords(c: EmailCond): string {
  if (c.field === "plan" && (c.op === "is" || c.op === "is_not")) return planWords(c);
  if (c.field === "tags") return tagWords(c);
  const name = FIELD_WORDS[c.field] ?? c.field.replace(FIELD_PREFIX, "").replace(UNDERSCORE, " ");
  return `${name} ${OP_WORDS[c.op]}${c.value ? ` ${c.value}` : ""}`;
}
