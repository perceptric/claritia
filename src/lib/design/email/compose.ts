// Tia writes emails (docs/email-studio-plan.md Part 8, docs/email-skills.md): the model fills in a short outline of
// parts (a hero, a photo beside words, a price list, a date, a chart) and this file draws it with the same parts the
// 112 gallery emails and the complete workflows are made of (gallery/kit.ts, gallery/scenes.ts), so what she writes looks as finished as a template. The outline
// never sets a color: every color is a brand variable, so each email shows in the workspace's brand and changes with
// it. Every email gets the header (logo) and the footer. Runs in the browser and on the server.

import { newEmailId, type EmailDoc, type Section } from "./doc.ts";
import { EMAIL_PHOTOS, emailPhotoUrl, TALL_PHOTOS, tallPhotoUrl } from "./photos.ts";
import { ICON_PATHS, type IconName } from "./gallery/icons.ts";
import * as kit from "./gallery/kit.ts";
import * as scenes from "./gallery/scenes.ts";
import { GALLERY_PHOTOS, PHOTO_SHAPES, type GalleryPhotoName, type PhotoShape } from "./gallery/photos.ts";

// The outline Tia fills in ----------------------------------------------------------------------------------------

type Item = { title: string; text: string };
export type HeroLook = "plain" | "center" | "color" | "huge" | "cover" | "beside" | "duo";
export type ComposePart =
  | { kind: "hero"; title: string; lead?: string; eyebrow?: string; look?: HeroLook; tag?: string; accent?: string; photo?: string; button?: string; note?: string }
  | { kind: "photo"; photo: string; edge?: boolean }
  | { kind: "photos"; photos: [string, string] }
  | { kind: "split"; photo: string; title: string; text: string; link?: string; flip?: boolean; panel?: boolean }
  | { kind: "text"; heading?: string; paragraphs: string[]; link?: string }
  | { kind: "button"; label: string; note?: string }
  | { kind: "link"; label: string }
  | { kind: "stats"; items: { number: string; label: string }[]; color?: boolean }
  | { kind: "number"; number: string; text: string }
  | { kind: "rows"; heading?: string; items: (Item & { right?: string; was?: string; icon?: IconName })[] }
  | { kind: "steps"; heading?: string; items: Item[] }
  | { kind: "list"; heading?: string; items: string[] }
  | { kind: "event"; title: string; when: string; where: string; button: string }
  | { kind: "receipt"; heading: string; items: { label: string; amount: string }[]; total?: { label: string; amount: string } }
  | { kind: "chart"; heading: string; items: { label: string; value: string }[] }
  | { kind: "cards"; heading?: string; items: (Item & { link?: string })[] }
  | { kind: "note"; title: string; text: string; link?: string }
  | { kind: "code"; code: string; text: string }
  | { kind: "answers"; heading: string; items: string[] }
  | { kind: "quote"; text: string; cite: string }
  | { kind: "band"; title: string; text: string; button?: string; edge?: boolean }
  | { kind: "tiles"; heading: string; items: (Item & { icon: IconName })[] }
  | { kind: "timeline"; heading: string; items: (Item & { when: string })[] }
  | { kind: "card"; title: string; status?: string; big?: string; sub?: string; items: { label: string; value: string }[]; button?: string }
  | { kind: "details"; heading: string; items: { label: string; value: string }[] }
  | { kind: "compare"; left: string; right: string; items: { point: string; left: string; right: string }[] }
  | { kind: "plans"; items: (Item & { right: string; pick?: boolean })[] }
  | { kind: "stages"; items: string[]; at: number }
  | { kind: "pull"; text: string }
  | { kind: "sign"; text?: string; name: string; title?: string };
/** `reason` is the footer's line on why someone gets this email. */
export type ComposeSpec = { preheader: string; reason?: string; parts: ComposePart[] };

/** Each kind, with what it holds and when it earns its place: Tia reads this in compose_email. */
export const PART_GUIDE: Record<ComposePart["kind"], string> = {
  hero: 'title, lead (one or two sentences), look. Once, first or right after an opening photo. Looks: cover (opens on the brand\'s color with the words on the left and a wide photo rising from its lower edge; takes tag, button, note, photo marked photo; the first email of a set, an offer, a launch), beside (the brand\'s color with a tall photo on the right; takes tag, button, and needs a photo marked beside; a follow-up, a service, a person), duo (a white opening with a headline in two colors: title is the first half and accent the second, each 24 characters or fewer, like "Our first" and "three checks"; takes eyebrow, tag, button, note; advice, explanations, news), plain (big title on the left; takes eyebrow; letters, updates), center (title in the middle on the brand\'s soft tint; invites, welcomes, thanks), color (title in the middle of the brand\'s color; takes button, note), huge (color, with a title of 10 characters or fewer that fills it, like "20% off"; takes button, note). tag is a short label in a rounded tag, 26 characters or fewer. eyebrow is an issue, a date or a subject beside the logo, 1-3 words.',
  photo: "photo (an id from the photo list), edge (true: edge to edge; otherwise framed with room around it).",
  photos: "photos: two ids marked pair, side by side.",
  split: "photo (an id marked beside), title, text, link (optional), flip (true puts the photo on the right), panel (true: both in one tinted panel, with no link). One thing worth showing, with a few words next to it.",
  text: "heading (optional), paragraphs (1-3 short ones), link (optional label of a second step).",
  button: 'label, note (optional small line under it, like "Free until May 1"). The one main step.',
  link: "label. A smaller second step.",
  stats: "items: 2-4 of { number, label }, color (true: on the brand's color). Short facts people scan: a time, a price, a count.",
  number: "number (8 characters or fewer), text. One real number that carries the email.",
  rows: "heading (optional), items: 2-6 of { title, text, right (optional: a price, time or date), was (optional old price), icon (optional, on every item or none, and then it needs the heading) }. Price lists, timetables, agendas, a team, short questions and answers.",
  steps: "heading (optional), items: 2-5 of { title, text }. Things that happen in order.",
  list: "heading (optional), items: 2-6 short strings, each with a tick. What's included, what to bring.",
  event: 'title, when (with the month and day, like "Saturday, June 7, 10 am"), where, button (optional). Draws a calendar page.',
  receipt: "heading, items: 1-6 of { label, amount }, total (optional { label, amount }). A quote, an order, a plan.",
  chart: "heading, items: 2-5 of { label, value }, each value a number like 118 or 42%. Bars, for comparing real numbers in the same unit.",
  cards: "heading (optional), items: 2-3 of { title, text, link (optional) }. Separate things to choose between.",
  note: "title, text, link (optional). A soft panel for the one thing worth noticing on the side.",
  code: "code, text. A discount code to copy, and its terms.",
  answers: "heading (a question), items: 2-4 answers of 14 characters or fewer. A one-tap question.",
  quote: "text, cite. Only words a real person gave.",
  band: "title, text, button (optional), edge (true: runs edge to edge as the email's ending, and needs the button). The brand's color near the end, for the step that matters.",
  tiles: `heading, items: 2 or 4 of { icon, title, text }. Things that belong side by side, with no order: what's covered, areas, benefits. Icons: ${Object.keys(ICON_PATHS).join(", ")}.`,
  timeline: 'heading, items: 2-5 of { when, title, text }, when in 10 characters or fewer like "Week 1" or "10 min". What happens when: a plan, an agenda, a first month.',
  card: "title (the name on the card's top bar), status (optional, a word or two), big (optional: the one large value or name), sub (optional line under it), items: 0-5 of { label, value }, button (optional). Looks like a card from a product: a summary, a proposal, an account, a booking.",
  details: "heading, items: 2-6 of { label, value }. Names and what they are: access, dates, contacts, what's needed.",
  compare: "left and right (the two choices, 22 characters or fewer; the right one is in the brand's color), items: 2-5 of { point, left, right }, each a few words. A fair comparison.",
  plans: "items: 2-3 of { title, text, right (the price), pick (true on the usual choice, at most one) }. Scopes or plans, one under another.",
  stages: "items: 2-4 stages of 16 characters or fewer, at (the one they're on, from 1). Where the reader is on the way. Goes right before or after the hero.",
  pull: "text. One sentence of yours worth stopping at, set large. For someone else's words use quote.",
  sign: "text (optional closing line), name, title (optional). From a person.",
};
export const PART_KINDS = Object.keys(PART_GUIDE) as ComposePart["kind"][];

// Photos ----------------------------------------------------------------------------------------------------------

const gallery = (id: string): id is GalleryPhotoName => Object.prototype.hasOwnProperty.call(GALLERY_PHOTOS, id);
const shapes = (id: string): readonly PhotoShape[] => (gallery(id) ? PHOTO_SHAPES[id] : []);
/** A photo cut tall, to stand beside words. */
const tall = (id: string): kit.Pic | null => (shapes(id).includes("tall") ? (id as GalleryPhotoName) : TALL_PHOTOS.includes(id) ? { src: tallPhotoUrl(id), alt: EMAIL_PHOTOS[id]!.alt } : null);
/** A photo that fits across the email, as it's drawn. */
function across(id: string): { pic: kit.Pic; shape: PhotoShape } | null {
  const old = Object.prototype.hasOwnProperty.call(EMAIL_PHOTOS, id) ? EMAIL_PHOTOS[id] : undefined;
  if (old) return { pic: { src: emailPhotoUrl(old), alt: old.alt }, shape: "wide" };
  const shape = shapes(id).find((x) => x === "photo" || x === "wide");
  return shape && gallery(id) ? { pic: id, shape } : null;
}
/** Every photo Tia can pick, by the spots it fits: one line each. */
export const photoList = (): string =>
  [
    ...Object.entries(EMAIL_PHOTOS).map(([id, p]) => `${id}${tall(id) ? " (photo, beside)" : ""}: ${p.alt}`),
    ...Object.entries(GALLERY_PHOTOS).map(([id, p]) => {
      const fits = [across(id) ? "photo" : "", shapes(id).includes("square") ? "pair" : "", shapes(id).includes("tall") ? "beside" : ""].filter(Boolean);
      return `${id}${fits.join() === "photo" ? "" : ` (${fits.join(", ")})`}: ${p.alt}`;
    }),
  ].join("\n");

// Reading the outline ----------------------------------------------------------------------------------------------

const s = (v: unknown, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const strs = (v: unknown, n: number, max = 600) => (Array.isArray(v) ? v.map((x) => s(x, max)).filter(Boolean).slice(0, n) : []);
const objs = (v: unknown) => (Array.isArray(v) ? v.map((x) => (x ?? {}) as Record<string, unknown>) : []);
/** The optional words that were given. */
const opt = <K extends string>(p: Record<string, unknown>, keys: Partial<Record<K, number>>) => Object.fromEntries(Object.entries(keys).flatMap(([k, max]) => (s(p[k]) ? [[k, s(p[k], max as number)]] : []))) as Partial<Record<K, string>>;
const pairs = (list: Record<string, unknown>[]) => list.map((y) => ({ label: s(y.label, 60), value: s(y.value, 120) })).filter((y) => y.label && y.value);
const iconOf = (y: Record<string, unknown>): IconName | undefined => (typeof y.icon === "string" && Object.prototype.hasOwnProperty.call(ICON_PATHS, y.icon) ? (y.icon as IconName) : undefined);
/** What each opening takes besides its title and lead. */
const HERO_TAKES: Record<HeroLook, ("eyebrow" | "button" | "note" | "tag" | "accent" | "photo")[]> = { plain: ["eyebrow"], center: [], color: ["button", "note"], huge: ["button", "note"], cover: ["tag", "photo", "button", "note"], beside: ["tag", "photo", "button"], duo: ["eyebrow", "tag", "accent", "button", "note"] };
const HERO_MAX = { eyebrow: 24, button: 40, note: 120, tag: 26, accent: 60, photo: 60 };
/** The looks that hold their words together: a title alone would leave a hole. */
const SCENES: HeroLook[] = ["cover", "beside", "duo"];
const LOOKS = Object.keys(HERO_TAKES) as HeroLook[];
const value = (v: string) => Number.parseFloat(v.replace(/[^\d.]/g, ""));

/** The model's outline, checked: what's kept, or what to fix. */
export function readComposeSpec(input: unknown): ComposeSpec | { error: string } {
  const o = (input ?? {}) as Record<string, unknown>;
  const raw = Array.isArray(o.parts) ? o.parts : [];
  if (!raw.length) return { error: "parts needs at least one part." };
  if (raw.length > 14) return { error: "Keep it to 14 parts or fewer." };
  const parts: ComposePart[] = [];
  const pictures = new Set<string>();
  let mains = 0;
  for (const [i, x] of raw.entries()) {
    const p = (x ?? {}) as Record<string, unknown>;
    const bad = (why: string) => ({ error: `Part ${i + 1} (${s(p.kind, 20) || "no kind"}): ${why}` });
    const missing = (name: string) => bad(`no photo "${name}". Pick one from the photo list, or leave the photo out.`);
    const again = (name: string) => (pictures.has(name) ? bad(`the photo "${name}" is already in this email.`) : (pictures.add(name), null));
    const items = objs(p.items);
    switch (p.kind) {
      case "hero": {
        const title = s(p.title, 120);
        const look = LOOKS.includes(p.look as HeroLook) ? (p.look as HeroLook) : "plain";
        const takes = HERO_TAKES[look];
        if (!title) return bad("needs a title.");
        if (parts.some((q) => q.kind === "hero")) return bad("one hero per email.");
        if (look === "huge" && title.length > 10) return bad("the huge look is for a title of 10 characters or fewer. Use the color look.");
        if (SCENES.includes(look) && !s(p.lead)) return bad(`the ${look} look needs a lead.`);
        if (look === "duo" && !s(p.accent)) return bad("the duo look needs accent: the headline's second half.");
        if (look === "duo" && (title.length > 28 || s(p.accent).length > 28)) return bad("keep each half of a duo headline to 24 characters.");
        const name = takes.includes("photo") ? s(p.photo, 60) : "";
        if (look === "beside" && !tall(name)) return name ? bad(`"${name}" can't go beside words. Pick one marked beside.`) : bad("the beside look needs a photo marked beside.");
        if (look === "cover" && name && !across(name)) return bad(`"${name}" can't go here. Pick one marked photo, or leave it out.`);
        if (name) again(name);
        const more = opt<"lead" | "eyebrow" | "button" | "note" | "tag" | "accent" | "photo">(p, { lead: 300, ...Object.fromEntries(takes.map((k) => [k, HERO_MAX[k]])) });
        if (more.button) mains++;
        parts.push({ kind: "hero", title, look, ...more });
        break;
      }
      case "photo": {
        const name = s(p.photo, 60);
        if (!across(name)) return shapes(name).length ? bad(`"${name}" fits only ${shapes(name).includes("tall") ? "split" : "photos"}. Pick another for this spot.`) : missing(name);
        const twice = again(name);
        if (twice) return twice;
        if (parts.filter((q) => q.kind === "photo").length > 1) return bad("two wide photos at most.");
        parts.push({ kind: "photo", photo: name, ...(p.edge === true ? { edge: true } : {}) });
        break;
      }
      case "photos": {
        const two = strs(p.photos, 2, 60);
        const wrong = two.find((n) => !shapes(n).includes("square"));
        if (two.length < 2) return bad("needs two photos.");
        if (wrong) return bad(`"${wrong}" can't go in a pair. Pick two marked pair.`);
        const twice = again(two[0]!) ?? again(two[1]!);
        if (twice) return twice;
        parts.push({ kind: "photos", photos: [two[0]!, two[1]!] });
        break;
      }
      case "split": {
        const name = s(p.photo, 60);
        if (!tall(name)) return bad(`"${name}" can't go beside words. Pick one marked beside, or use text.`);
        if (!s(p.title) || !s(p.text)) return bad("needs a title and a text.");
        if (p.panel === true && s(p.link)) return bad("a panel holds no link. Leave out the link or the panel.");
        const twice = again(name);
        if (twice) return twice;
        parts.push({ kind: "split", photo: name, title: s(p.title, 80), text: s(p.text, 400), ...opt(p, { link: 40 }), ...(p.flip === true ? { flip: true } : {}), ...(p.panel === true ? { panel: true } : {}) });
        break;
      }
      case "text": {
        const paragraphs = strs(p.paragraphs, 6, 900);
        if (!paragraphs.length) return bad("needs paragraphs.");
        parts.push({ kind: "text", paragraphs, ...opt(p, { heading: 120, link: 40 }) });
        break;
      }
      case "button":
        if (!s(p.label)) return bad("needs a label.");
        mains++;
        parts.push({ kind: "button", label: s(p.label, 40), ...opt(p, { note: 120 }) });
        break;
      case "link":
        if (!s(p.label)) return bad("needs a label.");
        parts.push({ kind: "link", label: s(p.label, 60) });
        break;
      case "stats": {
        const got = items.map((y) => ({ number: s(y.number, 12), label: s(y.label, 40) })).filter((y) => y.number && y.label);
        if (got.length < 2 || got.length > 4) return bad("needs 2 to 4 items, each a number and a label.");
        parts.push({ kind: "stats", items: got, ...(p.color === true ? { color: true } : {}) });
        break;
      }
      case "number":
        if (!s(p.number) || !s(p.text)) return bad("needs a number and a text.");
        if (s(p.number).length > 8) return bad("keep the number to 8 characters.");
        parts.push({ kind: "number", number: s(p.number), text: s(p.text, 240) });
        break;
      case "rows": {
        const got = items.map((y) => ({ title: s(y.title, 80), text: s(y.text, 220), ...opt(y, { right: 16, was: 16 }), ...(iconOf(y) ? { icon: iconOf(y)! } : {}) })).filter((y) => y.title && y.text);
        if (got.length < 2 || got.length > 6) return bad("needs 2 to 6 items, each a title and a text.");
        const marked = got.filter((y) => y.icon).length;
        if (marked && (marked < got.length || !s(p.heading))) return bad("icons go on every item, under a heading, or on none.");
        parts.push({ kind: "rows", items: got, ...opt(p, { heading: 80 }) });
        break;
      }
      case "steps": {
        const got = items.map((y) => ({ title: s(y.title, 80), text: s(y.text, 260) })).filter((y) => y.title && y.text);
        if (got.length < 2 || got.length > 5) return bad("needs 2 to 5 items, each a title and a text.");
        parts.push({ kind: "steps", items: got, ...opt(p, { heading: 80 }) });
        break;
      }
      case "list": {
        const got = strs(p.items, 8, 200);
        if (got.length < 2) return bad("needs 2 or more items.");
        parts.push({ kind: "list", items: got, ...opt(p, { heading: 120 }) });
        break;
      }
      case "event":
        if (!s(p.title) || !s(p.when)) return bad("needs a title and when.");
        if (s(p.button)) mains++;
        parts.push({ kind: "event", title: s(p.title, 80), when: s(p.when, 120), where: s(p.where, 120), button: s(p.button, 40) });
        break;
      case "receipt": {
        const line = (y: unknown) => ({ label: s((y as Record<string, unknown>)?.label, 80), amount: s((y as Record<string, unknown>)?.amount, 20) });
        const got = items.map(line).filter((y) => y.label && y.amount);
        if (!s(p.heading) || !got.length || got.length > 6) return bad("needs a heading and 1 to 6 items, each a label and an amount.");
        const total = line(p.total);
        parts.push({ kind: "receipt", heading: s(p.heading, 80), items: got, ...(total.label && total.amount ? { total } : {}) });
        break;
      }
      case "chart": {
        const got = items.map((y) => ({ label: s(y.label, 60), value: typeof y.value === "number" ? String(y.value) : s(y.value, 16) })).filter((y) => y.label && y.value);
        if (!s(p.heading) || got.length < 2 || got.length > 5) return bad("needs a heading and 2 to 5 items, each a label and a value.");
        if (got.some((y) => !Number.isFinite(value(y.value))) || !got.some((y) => value(y.value) > 0)) return bad("every value is a number, like 118 or 42%. With no real numbers, use rows.");
        parts.push({ kind: "chart", heading: s(p.heading, 80), items: got });
        break;
      }
      case "cards": {
        const got = items.map((y) => ({ title: s(y.title, 80), text: s(y.text, 300), ...opt(y, { link: 40 }) })).filter((y) => y.title && y.text);
        if (got.length < 2 || got.length > 3) return bad("needs 2 or 3 cards, each a title and a text.");
        parts.push({ kind: "cards", items: got, ...opt(p, { heading: 120 }) });
        break;
      }
      case "note":
        if (!s(p.title) || !s(p.text)) return bad("needs a title and a text.");
        parts.push({ kind: "note", title: s(p.title, 80), text: s(p.text, 400), ...opt(p, { link: 40 }) });
        break;
      case "code":
        if (!s(p.code) || !s(p.text)) return bad("needs a code and a text.");
        parts.push({ kind: "code", code: s(p.code, 20), text: s(p.text, 200) });
        break;
      case "answers": {
        const got = strs(p.items, 5, 60);
        if (!s(p.heading) || got.length < 2 || got.length > 4) return bad("needs a question as its heading and 2 to 4 answers.");
        if (got.some((a) => a.length > 14)) return bad("keep each answer to 14 characters.");
        parts.push({ kind: "answers", heading: s(p.heading, 80), items: got });
        break;
      }
      case "quote":
        if (!s(p.text) || !s(p.cite)) return bad("needs the words and who said them.");
        parts.push({ kind: "quote", text: s(p.text, 400).replace(/^["“”]+|["“”]+$/g, ""), cite: s(p.cite, 80) });
        break;
      case "band":
        if (!s(p.title) || !s(p.text)) return bad("needs a title and a text.");
        if (p.edge === true && !s(p.button)) return bad("the edge look needs a button.");
        if (s(p.button)) mains++;
        parts.push({ kind: "band", title: s(p.title, 120), text: s(p.text, 300), ...opt(p, { button: 40 }), ...(p.edge === true ? { edge: true } : {}) });
        break;
      case "tiles": {
        const got = items.map((y) => ({ icon: iconOf(y), title: s(y.title, 40), text: s(y.text, 120) })).filter((y): y is Item & { icon: IconName } => !!y.icon && !!y.title && !!y.text);
        if (!s(p.heading) || (got.length !== 2 && got.length !== 4)) return bad(`needs a heading and 2 or 4 items, each an icon (${Object.keys(ICON_PATHS).join(", ")}), a title and a text.`);
        parts.push({ kind: "tiles", heading: s(p.heading, 80), items: got });
        break;
      }
      case "timeline": {
        const got = items.map((y) => ({ when: s(y.when, 40), title: s(y.title, 60), text: s(y.text, 200) })).filter((y) => y.when && y.title && y.text);
        if (!s(p.heading) || got.length < 2 || got.length > 5) return bad("needs a heading and 2 to 5 items, each a when, a title and a text.");
        if (got.some((y) => y.when.length > 12)) return bad("keep each when to 10 characters.");
        parts.push({ kind: "timeline", heading: s(p.heading, 80), items: got });
        break;
      }
      case "card": {
        const got = pairs(items);
        if (!s(p.title) || (!s(p.big) && got.length < 2) || got.length > 5) return bad("needs a title, and a big value or 2 to 5 items, each a label and a value.");
        if (s(p.button)) mains++;
        parts.push({ kind: "card", title: s(p.title, 40), items: got, ...opt(p, { status: 26, big: 40, sub: 120, button: 40 }) });
        break;
      }
      case "details": {
        const got = pairs(items);
        if (!s(p.heading) || got.length < 2 || got.length > 6) return bad("needs a heading and 2 to 6 items, each a label and a value.");
        parts.push({ kind: "details", heading: s(p.heading, 80), items: got });
        break;
      }
      case "compare": {
        const got = items.map((y) => ({ point: s(y.point, 40), left: s(y.left, 80), right: s(y.right, 80) })).filter((y) => y.point && y.left && y.right);
        if (!s(p.left) || !s(p.right) || got.length < 2 || got.length > 5) return bad("needs left, right and 2 to 5 items, each a point, a left and a right.");
        if (s(p.left).length > 24 || s(p.right).length > 24) return bad("keep left and right to 22 characters.");
        parts.push({ kind: "compare", left: s(p.left), right: s(p.right), items: got });
        break;
      }
      case "plans": {
        const got = items.map((y) => ({ title: s(y.title, 40), text: s(y.text, 140), right: s(y.right, 24), ...(y.pick === true ? { pick: true } : {}) })).filter((y) => y.title && y.text && y.right);
        if (got.length < 2 || got.length > 3 || got.filter((y) => y.pick).length > 1) return bad("needs 2 or 3 items, each a title, a text and a price in right, with pick on one at most.");
        parts.push({ kind: "plans", items: got });
        break;
      }
      case "stages": {
        const got = strs(p.items, 5, 40);
        const at = Math.round(Number(p.at));
        if (got.length < 2 || got.length > 4 || got.some((w) => w.length > 18)) return bad("needs 2 to 4 stages of 16 characters or fewer.");
        if (!(at >= 1 && at <= got.length)) return bad("at is the number of the stage they're on, from 1.");
        parts.push({ kind: "stages", items: got, at });
        break;
      }
      case "pull":
        if (!s(p.text)) return bad("needs a text.");
        parts.push({ kind: "pull", text: s(p.text, 200) });
        break;
      case "sign":
        if (!s(p.name)) return bad("needs a name.");
        parts.push({ kind: "sign", name: s(p.name, 80), ...opt(p, { title: 80, text: 300 }) });
        break;
      default:
        return bad(`kind is one of ${PART_KINDS.join(", ")}.`);
    }
  }
  if (mains > 2) return { error: "Keep to one or two main buttons (button, or the button of a hero, card, band or event). Use a link for the rest." };
  const at = parts.findIndex((p) => p.kind === "hero");
  if (at > 1 || (at === 1 && parts[0]!.kind !== "photo")) return { error: "The hero goes first, or right after one opening photo." };
  const hero = parts[at];
  if (at === 1 && hero?.kind === "hero" && (hero.look === "cover" || hero.look === "beside")) return { error: "The cover and beside looks hold their own photo: put them first." };
  return { preheader: s(o.preheader, 200), ...(s(o.reason) ? { reason: s(o.reason, 200) } : {}), parts };
}

// Drawing it -------------------------------------------------------------------------------------------------------

/** Words go in as text: the outline never carries markup. Merge tags stay. */
const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const more = (v?: string) => (v ? esc(v) : undefined);
const MONTHS = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
/** The month and day in "Saturday, June 7, 10 am" or "7 June"; null when there's no one day to show. */
export function dayIn(when: string): { month: string; day: string } | null {
  const a = new RegExp(`\\b(${MONTHS})\\.?\\s+(\\d{1,2})(?!\\d)`, "i").exec(when);
  const b = a ? null : new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS})\\b`, "i").exec(when);
  const [month, day] = a ? [a[1]!, a[2]!] : b ? [b[2]!, b[1]!] : ["", ""];
  return Number(day) >= 1 && Number(day) <= 31 ? { month: month[0]!.toUpperCase() + month.slice(1, 3).toLowerCase(), day: String(Number(day)) } : null;
}

/** A part's tag, step and small line, as the scenes take them. */
const marks = (p: { tag?: string; button?: string; note?: string }) => ({ ...(p.tag ? { tag: esc(p.tag) } : {}), ...(p.button ? { go: p.button } : {}), ...(p.note ? { note: esc(p.note) } : {}) });

type Around = { mid: boolean; after?: ComposePart; first: boolean };
function draw(p: ComposePart, a: Around): Section[][] {
  switch (p.kind) {
    case "hero":
      if (p.look === "cover") return [scenes.cover(p.title, { lead: more(p.lead) ?? "", ...marks(p), ...(p.photo ? { photo: across(p.photo)!.pic } : {}) })];
      if (p.look === "beside") return [scenes.half(p.title, tall(p.photo!)!, { lead: more(p.lead) ?? "", ...marks(p) })];
      if (p.look === "duo") return [p.eyebrow ? scenes.mast(esc(p.eyebrow)) : kit.top(), scenes.open(p.title, p.accent!, { lead: more(p.lead) ?? "", ...marks(p) })];
      if (p.look === "color" || p.look === "huge") return [kit.band(p.title, { huge: p.look === "huge", lead: more(p.lead), button: p.button, note: more(p.note) })];
      return [p.look === "center" ? kit.topMid() : kit.top(more(p.eyebrow)), kit.title(p.title, more(p.lead), { mid: p.look === "center" })];
    case "photo": {
      const { pic, shape } = across(p.photo)!;
      const color = a.after?.kind === "hero" && (a.after.look === "color" || a.after.look === "huge");
      return [p.edge || a.first || color ? kit.photo(pic, shape) : kit.framed(pic, shape)];
    }
    case "photos":
      return [kit.pair(p.photos[0] as GalleryPhotoName, p.photos[1] as GalleryPhotoName)];
    case "split":
      if (p.panel) return [scenes.beside(tall(p.photo)!, p.title, esc(p.text), p.flip)];
      return [kit.split(tall(p.photo)!, p.title, esc(p.text), more(p.link), p.flip)];
    case "text": {
      const words = p.paragraphs.map(esc);
      return [p.heading ? kit.about(p.heading, ...words) : kit.say(...words), ...(p.link ? [kit.link(esc(p.link))] : [])];
    }
    case "button":
      return [kit.act(p.label, more(p.note), a.mid)];
    case "link":
      return [kit.link(esc(p.label))];
    case "stats":
      return [(p.color ? kit.factsBand : kit.facts)(...p.items.map((x) => [x.number, esc(x.label)] as [string, string]))];
    case "number":
      return [kit.number(p.number, esc(p.text))];
    case "rows":
      if (p.heading && p.items.every((x) => x.icon)) return [kit.items(p.heading, p.items.map((x) => [x.icon!, x.title, esc(x.text), more(x.right)] as kit.Item))];
      return [kit.rows(p.heading ?? null, p.items.map((x) => [x.title, esc(x.text), x.right, more(x.was)] as kit.Row))];
    case "steps":
      return [kit.steps(p.heading ?? null, p.items.map((x) => [x.title, esc(x.text)]))];
    case "list":
      return [kit.checks(p.heading ?? null, p.items.map(esc))];
    case "event": {
      const day = dayIn(p.when);
      if (day) return [kit.ticket(day.month, day.day, p.title, esc(p.when), esc(p.where), p.button || undefined)];
      return [kit.note(p.title, [p.when, p.where].filter(Boolean).map(esc).join("<br>")), ...(p.button ? [kit.act(p.button, undefined, a.mid)] : [])];
    }
    case "receipt":
      return [kit.receipt(p.heading, p.items.map((x) => [esc(x.label), esc(x.amount)]), p.total ? [esc(p.total.label), esc(p.total.amount)] : undefined)];
    case "chart": {
      const top = Math.max(...p.items.map((x) => value(x.value)));
      return [kit.bars(p.heading, p.items.map((x) => [esc(x.label), (value(x.value) / top) * 100, esc(x.value)]))];
    }
    case "cards":
      return [...(p.heading ? [kit.about(p.heading)] : []), ...p.items.map((x) => kit.note(x.title, esc(x.text), more(x.link)))];
    case "note":
      return [kit.note(p.title, esc(p.text), more(p.link))];
    case "code":
      return [kit.code(esc(p.code), esc(p.text))];
    case "answers":
      return [kit.answers(p.heading, p.items.map(esc))];
    case "quote":
      return [kit.quote(esc(p.text), esc(p.cite))];
    case "band":
      return [p.edge ? scenes.finish(p.title, esc(p.text), p.button!) : kit.close(p.title, esc(p.text), p.button)];
    case "tiles":
      return [scenes.tiles(p.heading, p.items.map((x) => [x.icon, x.title, esc(x.text)]))];
    case "timeline":
      return [scenes.timeline(p.heading, p.items.map((x) => [esc(x.when), x.title, esc(x.text)]))];
    case "card":
      return [scenes.card({ bar: esc(p.title), ...marks(p), ...(p.status ? { status: esc(p.status) } : {}), ...(p.big ? { big: p.big } : {}), ...(p.sub ? { sub: esc(p.sub) } : {}), rows: p.items.map((x) => [esc(x.label), esc(x.value)]) })];
    case "details":
      return [kit.details(p.heading, p.items.map((x) => [esc(x.label), esc(x.value)]))];
    case "compare":
      return [scenes.compare(esc(p.left), esc(p.right), p.items.map((x) => [esc(x.point), esc(x.left), esc(x.right)]))];
    case "plans":
      return [scenes.plans(p.items.map((x) => [x.title, esc(x.text), x.right]), p.items.findIndex((x) => x.pick))];
    case "stages":
      return [scenes.stages(p.items.map(esc), p.at - 1)];
    case "pull":
      return [scenes.pull(esc(p.text))];
    case "sign":
      return [kit.sign(more(p.text) ?? "", esc(p.name), more(p.title))];
  }
}

// Fitting the parts to each other ---------------------------------------------------------------------------------

/** Openings on the brand's color. */
const COLOR: (HeroLook | undefined)[] = ["cover", "beside", "color", "huge"];
/** Parts whose own words are in the middle, and pictures, which suit either side. */
const EITHER = new Set<ComposePart["kind"]>(["photo", "photos", "code", "quote", "answers"]);
/** Parts on the brand's tint. */
const TINTED = new Set<ComposePart["kind"]>(["list", "note", "quote", "receipt", "details", "event", "answers", "tiles", "cards", "card"]);
const tinted = (p?: ComposePart) => !!p && (TINTED.has(p.kind) || (p.kind === "split" && !!p.panel));
/** Words this short still read well in the middle. */
const SHORT_WORDS = 160;

/**
 * Which parts sit in the middle. A centered opening carries on through short words and pictures; the first part that
 * reads from the left ends it, so a button always lines up with what's above it.
 */
export function middles(parts: ComposePart[]): boolean[] {
  let mid = false;
  return parts.map((p) => {
    if (p.kind === "hero") mid = p.look === "center" || p.look === "color" || p.look === "huge";
    else if (p.kind === "text") mid &&= p.paragraphs.length === 1 && p.paragraphs[0]!.length <= SHORT_WORDS && !p.link;
    else if (p.kind !== "button") mid &&= EITHER.has(p.kind);
    return mid;
  });
}

/** Up to this many parts, the words get more room around them. */
const ROOMY = 5;
/** One part's sections, with its words in the middle or with more room where the email around it asks for that. */
function settle(p: ComposePart, sections: Section[], o: { mid: boolean; roomy: boolean; before?: ComposePart; last: boolean }): Section[] {
  if (p.kind === "text" && o.mid)
    for (const b of sections.flatMap((s) => s.columns.flatMap((c) => c.blocks))) if (b.type === "heading" || b.type === "text") kit.put(b.id, b.type, { base: kit.CENTER });
  const only = sections[0];
  if (!o.roomy || !only) return sections;
  const opened = o.before?.kind === "hero" && COLOR.includes(o.before.look);
  if (p.kind === "text") kit.put(only.id, "section", { base: { "padding-top": opened ? "44px" : "26px", ...(p.link ? {} : { "padding-bottom": "22px" }) } });
  if (p.kind === "button" && o.last) kit.put(only.id, "section", { base: { "padding-bottom": "44px" } });
  return sections;
}

/** The outline as an email: the header, the parts in order, then the footer. */
export function composeEmail(spec: ComposeSpec): EmailDoc {
  const { parts } = spec;
  const hero = parts.find((p) => p.kind === "hero");
  const mids = middles(parts);
  const roomy = !!hero && parts.length <= ROOMY;
  const make = () => {
    const drawn = parts.flatMap((p, i) => {
      const before = i ? { before: parts[i - 1] } : {};
      return draw(p, { mid: mids[i]!, first: i === 0 && parts[1]?.kind === "hero", ...(i ? { after: parts[i - 1] } : {}) }).map((s) => settle(p, s, { mid: mids[i]!, roomy, last: i === parts.length - 1, ...before }));
    });
    const foot = kit.foot(spec.reason);
    if (mids.at(-1)) kit.put(foot[0]!.columns[0]!.blocks[0]!.id, "footer", { base: kit.CENTER });
    return kit.parts(...(hero ? [] : [kit.top()]), ...drawn, foot);
  };
  // A list with icons is one soft panel, unless a part beside it is on the tint already.
  const crowded = parts.some((p, i) => p.kind === "rows" && (tinted(parts[i - 1]) || tinted(parts[i + 1])));
  return kit.build({ make, preheader: spec.preheader }, newEmailId(), crowded ? "line" : "card").doc;
}

/** An empty email: the header and the footer, for Start blank. */
export const blankEmail = (): EmailDoc => composeEmail({ preheader: "", parts: [] });
