// The parts gallery emails are drawn from (docs/email-templates-plan.md). Each part is one idea (a brand band, a ticket,
// a price list, a bar chart) made of ordinary blocks, so people can edit every bit of it. Colors are brand variables
// only, with dark values for each, so an email turns into the workspace's own. `layoutOf` names the parts an email
// uses, in order, so the tests can keep neighbors different. Runs in the browser and on the server.

import type { EmailStyles } from "../../model.ts";
import { readEmailDoc, type Align, type Block, type Column, type EmailDoc, type Section } from "../doc.ts";
import { DARK } from "../look.ts";
import { GALLERY_PHOTOS, galleryPhotoUrl, SHAPES, type GalleryPhotoName, type PhotoShape } from "./photos.ts";
import { iconUrl, type IconName } from "./icons.ts";
import type { EmailTemplate } from "./types.ts";

export type Decls = Record<string, string>;
type Rules = { base?: Decls; "base:dark"?: Decls; phone?: Decls };

// What the email being made has collected so far; `build` starts it fresh.
let styles: Record<string, Record<string, Rules>> = {};
let trail: string[] = [];
let drawn: Section[][] = [];
let count = 0;
let seed = "g";
/** How `items` draws its lines: `line` with a rule between them, `card` in one tinted panel, `box` in an outlined one. */
export type ListLook = "line" | "card" | "box";
let listLook: ListLook = "line";
// Ids count up from the seed, so the same template always makes the same email, and each email Tia writes has its own.
const id = () => `${seed}${(++count).toString(36)}`;

export const put = (el: string, part: keyof EmailStyles, r: Rules) => {
  const was = (styles[el] ??= {})[part] ?? {};
  styles[el]![part] = { ...was, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...was[k as keyof Rules], ...v }])) };
};
const px = (o: Record<string, number>): Decls => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, `${v}px`]));
export const pad = (t: number, r = t, b = t, l = r): Decls => px({ "padding-top": t, "padding-right": r, "padding-bottom": b, "padding-left": l });
export const round = (r: number): Decls => px({ "border-top-left-radius": r, "border-top-right-radius": r, "border-bottom-left-radius": r, "border-bottom-right-radius": r });
export const edge = (side: "top" | "right" | "bottom" | "left", color = "$border", w = 1): Decls => ({ [`border-${side}-width`]: `${w}px`, [`border-${side}-style`]: "solid", [`border-${side}-color`]: color });
const box = (color: string, w: number): Decls => ({ ...edge("top", color, w), ...edge("right", color, w), ...edge("bottom", color, w), ...edge("left", color, w) });
/** Corners as round as the brand's own (square for a brand with square corners). */
export const SOFT: Decls = { "border-top-left-radius": "$radius", "border-top-right-radius": "$radius", "border-bottom-left-radius": "$radius", "border-bottom-right-radius": "$radius" };
export const CENTER: Decls = { "text-align": "center" };
export const RIGHT: Decls = { "text-align": "right" };
/** Words on the brand's button color. */
export const ON: Decls = { color: "$button-text" };

/** A link to fill in: opens nothing until the team adds theirs. */
const TODO_URL = "https://";
const linked = (label: string) => `<a href="${TODO_URL}">${label}</a>`;

// Blocks ---------------------------------------------------------------------------------------------------------------

export type Look = { s?: Decls; dark?: Decls; phone?: Decls };
const TITLE_DARK = { color: DARK.title };

/** The room a title has across a phone, in pixels. */
const PHONE = 342;
/** A title's last two words stay together, so a line never ends with one alone, unless the pair is too wide for a phone and would break inside a word. */
const together = (s: string, phone: number) => (s.split(" ").length > 3 ? s.replace(/(\S+) (\S{1,12})$/, (all, a: string, b: string) => (all.length * phone * 0.56 <= PHONE ? `${a}\u00a0${b}` : all)) : s);

/** How big a title can go: short ones fill the space, and the longest word always fits a phone. */
export const fit = (words: string, most = 56) => Math.min(most, words.length <= 20 ? 56 : words.length <= 34 ? 48 : words.length <= 48 ? 42 : 38);
const longest = (words: string) => Math.max(...words.split(/\s+/).map((w) => w.length));

export function heading(text: string, size: number, level: 1 | 2 | 3, o: Look = {}): Block {
  const big = size >= 34;
  const phone = big ? Math.round(size > 90 ? size * 0.6 : Math.min(size * 0.78, PHONE / (longest(text) * 0.62))) : size;
  const b: Block = { id: id(), type: "heading", text: size >= 28 ? together(text, phone) : text, level };
  put(b.id, "heading", {
    base: { "font-size": `${size}px`, "line-height": big ? "1.08" : "1.28", "font-weight": "700", "letter-spacing": `${big ? -(size / 36).toFixed(1) : size >= 22 ? -0.4 : 0}px`, ...o.s },
    "base:dark": o.dark ?? TITLE_DARK,
    ...(o.phone || big ? { phone: { ...(big ? { "font-size": `${phone}px` } : {}), ...o.phone } } : {}),
  });
  return b;
}
export function text(html: string | string[], o: Look = {}): Block {
  const b: Block = { id: id(), type: "text", html: (Array.isArray(html) ? html : [html]).map((p) => `<p>${p}</p>`).join("") };
  put(b.id, "text", { base: { "font-size": "16px", "line-height": "1.65", ...o.s }, "base:dark": o.dark ?? { color: DARK.text }, ...(o.phone ? { phone: o.phone } : {}) });
  put(b.id, "link", { base: { color: "$accent", "font-weight": "600" }, "base:dark": { color: "$accent-dark" } });
  return b;
}
export const small = (html: string, o: Look = {}) => text(html, { ...o, s: { "font-size": "14px", "line-height": "1.5", color: "$muted", ...o.s }, dark: o.dark ?? { color: DARK.muted } });
export const onBand = (html: string | string[], s: Decls = {}) => {
  const b = text(html, { s: { ...ON, ...s }, dark: ON });
  put(b.id, "link", { base: ON, "base:dark": ON });
  return b;
};
/** A gallery photo by name, or any picture with words for what it shows. */
export type Pic = GalleryPhotoName | { src: string; alt: string };
export function picture(photo: Pic, shape: PhotoShape, width: number, s: Decls = {}): Block {
  const b: Block = { id: id(), type: "image", ...(typeof photo === "string" ? { src: galleryPhotoUrl(photo, shape), alt: GALLERY_PHOTOS[photo].alt } : { src: photo.src, alt: photo.alt }), width, align: "center" };
  // A photo beside words is small on a computer and fills the screen's width on a phone.
  put(b.id, "image", { ...(Object.keys(s).length ? { base: s } : {}), ...(width < 300 ? { phone: { "max-width": "100%" } } : {}) });
  return b;
}
export function button(label: string, o: { band?: boolean; align?: Align } = {}): Block {
  const b: Block = { id: id(), type: "button", label, url: TODO_URL, align: o.align ?? "left" };
  put(b.id, "button", {
    base: { ...pad(15, 28), "font-weight": "600", ...(o.band ? { "background-color": "$button-text", color: "$button-bg" } : {}) },
    ...(o.band ? {} : { "base:dark": { "background-color": "$button-bg-dark", color: "$button-text-dark" } }),
  });
  return b;
}
export const gap = (height: number): Block => ({ id: id(), type: "spacer", height });
export const wordmark = (align: Align = "left", band = false): Block => {
  const b: Block = { id: id(), type: "logo", alt: "Logo", width: 130, align };
  put(b.id, "image", { base: band ? ON : { color: "$text" }, "base:dark": band ? ON : TITLE_DARK });
  return b;
};

// Sections -------------------------------------------------------------------------------------------------------------

export const col = (width: number, ...blocks: Block[]): Column => ({ id: id(), width, blocks });
/** `keep` holds columns side by side on a phone. */
export function section(s: Decls, columns: Column[], o: { keep?: boolean; dark?: Decls; phone?: Decls } = {}): Section {
  const out: Section = { id: id(), columns, stackOnPhone: !o.keep };
  const base = { ...pad(0, 40), ...s };
  put(out.id, "section", { base, ...(o.dark ? { "base:dark": o.dark } : {}), phone: { "padding-left": base["padding-left"] === "0px" ? "0px" : "24px", "padding-right": base["padding-right"] === "0px" ? "0px" : "24px", ...o.phone } });
  return out;
}
export const one = (s: Decls, blocks: Block[], o: Parameters<typeof section>[2] = {}) => section(s, [col(100, ...blocks)], o);
const BLEED = pad(0, 0);
export const BAND: Decls = { "background-color": "$button-bg" };
export const TINT: Decls = { "background-color": "$tint" };
export const TINT_DARK: Decls = { "background-color": "$tint-dark" };
/** The brand's color behind a few characters: a step's number, a tick. */
const dot = (word: string, size: number, font: number): Block => {
  const b = text(word, { s: { ...BAND, ...ON, ...CENTER, ...round(size / 2), width: `${size}px`, "font-size": `${font}px`, "line-height": `${size}px`, "font-weight": "700" }, dark: { "background-color": "$button-bg-dark", color: "$button-text-dark" } });
  return b;
};
/** Sections as one panel with room around it and the brand's corners. */
export const panel = (...s: Section[]): Section[] => {
  s.forEach((x, i) => {
    const up = i === 0 ? "$radius" : "0px", down = i === s.length - 1 ? "$radius" : "0px";
    put(x.id, "section", {
      base: { "margin-left": "40px", "margin-right": "40px", ...(i ? {} : { "margin-top": "12px" }), ...(i < s.length - 1 ? {} : { "margin-bottom": "18px" }), "padding-left": "28px", "padding-right": "28px", "border-top-left-radius": up, "border-top-right-radius": up, "border-bottom-left-radius": down, "border-bottom-right-radius": down },
      phone: { "margin-left": "24px", "margin-right": "24px", "padding-left": "20px", "padding-right": "20px" },
    });
  });
  return s;
};
export const part = (name: string, ...s: Section[]): Section[] => (trail.push(name), drawn.push(s), s);

// Parts ----------------------------------------------------------------------------------------------------------------

/** A line of the brand's color along the top of the email. */
const STRIPE = edge("top", "$button-bg", 6);
const STRIPE_DARK: Decls = { "border-top-color": "$button-bg-dark" };
/** The logo, with a word or two on the right (an issue, a date). */
export const top = (right?: string) =>
  right
    ? part("top2", section({ ...pad(26, 40, 24), ...STRIPE }, [col(56, wordmark()), col(44, small(right, { s: { ...RIGHT, "padding-top": "3px", "font-weight": "600", color: "$accent" }, dark: { color: "$accent-dark" } }))], { keep: true, dark: STRIPE_DARK }))
    : part("top", one({ ...pad(26, 40, 22), ...STRIPE }, [wordmark()], { dark: STRIPE_DARK }));
/** The logo in the middle. */
export const topMid = () => part("topMid", one(pad(32, 40, 18), [wordmark("center")]));

/** A big title, with a softer line under it. */
export const title = (words: string, lead?: string, o: { size?: number; mid?: boolean } = {}) =>
  part(
    `title${o.mid ? "Mid" : ""}${(o.size ?? 40) >= 50 ? "Big" : ""}`,
    one(pad(12, 40, 26), [heading(words, Math.max(o.size ?? 0, fit(words)), 1, { s: o.mid ? CENTER : {} }), ...(lead ? [gap(14), text(lead, { s: { "font-size": "18px", "line-height": "1.55", color: "$muted", ...(o.mid ? CENTER : {}) }, dark: { color: DARK.muted } })] : [])]),
  );

/** The email opens on the brand's color: logo, a title and the one step. `huge` makes a short title (20% off) fill it. */
export const band = (words: string, o: { lead?: string; button?: string; note?: string; huge?: boolean; left?: boolean } = {}) => {
  const c = o.left ? {} : CENTER;
  const align: Align = o.left ? "left" : "center";
  return part(
    o.huge ? "bandHuge" : o.left ? "bandLeft" : "band",
    one({ ...BAND, ...pad(32, o.huge ? 24 : 40, 40) }, [
      wordmark(align, true),
      gap(o.huge ? 30 : 34),
      heading(words, o.huge ? (words.length > 6 ? 116 : 138) : fit(words, 52), 1, { s: { ...ON, ...c, ...(o.huge ? { "line-height": "0.95", "letter-spacing": "-5px" } : {}) }, dark: ON, ...(o.huge ? { phone: { "letter-spacing": "-3px", "font-size": words.length > 6 ? "66px" : "80px" } } : {}) }),
      ...(o.lead ? [gap(o.huge ? 20 : 14), onBand(o.lead, { "font-size": "18px", "line-height": "1.55", ...c })] : []),
      ...(o.button ? [gap(24), button(o.button, { band: true, align })] : []),
      ...(o.note ? [gap(16), onBand(o.note, { "font-size": "15px", ...c })] : []),
    ]),
  );
};

/** A photo from edge to edge. */
export const photo = (name: Pic, shape: PhotoShape = "photo") => part(`photo-${shape}`, one(BLEED, [picture(name, shape, 600)]));
/** A photo with room around it. */
export const framed = (name: Pic, shape: PhotoShape = "photo") => part(`framed-${shape}`, one(pad(6, 40, 12), [picture(name, shape, 520, SOFT)]));
/** Two photos side by side. */
export const pair = (a: GalleryPhotoName, b: GalleryPhotoName) =>
  part("pair", section(pad(8, 40, 12), [col(50, picture(a, "square", 254, { ...SOFT, "margin-right": "6px" })), col(50, picture(b, "square", 254, { ...SOFT, "margin-left": "6px" }))], { keep: true }));

/** Paragraphs, like a letter. `**words**` isn't read: use <strong>. */
export const say = (...paras: string[]) => part("say", one(pad(18, 40, 14), [text(paras, { s: { "font-size": "17px" } })]));
/** A small heading with a paragraph or two. */
export const about = (head: string, ...paras: string[]) => part("about", one(pad(18, 40, 14), [heading(head, 25, 2, { s: { "margin-bottom": "8px" } }), ...(paras.length ? [text(paras)] : [])]));
/** The main step. */
export const act = (label: string, note?: string, mid = false) => part(mid ? "actMid" : "act", one(pad(12, 40, 26), [button(label, { align: mid ? "center" : "left" }), ...(note ? [gap(12), small(note, { s: mid ? CENTER : {} })] : [])]));
/** A second step, as a link. */
export const link = (label: string) => part("link", one(pad(4, 40, 22), [text(linked(label))]));

/** A photo beside words. */
export const split = (name: Pic, head: string, words: string, more?: string, flip = false) => {
  const pic = () => col(42, picture(name, "tall", 218, SOFT));
  const said = () => col(48, heading(head, 26, 2, { s: { "margin-bottom": "8px" } }), text(words), ...(more ? [gap(10), text(linked(more))] : []));
  return part(flip ? "splitFlip" : "split", section(pad(26, 40, 26), flip ? [said(), col(10, gap(18)), pic()] : [pic(), col(10, gap(18)), said()]));
};

/** Two to four numbers with a word under each. */
export const facts = (...items: [string, string][]) => part("facts", section(pad(20, 40, 20), items.map(([n, w]) => col(Math.floor(100 / items.length), heading(n, items.length > 3 ? 26 : 34, 3, { s: { ...edge("top", "$accent", 3), "padding-top": "14px", "margin-right": "14px" }, dark: { ...TITLE_DARK, "border-top-color": "$accent-dark" }, phone: { "font-size": "23px" } }), small(w, { s: { "padding-top": "2px", "padding-right": "14px" } }))), { keep: true }));
/** The same, on the brand's color. */
export const factsBand = (...items: [string, string][]) =>
  part("factsBand", ...panel(section({ ...BAND, ...pad(30, 40) }, items.map(([n, w]) => col(Math.floor(100 / items.length), heading(n, items.length > 3 ? 27 : 36, 3, { s: ON, dark: ON, phone: { "font-size": "25px" } }), onBand(w, { "font-size": "14px", "line-height": "1.45", "padding-right": "10px" }))), { keep: true })));
/** One number that carries the email. */
export const number = (n: string, words: string) => part("number", one(pad(6, 40, 18), [heading(n, 104, 2, { s: { color: "$accent", "line-height": "1" }, dark: { color: "$accent-dark" } }), gap(6), text(words, { s: { "font-size": "19px", "line-height": "1.5" } })]));

export type Row = [title: string, words: string, right?: string, was?: string];
/** Lines with a price, a time or a date on the right. */
export const rows = (head: string | null, items: Row[]) =>
  part(
    "rows",
    ...(head ? [one(pad(26, 40, 16), [heading(head, 27, 2)])] : []),
    ...items.map(([a, b, r, was], i) => {
      const left = [heading(a, 18, 3, { s: { "margin-bottom": "2px" } }), small(b, { s: { "font-size": "15px" } })];
      const cols = r ? [col(72, ...left), col(28, heading(r, 18, 3, { s: RIGHT }), ...(was ? [small(`<s>${was}</s>`, { s: RIGHT })] : []))] : [col(100, ...left)];
      return section({ ...pad(17, 40), ...(head && !i ? edge("top", "$accent", 2) : edge("top")) }, cols, { keep: true, dark: { "border-top-color": head && !i ? "$accent-dark" : DARK.line } });
    }),
  );
export type Item = [icon: IconName, title: string, words: string, right?: string];
/** Lines with an icon each, and a time or a week on the right. The tile keeps its light tint in dark mode, under a dark icon. */
export const items = (head: string, list: Item[]) => {
  const card = listLook === "card", boxed = listLook === "box";
  const tile = (name: IconName) => {
    const b: Block = { id: id(), type: "image", src: iconUrl(name), alt: "Icon", width: 22, align: "left" };
    put(b.id, "image", { base: { "background-color": card ? "$background" : "$tint", ...pad(9), ...round(9), "margin-top": "2px" }, "base:dark": { "background-color": card ? "$background" : "$tint" } });
    return b;
  };
  const lines = list.map(([icon, a, b, r], i) => {
    const last = i === list.length - 1;
    const words = [heading(a, 17, 3, { s: { "margin-bottom": "2px" } }), small(b, { s: { "font-size": "15px" } })];
    const cols = [col(card || boxed ? 17 : 15, tile(icon)), ...(r ? [col(card || boxed ? 59 : 63, ...words), col(card || boxed ? 24 : 22, small(r, { s: { ...RIGHT, "font-weight": "600", color: "$accent", "padding-top": "2px" }, dark: { color: "$accent-dark" } }))] : [col(card || boxed ? 83 : 85, ...words)])];
    const s: Decls = card
      ? { ...TINT, ...pad(i ? 9 : 24, 40, last ? 24 : 9) }
      : boxed
        ? { ...pad(i ? 14 : 20, 40, last ? 20 : 14), ...edge("left"), ...edge("right"), ...edge("top"), ...(last ? edge("bottom") : {}) }
        : { ...pad(16, 40), ...edge("top") };
    const line = { "border-top-color": DARK.line, "border-right-color": DARK.line, "border-bottom-color": DARK.line, "border-left-color": DARK.line };
    return section(s, cols, { keep: true, dark: card ? TINT_DARK : line });
  });
  return part(`items-${listLook}`, one(pad(24, 40, 14), [heading(head, 24, 2)]), ...(card || boxed ? panel(...lines) : lines));
};
/** A printed menu: names, what's in them, prices, all in the middle. */
export const menu = (items: [string, string, string][]) =>
  part("menu", one(pad(30, 60, 8), items.flatMap(([a, b, c]) => [heading(a, 25, 3, { s: CENTER }), text(b, { s: { ...CENTER, "font-size": "15px", color: "$muted", "margin-top": "4px" }, dark: { color: DARK.muted } }), text(c, { s: { ...CENTER, "font-weight": "600", color: "$accent", "margin-top": "2px", "margin-bottom": "22px" }, dark: { color: "$accent-dark" } })])));
/** Numbered steps, for things that happen in order. */
export const steps = (head: string | null, items: [string, string][]) =>
  part("steps", ...(head ? [one(pad(22, 40, 18), [heading(head, 27, 2)])] : []), ...items.map(([a, b], i) => section(pad(4, 40, 20), [col(14, dot(String(i + 1), 36, 16)), col(86, heading(a, 18, 3, { s: { "margin-bottom": "2px" } }), text(b))], { keep: true })));
/** Things to tick off, each with a check mark. */
export const checks = (head: string | null, items: string[]) =>
  part("checks", ...panel(one({ ...TINT, ...pad(28, 40, head ? 0 : 6) }, head ? [heading(head, 24, 2), gap(16)] : [gap(1)], { dark: TINT_DARK }), ...items.map((w, i) => section({ ...TINT, ...pad(0, 40, i === items.length - 1 ? 28 : 12) }, [col(10, dot("✓", 24, 14)), col(90, text(w, { s: { "line-height": "1.5" } }))], { keep: true, dark: TINT_DARK }))));
/** A date like a calendar page, beside the details. */
export const ticket = (month: string, day: string, head: string, when: string, where: string, go?: string) => {
  const cell = (words: string, s: Decls) => onBand(words, { ...BAND, ...CENTER, ...s });
  const m = cell(month, { "font-size": "15px", "line-height": "1.2", "font-weight": "600", ...pad(12, 4, 0), "border-top-left-radius": "8px", "border-top-right-radius": "8px", "border-bottom-left-radius": "0px", "border-bottom-right-radius": "0px" });
  const d = cell(day, { "font-size": "44px", "line-height": "1.1", "font-weight": "700", ...pad(0, 4, 10), "border-bottom-left-radius": "8px", "border-bottom-right-radius": "8px" });
  for (const b of [m, d]) put(b.id, "text", { "base:dark": BAND });
  return part("ticket", ...panel(section({ ...TINT, ...pad(28, 40) }, [col(22, m, d), col(6, gap(1)), col(72, heading(head, 21, 2, { s: { "margin-bottom": "4px" } }), text([when, where].filter(Boolean).join("<br>"), { s: { "line-height": "1.55" } }), ...(go ? [gap(14), button(go)] : []))], { keep: true, dark: TINT_DARK })));
};
/** Someone's words, set large. */
export const quote = (words: string, who: string) => part("quote", ...panel(one({ ...TINT, ...pad(36, 40, 34) }, [text(`“${words}”`, { s: { ...CENTER, "font-family": "$heading-font", "font-size": "27px", "line-height": "1.35", "font-weight": "600", "letter-spacing": "-0.3px" }, dark: TITLE_DARK, phone: { "font-size": "23px" } }), gap(14), small(who, { s: { ...CENTER, "font-size": "15px", "font-weight": "600", color: "$accent" }, dark: { color: "$accent-dark" } })], { dark: TINT_DARK })));
/** A soft panel for the thing to notice. */
export const note = (head: string, words: string, more?: string) => part("note", ...panel(one({ ...TINT, ...pad(28, 40) }, [heading(head, 23, 2, { s: { "margin-bottom": "8px" } }), text(words), ...(more ? [gap(10), text(linked(more))] : [])], { dark: TINT_DARK })));
/** The brand's color again near the end, with the step. */
export const close = (head: string, words: string, go?: string) => part("close", ...panel(one({ ...BAND, ...pad(36, 40, 38) }, [heading(head, 32, 2, { s: { ...ON, "margin-bottom": "8px" }, dark: ON }), onBand(words), ...(go ? [gap(20), button(go, { band: true })] : [])])));
/** Names and amounts, with a total. */
export const receipt = (head: string, items: [string, string][], total?: [string, string]) => {
  const line = ([a, b]: [string, string], strong: boolean, last: boolean) => section({ ...TINT, ...pad(strong ? 16 : 5, 40, last ? 26 : strong ? 5 : 8), ...(strong ? edge("top") : {}) }, [col(66, text(strong ? `<strong>${a}</strong>` : a)), col(34, text(strong ? `<strong>${b}</strong>` : b, { s: RIGHT }))], { keep: true, dark: { ...TINT_DARK, ...(strong ? { "border-top-color": DARK.line } : {}) } });
  return part("receipt", ...panel(one({ ...TINT, ...pad(26, 40, 10) }, [heading(head, 23, 2)], { dark: TINT_DARK }), ...items.map((x, i) => line(x, false, !total && i === items.length - 1)), ...(total ? [line(total, true, true)] : [])));
};
/** A name and what it is, one to a line. The words on the right are often the longer ones, so they get the room. */
export const details = (head: string, items: [string, string][]) =>
  part(
    "details",
    ...panel(
      one({ ...TINT, ...pad(26, 40, 10) }, [heading(head, 23, 2)], { dark: TINT_DARK }),
      ...items.map(([a, b], i) =>
        section({ ...TINT, ...pad(5, 40, i === items.length - 1 ? 26 : 8) }, [col(38, text(a)), col(62, text(b, { s: RIGHT }))], { keep: true, dark: TINT_DARK }),
      ),
    ),
  );
/** Bars drawn from the numbers given; `share` is 0 to 100. */
export const bars = (head: string, items: [label: string, share: number, value: string][]) =>
  part(
    "bars",
    one(pad(24, 40, 12), [heading(head, 27, 2)]),
    ...items.map(([l, share, v]) => {
      const w = Math.min(68, Math.max(12, Math.round(share * 0.68)));
      const fill = onBand("&nbsp;", { ...BAND, "font-size": "14px", "line-height": "28px", ...round(6) });
      put(fill.id, "text", { "base:dark": BAND });
      const s = section(pad(2, 40, 14), [col(w, fill), col(100 - w, text(`<strong>${v}</strong>`, { s: { "font-size": "15px", "line-height": "28px", "padding-left": "10px" } }))], { keep: true });
      return [one(pad(0, 40), [small(l)]), s];
    }).flat(),
  );
/** A code to copy. */
export const code = (word: string, words: string) => part("code", one(pad(22, 40, 22), [text(word, { s: { ...CENTER, ...TINT, ...round(8), "border-top-width": "2px", "border-right-width": "2px", "border-bottom-width": "2px", "border-left-width": "2px", "border-top-style": "dashed", "border-right-style": "dashed", "border-bottom-style": "dashed", "border-left-style": "dashed", "border-top-color": "$accent", "border-right-color": "$accent", "border-bottom-color": "$accent", "border-left-color": "$accent", "font-family": "$heading-font", "font-size": "32px", "line-height": "1.3", "font-weight": "700", "letter-spacing": "2px", ...pad(18, 12) }, dark: { ...TINT_DARK, ...TITLE_DARK } }), gap(12), small(words, { s: CENTER })]));

export type Cell = [who: string, what: string, look?: "plain" | "open" | "full"];
/** A little timetable: up to four days, each with its cells. */
export const grid = (days: [string, ...Cell[]][]) =>
  part(
    "grid",
    ...panel(section(
      { ...TINT, ...pad(24, 34, 20, 40) },
      days.map(([d, ...cells]) =>
        col(
          Math.floor(100 / days.length),
          small(d, { s: { "font-weight": "600", "margin-bottom": "6px" } }),
          ...cells.map(([a, b, look = "plain"]) => {
            const shared = { ...round(6), "font-size": "14px", "line-height": "1.35", "margin-right": "6px", "margin-bottom": "6px" };
            const words = `<strong>${a}</strong><br>${b}`;
            if (look === "full") return text(words, { s: { ...shared, ...BAND, ...ON, ...pad(9, 8) }, dark: { "background-color": "$button-bg-dark", color: "$button-text-dark" } });
            if (look === "open") return text(words, { s: { ...shared, "background-color": "$background", color: "$accent", ...box("$accent", 2), ...pad(7, 6) }, dark: { "background-color": DARK.email, color: "$accent-dark" } });
            return text(words, { s: { ...shared, "background-color": "$background", ...pad(9, 8) }, dark: { "background-color": DARK.card, color: DARK.text } });
          }),
        ),
      ),
      { keep: true, dark: TINT_DARK },
    )),
  );
/** Two photos with a word on each: before and after, or two choices. */
export const versus = (a: [GalleryPhotoName, string, string], b: [GalleryPhotoName, string, string]) => {
  const side = ([name, head, words]: [GalleryPhotoName, string, string], m: Decls) => col(50, picture(name, "square", 254, { ...SOFT, ...m }), text(`<strong>${head}</strong><br>${words}`, { s: { "font-size": "15px", "line-height": "1.5", "margin-top": "12px", ...m } }));
  return part("versus", section(pad(20, 40, 20), [side(a, { "margin-right": "6px" }), side(b, { "margin-left": "6px" })], { keep: true }));
};
/** Answers to tap, two to four. */
export const answers = (head: string, items: string[]) =>
  part("answers", ...panel(one({ ...TINT, ...pad(28, 40, 14) }, [heading(head, 22, 2, { s: CENTER })], { dark: TINT_DARK }), section({ ...TINT, ...pad(0, 36, 28) }, items.map((w) => col(Math.floor(100 / items.length), text(linked(w), { s: { ...CENTER, ...round(8), "background-color": "$background", "font-size": "15px", "line-height": "1.3", ...pad(16, 4), "margin-left": "4px", "margin-right": "4px" }, dark: { "background-color": DARK.card, color: DARK.text } }))), { keep: true, dark: TINT_DARK })));
/** Links worth reading, each with a line on why. */
export const reads = (items: [string, string][]) => part("reads", ...items.map(([a, b]) => one(pad(12, 40, 12), [text(linked(a), { s: { "font-size": "20px", "line-height": "1.35" } }), text(b, { s: { "margin-top": "4px" } })])));

/** Who it's from. */
export const sign = (words: string, name: string, role?: string) => part("sign", one(pad(18, 40, 26), [text([...(words ? [words] : []), `<strong>${name}</strong>${role ? `<br>${role}` : ""}`], { s: { "font-size": "17px" } })]));
/** Why they got it, then the address and unsubscribe line the send fills in. */
export const foot = (why = "") => {
  const b: Block = { id: id(), type: "footer", ...(why ? { text: why } : {}) };
  put(b.id, "footer", { base: { "font-size": "13px", "text-align": "left" }, "base:dark": { color: DARK.muted } });
  put(b.id, "link", { base: { color: "$muted" }, "base:dark": { color: DARK.muted } });
  return part("foot", one({ ...TINT, ...pad(28, 40, 40) }, [b], { dark: { "background-color": DARK.page } }));
};

/**
 * The parts one after another, as an email's sections. A centered opening sits on the brand's tint and ends on a
 * centered footer, and where plain meets a color or a photo, both sides get room.
 */
export function parts(...p: Section[][]): Section[] {
  const names = trail.slice(-p.length);
  const all = p.flat();
  if (names[0] === "topMid") {
    const last = all.at(-1)!.columns[0]!.blocks[0]!;
    if (last.type === "footer") put(last.id, "footer", { base: CENTER });
    if (names[1]?.startsWith("titleMid")) {
      for (const s of [...p[0]!, ...p[1]!]) put(s.id, "section", { base: TINT, "base:dark": TINT_DARK });
      put(p[1]!.at(-1)!.id, "section", { base: { "padding-top": "20px", "padding-bottom": "46px" } });
    }
  }
  const base = (s: Section) => styles[s.id]!.section!.base!;
  const inset = (s: Section) => !!base(s)["margin-left"];
  const full = (s: Section) => !inset(s) && (!!base(s)["background-color"] || base(s)["padding-left"] === "0px");
  const atLeast = (s: Section, side: "top" | "bottom", n: number) => {
    const key = `${inset(s) ? "margin" : "padding"}-${side}`;
    if (parseInt(base(s)[key] ?? "0", 10) < n) put(s.id, "section", { base: { [key]: `${n}px` } });
  };
  all.slice(1).forEach((s, i) => {
    const before = all[i]!;
    if (full(s) && !full(before)) atLeast(before, "bottom", 30);
    if (full(before) && !full(s)) atLeast(s, "top", 30);
  });
  return all;
}

// The email ------------------------------------------------------------------------------------------------------------

/** The template as an email, with anything the reader refused (there should be nothing). */
export function build(t: Pick<EmailTemplate, "make" | "preheader">, from = "g", list: ListLook = "line"): { doc: EmailDoc; layout: string; pieces: { name: string; sections: Section[] }[]; dropped: string[] } {
  seed = from;
  listLook = list;
  styles = {};
  trail = [];
  drawn = [];
  count = 0;
  const sections = t.make();
  styles.email = {
    body: { base: { ...TINT, "padding-top": "0px", "padding-bottom": "0px" }, "base:dark": { "background-color": DARK.page } },
    content: { base: { "background-color": "$background" }, "base:dark": { "background-color": DARK.email } },
  };
  const doc = readEmailDoc({ v: 1, settings: { width: 600, align: "center", darkMode: "auto", preheader: t.preheader, lang: "en" }, sections, styles });
  const dropped: string[] = [];
  const kept = doc.styles as unknown as typeof styles | undefined;
  for (const [el, ps] of Object.entries(styles)) for (const [p, rules] of Object.entries(ps)) for (const [k, decls] of Object.entries(rules)) for (const [prop, v] of Object.entries(decls)) if (kept?.[el]?.[p]?.[k as keyof Rules]?.[prop] === undefined) dropped.push(`${p} ${k} ${prop}: ${v}`);
  return { doc, layout: trail.join(" "), pieces: trail.map((name, i) => ({ name, sections: drawn[i]! })), dropped };
}
export const templateDoc = (t: EmailTemplate): EmailDoc => build(t).doc;
export const layoutOf = (t: EmailTemplate): string => build(t).layout;
/** The width and height each photo shape is saved at (scripts and pages). */
export const photoSize = (shape: PhotoShape) => SHAPES[shape];
