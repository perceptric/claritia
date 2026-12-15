// Landing pages (docs/conversion-layout-plan.md Part 5): a page is a list of blocks. This file holds each block's
// shape and defaults, readDoc (cleans any page before it's saved, so the editor, Tia and the database agree on one
// shape) and checkDoc (what's missing before a page can go live). The editor, Tia's routes and the public page at
// /l/<slug> all read pages through here.

/** Where a button goes: "" (nowhere yet), "#form" or "#booking" (the page's first form or booking block), or a web address. */
export type Link = string;

export type HeroBlock = { id: string; type: "hero"; heading: string; line: string; button: string; link: Link };
export type TextBlock = { id: string; type: "text"; heading: string; body: string };
export type PictureBlock = { id: string; type: "picture"; url: string; alt: string; caption: string };
export type Point = { title: string; body: string };
export type PointsBlock = { id: string; type: "points"; heading: string; points: Point[] };
export type QuoteBlock = { id: string; type: "quote"; quote: string; name: string; role: string };
export type FormBlock = { id: string; type: "form"; heading: string; line: string; formId: string };
export type BookingBlock = { id: string; type: "booking"; heading: string; line: string; button: string; meetingTypeId: string };
/** A newsletter's signup form (Email › Newsletters › Grow › Signup forms, docs/v4-kd.md). */
export type NewsletterBlock = { id: string; type: "newsletter"; heading: string; line: string; formId: string };
export type ButtonBlock = { id: string; type: "button"; label: string; link: Link };
export type FooterBlock = { id: string; type: "footer"; text: string };

export type Block = HeroBlock | TextBlock | PictureBlock | PointsBlock | QuoteBlock | FormBlock | BookingBlock | NewsletterBlock | ButtonBlock | FooterBlock;
export type BlockType = Block["type"];
export type BlockOf<K extends BlockType> = Extract<Block, { type: K }>;
export type PageDoc = { v: 1; blocks: Block[] };

/** A page holds up to this many blocks (landing_page_save checks the same). */
export const MAX_BLOCKS = 60;
/** The three points block always has this many points. */
export const POINT_COUNT = 3;
/** Headings, names and button words. */
export const SHORT_MAX = 120;
/** A hero's line, a caption, a point. */
export const LINE_MAX = 300;
/** A text block's body, a quote. */
export const BODY_MAX = 4000;
const LINK_MAX = 2000;
const ID_MAX = 40;
const ID_LENGTH = 10;
const SLUG_MAX = 60;
const SLUG_MIN = 3;

/** One line about what a new page is for (New page). */
export const ABOUT_MAX = 500;
/** One ask in the Ask Tia bar. */
export const ASK_MAX = 1000;

export const LINK_FORM = "#form";
export const LINK_BOOKING = "#booking";

/** The blocks, in the order the add menu shows them. */
export const BLOCK_KINDS: { type: BlockType; label: string }[] = [
  { type: "hero", label: "Hero" },
  { type: "text", label: "Text" },
  { type: "picture", label: "Picture" },
  { type: "points", label: "Three points" },
  { type: "quote", label: "Quote" },
  { type: "form", label: "Form" },
  { type: "booking", label: "Booking" },
  { type: "newsletter", label: "Newsletter signup" },
  { type: "button", label: "Button" },
  { type: "footer", label: "Footer" },
];
export const blockLabel = (t: BlockType) => BLOCK_KINDS.find((k) => k.type === t)?.label ?? "Block";
const isType = (t: unknown): t is BlockType => BLOCK_KINDS.some((k) => k.type === t);

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789_-";

/** A new block id, like "b3f9a0c21d7". */
export const newId = () => `b${globalThis.crypto.randomUUID().split("-").join("").slice(0, ID_LENGTH)}`;
const goodId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= ID_MAX && [...v.toLowerCase()].every((c) => ID_CHARS.includes(c));

// A web address with its own scheme: "https://a.com" and "mailto:x" match; "a.com" doesn't.
// https://regex101.com/?regex=%5E%5Ba-z%5D%5Ba-z0-9%2B.-%5D*%3A&testString=https%3A%2F%2Fa.com
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/** A web address people can open: http or https, with a dot in the host. Anything else is "". */
export function cleanUrl(raw: unknown): string {
  const s = str(raw, LINK_MAX).trim();
  if (!s) return "";
  try {
    const u = new URL(HAS_SCHEME.test(s) ? s : `https://${s}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return "";
    return u.toString();
  } catch {
    return "";
  }
}

/** A button's link: "", "#form", "#booking" or a web address. */
export function cleanLink(raw: unknown): Link {
  const s = str(raw, LINK_MAX).trim();
  if (s === LINK_FORM || s === LINK_BOOKING) return s;
  return cleanUrl(s);
}

const points = (v: unknown): Point[] => {
  const list = Array.isArray(v) ? v : [];
  return Array.from({ length: POINT_COUNT }, (_, i) => {
    const p = rec(list[i]);
    return { title: str(p.title, SHORT_MAX), body: str(p.body, LINE_MAX) };
  });
};

const READERS: { [K in BlockType]: (r: Rec, id: string) => BlockOf<K> } = {
  hero: (r, id) => ({ id, type: "hero", heading: str(r.heading, SHORT_MAX), line: str(r.line, LINE_MAX), button: str(r.button, SHORT_MAX), link: cleanLink(r.link) }),
  text: (r, id) => ({ id, type: "text", heading: str(r.heading, SHORT_MAX), body: str(r.body, BODY_MAX) }),
  picture: (r, id) => ({ id, type: "picture", url: cleanUrl(r.url), alt: str(r.alt, LINE_MAX), caption: str(r.caption, LINE_MAX) }),
  points: (r, id) => ({ id, type: "points", heading: str(r.heading, SHORT_MAX), points: points(r.points) }),
  quote: (r, id) => ({ id, type: "quote", quote: str(r.quote, BODY_MAX), name: str(r.name, SHORT_MAX), role: str(r.role, SHORT_MAX) }),
  form: (r, id) => ({ id, type: "form", heading: str(r.heading, SHORT_MAX), line: str(r.line, LINE_MAX), formId: uuidOr(r.formId) }),
  booking: (r, id) => ({ id, type: "booking", heading: str(r.heading, SHORT_MAX), line: str(r.line, LINE_MAX), button: str(r.button, SHORT_MAX), meetingTypeId: uuidOr(r.meetingTypeId) }),
  newsletter: (r, id) => ({ id, type: "newsletter", heading: str(r.heading, SHORT_MAX), line: str(r.line, LINE_MAX), formId: uuidOr(r.formId) }),
  button: (r, id) => ({ id, type: "button", label: str(r.label, SHORT_MAX), link: cleanLink(r.link) }),
  footer: (r, id) => ({ id, type: "footer", text: str(r.text, LINE_MAX) }),
};

// A record id: "0b9e2a4c-1d2f-4a5b-9c8d-7e6f5a4b3c2d" matches; "form-1" doesn't.
// https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B8%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B4%7D-%5B0-9a-f%5D%7B12%7D%24&testString=0b9e2a4c-1d2f-4a5b-9c8d-7e6f5a4b3c2d
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const uuidOr = (v: unknown) => (typeof v === "string" && UUID.test(v.trim().toLowerCase()) ? v.trim().toLowerCase() : "");

/** One block from anything: unknown types are dropped (null), fields are cut to their limits, bad links become "". */
export function readBlock(raw: unknown): Block | null {
  const r = rec(raw);
  if (!isType(r.type)) return null;
  const read = READERS[r.type] as (r: Rec, id: string) => Block;
  return read(r, goodId(r.id) ? r.id : newId());
}

/** A page from anything: the blocks it can read, up to MAX_BLOCKS, each with its own id. */
export function readDoc(raw: unknown): PageDoc {
  const list = rec(raw).blocks;
  const blocks = (Array.isArray(list) ? list : []).reduce<Block[]>((out, b) => {
    if (out.length >= MAX_BLOCKS) return out;
    const x = readBlock(b);
    if (!x) return out;
    return [...out, out.some((o) => o.id === x.id) ? { ...x, id: newId() } : x];
  }, []);
  return { v: 1, blocks };
}

const DEFAULTS: { [K in BlockType]: () => Omit<BlockOf<K>, "id"> } = {
  hero: () => ({ type: "hero", heading: "Say what you offer in a few words", line: "One line on who it's for and how it helps.", button: "Get started", link: LINK_FORM }),
  text: () => ({ type: "text", heading: "", body: "Tell people more about what you do. Keep it short and clear." }),
  picture: () => ({ type: "picture", url: "", alt: "", caption: "" }),
  points: () => ({
    type: "points",
    heading: "Why people pick us",
    points: [
      { title: "Quick to start", body: "Say how fast people get going." },
      { title: "Made for you", body: "Say who it's for." },
      { title: "Here to help", body: "Say how you support them." },
    ],
  }),
  quote: () => ({ type: "quote", quote: "Add a short quote from a happy customer.", name: "Their name", role: "Their role" }),
  form: () => ({ type: "form", heading: "Get in touch", line: "", formId: "" }),
  booking: () => ({ type: "booking", heading: "Book a time", line: "Pick a time that works for you.", button: "See times", meetingTypeId: "" }),
  newsletter: () => ({ type: "newsletter", heading: "Get the newsletter", line: "New posts in your inbox.", formId: "" }),
  button: () => ({ type: "button", label: "Learn more", link: "" }),
  footer: () => ({ type: "footer", text: "" }),
};

/** A new block of a type with its starting words. */
export function newBlock<K extends BlockType>(type: K): BlockOf<K> {
  return { ...DEFAULTS[type](), id: newId() } as BlockOf<K>;
}

/** The page a new page starts from when Tia can't write one: a hero, three points, a form and a footer. */
export function blankDoc(): PageDoc {
  return { v: 1, blocks: [newBlock("hero"), newBlock("points"), newBlock("form"), newBlock("footer")] };
}

/** A copy of a block with a new id (Duplicate). */
export const copyBlock = (b: Block): Block => ({ ...b, id: newId() });

/** Move the block at `from` up (-1) or down (1). Out of range leaves the list as it is. */
export function moveBlock(blocks: Block[], from: number, by: -1 | 1): Block[] {
  const to = from + by;
  if (from < 0 || from >= blocks.length || to < 0 || to >= blocks.length) return blocks;
  return blocks.map((b, i) => {
    if (i === from) return blocks[to];
    if (i === to) return blocks[from];
    return b;
  });
}

export type Problem = { id: string; text: string };

/** What has to change before the page can go live: one line per block that needs something, empty when it's ready. */
export function checkDoc(doc: PageDoc): Problem[] {
  if (doc.blocks.length === 0) return [{ id: "", text: "Add a block before you publish." }];
  const hasForm = doc.blocks.some((b) => b.type === "form");
  const hasBooking = doc.blocks.some((b) => b.type === "booking");
  const linkProblem = (link: Link) => {
    if (link === LINK_FORM && !hasForm) return "This button goes to a form. Add a form block.";
    if (link === LINK_BOOKING && !hasBooking) return "This button goes to a booking block. Add one.";
    return "";
  };
  const one = (b: Block): string => {
    if (b.type === "hero" && !b.heading.trim()) return "Add a heading.";
    if (b.type === "hero") return b.button.trim() ? linkProblem(b.link) : "";
    if (b.type === "picture") return b.url ? "" : "Add a picture or remove this block.";
    if (b.type === "form") return b.formId ? "" : "Pick a form for this block.";
    if (b.type === "booking") return b.meetingTypeId ? "" : "Pick a meeting for this block.";
    if (b.type === "newsletter") return b.formId ? "" : "Pick a signup form for this block.";
    if (b.type === "button") return b.label.trim() && b.link ? linkProblem(b.link) : "Add the button's words and where it goes.";
    if (b.type === "quote") return b.quote.trim() ? "" : "Add the quote.";
    return "";
  };
  return doc.blocks.flatMap((b) => {
    const text = one(b);
    return text ? [{ id: b.id, text }] : [];
  });
}

// What isn't allowed in an address: "Spring Sale!" has " " and "!" to swap for dashes; "spring-sale" has none.
// https://regex101.com/?regex=%5B%5Ea-z0-9%5D%2B&testString=spring%20sale!
const NOT_SLUG = /[^a-z0-9]+/g;
// Dashes at either end: "-sale-" matches both; "sale" doesn't.
// https://regex101.com/?regex=%5E-%2B%7C-%2B%24&testString=-sale-
const EDGE_DASHES = /^-+|-+$/g;
// A page address: 3 to 60 lowercase letters, numbers and dashes, with a letter or number at each end. "spring-sale"
// matches; "-sale" and "ab" don't. https://regex101.com/?regex=%5E%5Ba-z0-9%5D%5Ba-z0-9-%5D%7B1%2C58%7D%5Ba-z0-9%5D%24&testString=spring-sale
const SLUG_OK = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;

/** An address from any words: "Spring Sale!" → "spring-sale". May be too short to use; see slugProblem. */
export function cleanSlug(raw: unknown): string {
  return str(raw, LINK_MAX).toLowerCase().replace(NOT_SLUG, "-").replace(EDGE_DASHES, "").slice(0, SLUG_MAX).replace(EDGE_DASHES, "");
}

/** Why an address can't be used, or "" when it can. */
export function slugProblem(slug: string): string {
  if (slug.length < SLUG_MIN || slug.length > SLUG_MAX || !SLUG_OK.test(slug)) return "Use 3 to 60 lowercase letters, numbers and dashes for the address.";
  return "";
}

/** The page's public path. */
export const pagePath = (slug: string) => `/l/${slug}`;
