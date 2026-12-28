// The email document (docs/design-system.md Part 4.1): sections of columns of blocks, with the email's own styles and
// classes keyed by element id (as forms do), on a brand kit's design system. HTML is made from it by compile.ts; the
// document is what people, the builder and the AI edit. `readEmailDoc` keeps only known blocks, safe links, clean
// rich text and checked styles, within the limits, so anything saved or sent has been through it. Runs in the
// browser and on the server.

import { readEmailStyles, readSystem, allVariables, varKinds, type DesignSystem, type EmailStyles } from "../model.ts";
import type { Tokens } from "../../forms/brand.ts";
import { cleanHtml, safeHref } from "./html.ts";
import { BLOCK_TYPES, type BlockType } from "./parts.ts";
import { isUuid } from "../../uuid.ts";
import { widgetDef } from "./widgets.ts";

export const EMAIL_LIMITS = { sections: 40, columns: 4, blocks: 200, text: 20_000, html: 50_000, heading: 500, label: 80, quote: 1000, items: 100, item: 500 };

/** The contact fields a condition can test: what the send knows about each person. */
export const COND_FIELDS = ["first_name", "last_name", "company", "title"] as const;
/** What a meeting's System email knew (Scheduling was removed): kept so saved emails that test them still read. */
export const MEETING_COND_FIELDS = ["meeting_link", "reschedule_link", "about", "answers", "old_time", "cancel_reason", "book_link", "open_times"] as const;
/**
 * What a newsletter reader also has at send time (docs/v4-kb.md): their email, tags (one string, comma between), plan
 * (paid or free) and custom fields as field.<key>. Emails that test these get them per message (200, reader_vars).
 */
export const READER_COND_FIELDS = ["email", "tags", "plan"] as const;
export type CondField = (typeof COND_FIELDS)[number] | (typeof MEETING_COND_FIELDS)[number] | (typeof READER_COND_FIELDS)[number] | `field.${string}` | `event.${string}`;
const ALL_COND_FIELDS: readonly CondField[] = [...COND_FIELDS, ...MEETING_COND_FIELDS, ...READER_COND_FIELDS];
// A custom field's key as a condition names it: "field.favorite_color" matches; "field.Bad Key" doesn't.
// https://regex101.com/?regex=%5Efield%5C.%5Ba-z0-9_%5D%7B1%2C40%7D%24&testString=field.favorite_color
const CUSTOM_FIELD = /^field\.[a-z0-9_]{1,40}$/;
// A detail the app sends with its event or API call: "event.days_left" matches; "event.bad key" doesn't.
// https://regex101.com/?regex=%5Eevent%5C.%5BA-Za-z0-9_%5D%7B1%2C60%7D%24&testString=event.days_left
const EVENT_FIELD = /^event\.[A-Za-z0-9_]{1,60}$/;
const EVENT = "event.";
export const isReaderField = (f: string) => (READER_COND_FIELDS as readonly string[]).includes(f) || CUSTOM_FIELD.test(f);
export type EmailCond = { field: CondField; op: "is" | "is_not" | "contains" | "not_contains" | "is_set" | "is_not_set"; value?: string };
/** The tests people pick in Show if. "not_contains" only comes from Show to and snippets' else and unless. */
export const COND_OPS: EmailCond["op"][] = ["is", "is_not", "contains", "is_set", "is_not_set"];
const ALL_COND_OPS: EmailCond["op"][] = [...COND_OPS, "not_contains"];
const NEGATE: Record<EmailCond["op"], EmailCond["op"]> = { is: "is_not", is_not: "is", contains: "not_contains", not_contains: "contains", is_set: "is_not_set", is_not_set: "is_set" };
/** The opposite test: what an else or unless shows to. */
export const negateCond = (c: EmailCond): EmailCond => ({ ...c, op: NEGATE[c.op] });

type Base = { id: string; showIf?: EmailCond; hideOn?: "phone" | "desktop" };
export type Align = "left" | "center" | "right";
export type SocialKind = "linkedin" | "x" | "facebook" | "instagram" | "youtube" | "github" | "website";
export const SOCIAL_KINDS: SocialKind[] = ["linkedin", "x", "facebook", "instagram", "youtube", "github", "website"];

export type Block = Base &
  (
    | { type: "heading"; text: string; level: 1 | 2 | 3 | 4 | 5 | 6 }
    | { type: "text"; html: string }
    | { type: "button"; label: string; url: string; align: Align; full?: boolean }
    | { type: "image"; src: string; alt: string; url?: string; width?: number; align: Align; loading?: "lazy" | "eager" }
    | { type: "logo"; src?: string; alt: string; url?: string; width: number; align: Align }
    | { type: "divider" }
    | { type: "spacer"; height: number }
    | { type: "list"; items: string[]; ordered: boolean }
    | { type: "quote"; text: string; cite?: string }
    | { type: "social"; links: { kind: SocialKind; url: string }[]; align: Align }
    | { type: "video"; url: string; thumb: string; alt: string }
    | { type: "product"; title: string; text?: string; price?: string; image?: string; url: string; button: string }
    | { type: "event"; title: string; when: string; where?: string; url: string; button: string }
    | { type: "meeting"; label: string; url: string; align: Align }
    | { type: "signature"; name: string; title?: string; company?: string; image?: string }
    | { type: "footer"; text?: string; address?: string }
    | { type: "html"; html: string }
    /** One of the blocks in widgets.ts (columns, caption, countdown, social post, show to, snippet and more). */
    | { type: "widget"; kind: string; props: Record<string, unknown> }
  );

export type Column = { id: string; width: number; blocks: Block[] };
/**
 * A section can be a component's (docs/design-system.md Part 2.4): its columns then come from the component when
 * the email is built, with `props` changing words, links and pictures of its blocks (by the component's block ids).
 * `columns` keeps the last copy, used if the component is deleted. `edit` marks a component being changed here:
 * its blocks are in `columns` under these ids, mapped back to the component's.
 */
export type ComponentUse = { id: string; props?: Record<string, Record<string, string>>; edit?: Record<string, string> };
export type Section = Base & { columns: Column[]; stackOnPhone: boolean; component?: ComponentUse };
export type EmailSettings = { width: 600 | 640 | 700; align: "center" | "left"; darkMode: "auto" | "off"; preheader: string; lang: string };
export type EmailDoc = {
  v: 1;
  /** The brand kit whose design system styles it; the workspace's first kit when unset. */
  kitId?: string;
  settings: EmailSettings;
  sections: Section[];
  /** Element id ("email" for the email's own parts) → classes, and → part styles. */
  classes?: Record<string, string[]>;
  styles?: Record<string, EmailStyles>;
};

// Reading --------------------------------------------------------------------------------------------------------------

const ID = /^[a-z0-9]{1,24}$/;
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").slice(0, max) : "");
const line = (v: unknown, max: number) => str(v, max).replace(/[\r\n]+/g, " ").trim();
const num = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.round(Math.min(hi, Math.max(lo, Number(v)))) : d);
const pick = <T extends string | number>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const href = (v: unknown) => safeHref(str(v, 2000)) ?? "";
const img = (v: unknown) => {
  const s = str(v, 1500).trim();
  return /^https:\/\/[^\s"'<>`]{4,1500}$/.test(s) ? s : "";
};
const ALIGNS = ["left", "center", "right"] as const;

/** Whether a condition still needs its value: "Company is" with nothing after it. An email doesn't send with one. */
export const lacksValue = (c: EmailCond) => c.op !== "is_set" && c.op !== "is_not_set" && !c.value?.trim();

/** A condition, made safe; undefined when it isn't one. One without its value stays, so its part never shows to everyone. */
export function readCond(raw: unknown): EmailCond | undefined {
  const r = obj(raw);
  if (!r) return undefined;
  const field = typeof r.field === "string" && (CUSTOM_FIELD.test(r.field) || EVENT_FIELD.test(r.field)) ? (r.field as CondField) : pick(r.field, ALL_COND_FIELDS, "" as CondField);
  const op = pick(r.op, ALL_COND_OPS, "" as EmailCond["op"]);
  if (!field || !op) return undefined;
  const value = line(r.value, 200);
  return { field, op, ...(op === "is_set" || op === "is_not_set" ? {} : { value }) };
}

function readBase(r: Record<string, unknown>, seen: Set<string>): Base | null {
  const id = str(r.id, 24);
  if (!ID.test(id) || seen.has(id) || id === "email") return null;
  seen.add(id);
  const showIf = readCond(r.showIf);
  const hideOn = r.hideOn === "phone" || r.hideOn === "desktop" ? r.hideOn : undefined;
  return { id, ...(showIf ? { showIf } : {}), ...(hideOn ? { hideOn } : {}) };
}

/** One block, made safe; null for an unknown type. `html` blocks stay only when `allowHtml` (owners). */
export function readBlock(raw: unknown, seen: Set<string>, allowHtml: boolean): Block | null {
  const r = obj(raw);
  if (!r) return null;
  const type = pick(r.type, BLOCK_TYPES, "" as BlockType);
  if (!type || (type === "html" && !allowHtml)) return null;
  const base = readBase(r, seen);
  if (!base) return null;
  const align = pick(r.align, ALIGNS, "left");
  switch (type) {
    case "heading":
      return { ...base, type, text: line(r.text, EMAIL_LIMITS.heading), level: pick(r.level, [1, 2, 3, 4, 5, 6] as const, 2) };
    case "text":
      return { ...base, type, html: cleanHtml(str(r.html, EMAIL_LIMITS.text), "rich") };
    case "button":
      return { ...base, type, label: line(r.label, EMAIL_LIMITS.label), url: href(r.url), align, ...(r.full === true ? { full: true } : {}) };
    case "image": {
      const url = href(r.url);
      const width = r.width === undefined ? undefined : num(r.width, 20, 1400, 600);
      const loading = r.loading === "lazy" || r.loading === "eager" ? r.loading : undefined;
      return { ...base, type, src: img(r.src), alt: line(r.alt, 300), align, ...(url ? { url } : {}), ...(width ? { width } : {}), ...(loading ? { loading } : {}) };
    }
    case "logo": {
      const url = href(r.url);
      const src = img(r.src);
      return { ...base, type, alt: line(r.alt, 300), width: num(r.width, 40, 400, 120), align, ...(src ? { src } : {}), ...(url ? { url } : {}) };
    }
    case "divider":
      return { ...base, type };
    case "spacer":
      return { ...base, type, height: num(r.height, 4, 200, 24) };
    case "list":
      return { ...base, type, items: (Array.isArray(r.items) ? r.items : []).slice(0, EMAIL_LIMITS.items).map((x) => line(x, EMAIL_LIMITS.item)), ordered: r.ordered === true };
    case "quote": {
      const cite = line(r.cite, 120);
      return { ...base, type, text: str(r.text, EMAIL_LIMITS.quote).trim(), ...(cite ? { cite } : {}) };
    }
    case "social":
      return {
        ...base,
        type,
        align,
        links: (Array.isArray(r.links) ? r.links : [])
          .slice(0, 8)
          .map((l) => obj(l))
          .filter((l): l is Record<string, unknown> => !!l)
          .map((l) => ({ kind: pick(l.kind, SOCIAL_KINDS, "website"), url: href(l.url) }))
          .filter((l) => l.url),
      };
    case "video":
      return { ...base, type, url: href(r.url), thumb: img(r.thumb), alt: line(r.alt, 300) };
    case "product": {
      const text = str(r.text, 600).trim();
      const price = line(r.price, 40);
      const image = img(r.image);
      return { ...base, type, title: line(r.title, 120), url: href(r.url), button: line(r.button, 60) || "View", ...(text ? { text } : {}), ...(price ? { price } : {}), ...(image ? { image } : {}) };
    }
    case "event": {
      const where = line(r.where, 200);
      // An empty button (set on purpose) leaves the card without one, as on a meeting's System email.
      return { ...base, type, title: line(r.title, 120), when: line(r.when, 120), url: href(r.url), button: r.button === "" ? "" : line(r.button, 60) || "Register now", ...(where ? { where } : {}) };
    }
    case "meeting":
      return { ...base, type, label: line(r.label, EMAIL_LIMITS.label) || "Book a meeting", url: href(r.url), align };
    case "signature": {
      const title = line(r.title, 120);
      const company = line(r.company, 120);
      const image = img(r.image);
      return { ...base, type, name: line(r.name, 120), ...(title ? { title } : {}), ...(company ? { company } : {}), ...(image ? { image } : {}) };
    }
    case "footer": {
      const text = str(r.text, 500).trim();
      const address = line(r.address, 300);
      return { ...base, type, ...(text ? { text } : {}), ...(address ? { address } : {}) };
    }
    case "html":
      return { ...base, type, html: cleanHtml(str(r.html, EMAIL_LIMITS.html), "block") };
    case "widget": {
      const def = widgetDef(str(r.kind, 40));
      if (!def || (def.ownerOnly && !allowHtml)) return null;
      return { ...base, type, kind: def.kind, props: def.read(obj(r.props) ?? {}) };
    }
  }
}

/** A section's columns, made safe; widths add up to 100. `count` keeps the email's block total under the limit. */
export function readColumns(raw: unknown, seen: Set<string>, allowHtml: boolean, count: { blocks: number }): Column[] {
  const columns: Column[] = [];
  for (const c of Array.isArray(raw) ? raw.slice(0, EMAIL_LIMITS.columns) : []) {
    const co = obj(c);
    if (!co) continue;
    const id = str(co.id, 24);
    if (!ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    const list: Block[] = [];
    for (const b of Array.isArray(co.blocks) ? co.blocks : []) {
      if (count.blocks >= EMAIL_LIMITS.blocks) break;
      const block = readBlock(b, seen, allowHtml);
      if (block) {
        list.push(block);
        count.blocks++;
      }
    }
    columns.push({ id, width: num(co.width, 10, 100, 100), blocks: list });
  }
  const total = columns.reduce((n, c) => n + c.width, 0);
  let left = 100;
  columns.forEach((c, i) => {
    c.width = i === columns.length - 1 ? left : Math.max(10, Math.round((c.width / total) * 100));
    left -= c.width;
  });
  return columns;
}

/** The words, links and pictures a component's use may change, by block type. */
export const PROP_KEYS: Partial<Record<BlockType, string[]>> = {
  heading: ["text"],
  text: ["html"],
  button: ["label", "url"],
  meeting: ["label", "url"],
  image: ["src", "alt", "url"],
  logo: ["src", "alt", "url"],
  quote: ["text", "cite"],
  product: ["title", "text", "price", "image", "url", "button"],
  event: ["title", "when", "where", "url", "button"],
  signature: ["name", "title", "company", "image"],
  footer: ["text", "address"],
  video: ["url", "thumb", "alt"],
};
const PROP_NAMES = /* @__PURE__ */ new Set(/* @__PURE__ */ Object.values(PROP_KEYS).flat());

function readUse(raw: unknown): ComponentUse | undefined {
  const r = obj(raw);
  const id = str(r?.id, 24);
  if (!r || !ID.test(id)) return undefined;
  const props: Record<string, Record<string, string>> = {};
  for (const [bid, p] of Object.entries(obj(r.props) ?? {}).slice(0, 60)) {
    const po = obj(p);
    if (!ID.test(bid) || !po) continue;
    const keep = Object.fromEntries(Object.entries(po).filter(([k, v]) => PROP_NAMES.has(k) && typeof v === "string").map(([k, v]) => [k, str(v, k === "html" ? EMAIL_LIMITS.text : 2000)]));
    if (Object.keys(keep).length) props[bid] = keep;
  }
  const edit = Object.fromEntries(Object.entries(obj(r.edit) ?? {}).filter(([a, b]) => ID.test(a) && typeof b === "string" && ID.test(b)).slice(0, 200)) as Record<string, string>;
  return { id, ...(Object.keys(props).length ? { props } : {}), ...(Object.keys(edit).length ? { edit } : {}) };
}

const DEFAULT_SETTINGS: EmailSettings = { width: 600, align: "center", darkMode: "auto", preheader: "", lang: "en" };

/**
 * An email document as saved or edited, made safe. With a design system, element styles keep only variables it has;
 * `allowHtml` keeps HTML blocks (only owners may add them; the server decides).
 */
export function readEmailDoc(raw: unknown, opts: { system?: DesignSystem; tokens?: Partial<Tokens>; allowHtml?: boolean } = {}): EmailDoc {
  const r = obj(raw) ?? {};
  const st = obj(r.settings) ?? {};
  const settings: EmailSettings = {
    width: pick(st.width, [600, 640, 700] as const, 600),
    align: pick(st.align, ["center", "left"] as const, "center"),
    darkMode: pick(st.darkMode, ["auto", "off"] as const, "auto"),
    preheader: line(st.preheader, 200),
    lang: /^[a-z]{2}(-[A-Z]{2})?$/.test(str(st.lang, 5)) ? str(st.lang, 5) : DEFAULT_SETTINGS.lang,
  };
  const seen = new Set<string>();
  const count = { blocks: 0 };
  const sections: Section[] = [];
  for (const s of Array.isArray(r.sections) ? r.sections.slice(0, EMAIL_LIMITS.sections) : []) {
    const so = obj(s);
    if (!so) continue;
    const base = readBase(so, seen);
    if (!base) continue;
    const columns = readColumns(so.columns, seen, !!opts.allowHtml, count);
    if (!columns.length) continue;
    const component = readUse(so.component);
    sections.push({ ...base, columns, stackOnPhone: so.stackOnPhone !== false, ...(component ? { component } : {}) });
  }
  const ids = new Set([...seen, "email"]);
  const vars = opts.system ? varKinds(allVariables(opts.system, opts.tokens)) : undefined;
  const classIds = opts.system?.email ? new Set(opts.system.email.classes.map((c) => c.id)) : null;
  const classes: Record<string, string[]> = {};
  for (const [el, list] of Object.entries(obj(r.classes) ?? {})) {
    if (!ids.has(el) || !Array.isArray(list)) continue;
    const picked = [...new Set(list.filter((c): c is string => typeof c === "string" && ID.test(c) && (!classIds || classIds.has(c))))].slice(0, 6);
    if (picked.length) classes[el] = picked;
  }
  const styles: Record<string, EmailStyles> = {};
  for (const [el, ps] of Object.entries(obj(r.styles) ?? {})) {
    if (!ids.has(el)) continue;
    const clean = readEmailStyles(ps, vars);
    if (Object.keys(clean).length) styles[el] = clean;
  }
  const kitId = typeof r.kitId === "string" && isUuid(r.kitId) ? r.kitId : undefined;
  return {
    v: 1,
    ...(kitId ? { kitId } : {}),
    settings,
    sections,
    ...(Object.keys(classes).length ? { classes } : {}),
    ...(Object.keys(styles).length ? { styles } : {}),
  };
}

// Making ---------------------------------------------------------------------------------------------------------------

export const newEmailId = () => Math.random().toString(36).slice(2, 10).padEnd(8, "0");

/** A new block of a type, with words to start from. */
export function newBlock(type: BlockType, id = newEmailId()): Block {
  const raw: Record<BlockType, Record<string, unknown>> = {
    heading: { text: "A clear headline", level: 2 },
    text: { html: "<p>Write something worth reading.</p>" },
    button: { label: "Learn more", url: "https://", align: "left" },
    image: { src: "", alt: "", align: "center" },
    logo: { alt: "Logo", width: 120, align: "left" },
    divider: {},
    spacer: { height: 24 },
    list: { items: ["First point", "Second point"], ordered: false },
    quote: { text: "Add a customer testimonial here.", cite: "Name, Company" },
    social: { links: [], align: "center" },
    video: { url: "", thumb: "", alt: "Watch the video" },
    product: { title: "Product name", text: "Short product description.", url: "https://", button: "View" },
    event: { title: "Event name", when: "Thursday, 10am", url: "https://", button: "Register now" },
    meeting: { label: "Book a meeting", url: "https://", align: "left" },
    signature: { name: "Your name", title: "Your title" },
    footer: {},
    html: { html: "" },
    widget: { kind: "caption", props: {} },
  };
  return { id, type, ...raw[type] } as Block;
}

export function newSection(blocks: Block[] = [], id = newEmailId()): Section {
  return { id, stackOnPhone: true, columns: [{ id: newEmailId(), width: 100, blocks }] };
}

export function emptyEmailDoc(): EmailDoc {
  return { v: 1, settings: { ...DEFAULT_SETTINGS }, sections: [newSection([newBlock("heading"), newBlock("text"), newBlock("button")]), newSection([newBlock("footer")])] };
}

/** Today's simple email (subject, preheader, paragraphs, one button) as a document, so it opens in the builder. */
export function docFromBody(body: { preheader: string; paragraphs: string[]; cta_label: string; cta_url: string }): EmailDoc {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const paras = body.paragraphs.map((p) => p.trim()).filter(Boolean);
  const blocks: Block[] = paras.length ? [{ id: newEmailId(), type: "text", html: paras.map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("") }] : [];
  if (body.cta_label.trim() && body.cta_url.trim()) blocks.push({ id: newEmailId(), type: "button", label: body.cta_label.trim(), url: safeHref(body.cta_url) ?? "", align: "left" });
  // A blank email has a place to type.
  if (!blocks.length) blocks.push({ id: newEmailId(), type: "text", html: "<p><br></p>" });
  return { v: 1, settings: { ...DEFAULT_SETTINGS, preheader: body.preheader.trim().slice(0, 200) }, sections: [newSection(blocks)] };
}

/** Every element in order: the sections, their columns and blocks. */
export function* elements(doc: EmailDoc): Generator<{ id: string; kind: BlockType | "section" | "column"; block?: Block; section: Section }> {
  for (const s of doc.sections) {
    yield { id: s.id, kind: "section", section: s };
    for (const c of s.columns) {
      yield { id: c.id, kind: "column", section: s };
      for (const b of c.blocks) yield { id: b.id, kind: b.type, block: b, section: s };
    }
  }
}

/** A new widget block of a kind (widgets.ts), with its starting values. */
export function newWidget(kind: string, id = newEmailId()): Block {
  const def = widgetDef(kind);
  return { id, type: "widget", kind, props: def ? def.read(def.defaults()) : {} };
}

/** Whether a condition holds for one person. Missing values are empty. Tags hold one tag each, so "contains" and
 * "is" ask whether the person has that tag. */
export function condHolds(c: EmailCond, vars: Record<string, string | null | undefined>): boolean {
  // A transactional send holds its details without the prefix (dataKey in workflows/merge.ts).
  const v = (vars[c.field] ?? (c.field.startsWith(EVENT) ? vars[c.field.slice(EVENT.length)] : undefined) ?? "").trim().toLowerCase();
  const want = (c.value ?? "").trim().toLowerCase();
  const has = c.field === "tags" ? v.split(",").some((t) => t.trim() === want) : !!want && v.includes(want);
  switch (c.op) {
    case "is":
      return c.field === "tags" ? has : v === want;
    case "is_not":
      return c.field === "tags" ? !has : v !== want;
    case "contains":
      return has;
    case "not_contains":
      return !has;
    case "is_set":
      return !!v;
    case "is_not_set":
      return !v;
  }
}

/** The design system an email uses, read safely from its brand kit's published design. */
export const emailSystem = (design: unknown, tokens: Partial<Tokens>) => readSystem(design, tokens);
