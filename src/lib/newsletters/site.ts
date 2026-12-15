// A newsletter's website settings (docs/transactional-newsletter-v4-plan.md K12, docs/v4-kd.md): the five themes, the
// twelve font pairs (files served from Claritia's own address, public/newsletter-fonts), colors, the menu, Custom CSS
// and the custom domain. The app cleans with these before it saves; publication_site_save (203) checks the same rules,
// and the public pages clean again before they draw. No DOM and no server-only code, so tests and the browser use it.

export type Theme = "letter" | "magazine" | "minimal" | "studio" | "notebook";
export const THEMES: { id: Theme; label: string }[] = [
  { id: "letter", label: "Letter" },
  { id: "magazine", label: "Magazine" },
  { id: "minimal", label: "Minimal" },
  { id: "studio", label: "Studio" },
  { id: "notebook", label: "Notebook" },
];
export const isTheme = (v: unknown): v is Theme => THEMES.some((t) => t.id === v);

/** A font file in public/newsletter-fonts: one variable font (weights 100 to 900) for Latin letters. */
type Family = { name: string; file: string; fallback: "serif" | "sans-serif" | "monospace" };
const FAMILIES: Record<string, Family> = {
  inter: { name: "Inter", file: "inter", fallback: "sans-serif" },
  sourceSerif: { name: "Source Serif 4", file: "source-serif-4", fallback: "serif" },
  fraunces: { name: "Fraunces", file: "fraunces", fallback: "serif" },
  playfair: { name: "Playfair Display", file: "playfair-display", fallback: "serif" },
  sourceSans: { name: "Source Sans 3", file: "source-sans-3", fallback: "sans-serif" },
  lora: { name: "Lora", file: "lora", fallback: "serif" },
  newsreader: { name: "Newsreader", file: "newsreader", fallback: "serif" },
  dmSans: { name: "DM Sans", file: "dm-sans", fallback: "sans-serif" },
  spaceGrotesk: { name: "Space Grotesk", file: "space-grotesk", fallback: "sans-serif" },
  jetbrains: { name: "JetBrains Mono", file: "jetbrains-mono", fallback: "monospace" },
  manrope: { name: "Manrope", file: "manrope", fallback: "sans-serif" },
  garamond: { name: "EB Garamond", file: "eb-garamond", fallback: "serif" },
};

export type FontPair = { id: string; label: string; heading: Family; body: Family };
/** The twelve pairs: headings first, then body text. The ids match the check on publications.fonts (203). */
export const FONT_PAIRS: FontPair[] = [
  { id: "clean", label: "Clean", heading: FAMILIES.inter!, body: FAMILIES.inter! },
  { id: "classic", label: "Classic", heading: FAMILIES.sourceSerif!, body: FAMILIES.inter! },
  { id: "warm", label: "Warm", heading: FAMILIES.fraunces!, body: FAMILIES.inter! },
  { id: "editorial", label: "Editorial", heading: FAMILIES.playfair!, body: FAMILIES.sourceSans! },
  { id: "bookish", label: "Bookish", heading: FAMILIES.lora!, body: FAMILIES.lora! },
  { id: "news", label: "News", heading: FAMILIES.newsreader!, body: FAMILIES.newsreader! },
  { id: "modern", label: "Modern", heading: FAMILIES.dmSans!, body: FAMILIES.dmSans! },
  { id: "tech", label: "Tech", heading: FAMILIES.spaceGrotesk!, body: FAMILIES.inter! },
  { id: "code", label: "Code", heading: FAMILIES.jetbrains!, body: FAMILIES.inter! },
  { id: "friendly", label: "Friendly", heading: FAMILIES.manrope!, body: FAMILIES.manrope! },
  { id: "literary", label: "Literary", heading: FAMILIES.garamond!, body: FAMILIES.garamond! },
  { id: "studio", label: "Studio", heading: FAMILIES.spaceGrotesk!, body: FAMILIES.dmSans! },
];
export const fontPair = (id: unknown): FontPair => FONT_PAIRS.find((p) => p.id === id) ?? FONT_PAIRS[0]!;

/** Where the font files are served: the app's own address, never a font service. */
export const FONT_DIR = "/newsletter-fonts";
const stack = (f: Family) => `'${f.name}', ${f.fallback}`;
export const headingStack = (p: FontPair) => stack(p.heading);
export const bodyStack = (p: FontPair) => stack(p.body);

/** The @font-face rules for a pair, pointing at `base` + FONT_DIR. */
export function fontFaces(p: FontPair, base: string): string {
  const fams = [...new Map([p.heading, p.body].map((f) => [f.file, f])).values()];
  return fams.map((f) => `@font-face{font-family:'${f.name}';src:url(${base}${FONT_DIR}/${f.file}.woff2) format('woff2');font-weight:100 900;font-style:normal;font-display:swap}`).join("");
}

// Colors ------------------------------------------------------------------------------------------------------------

export type SiteColors = { bg?: string; text?: string; link?: string; button?: string };
export const COLOR_KEYS: (keyof SiteColors)[] = ["bg", "text", "link", "button"];
export const COLOR_LABEL: Record<keyof SiteColors, string> = { bg: "Background", text: "Text", link: "Links", button: "Buttons" };
// A hex color: "#1f8a5b" and "#fff" match; "red" and "#12345" don't. https://regex101.com/?regex=%5E%23(%5B0-9a-f%5D%7B3%7D%7C%5B0-9a-f%5D%7B6%7D)%24&testString=%231f8a5b
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
export const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

/** Only the four colors, each a hex color; anything else is left out (the theme's own color shows). */
export function cleanColors(raw: unknown): SiteColors {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(COLOR_KEYS.filter((k) => isHex(r[k])).map((k) => [k, (r[k] as string).toLowerCase()])) as SiteColors;
}

/** Colors people pick from in the color picker: neutrals, the brand green and a few calm tones. */
export const SWATCHES = ["#ffffff", "#fafaf9", "#f5f1e8", "#111111", "#1c1c1a", "#3f3f46", "#1f8a5b", "#2563eb", "#7c3aed", "#db2777", "#ea580c", "#0f766e"];

// Relative luminance (WCAG 2.1): each channel linearized, then weighted for red, green and blue.
const SHORT_HEX = 4;
const HEX_BASE = 16;
const CHANNEL_MAX = 255;
const CHANNEL_STARTS = [0, 2, 4];
const CHANNEL_LEN = 2;
const LINEAR_CUT = 0.03928;
const LINEAR_DIV = 12.92;
const GAMMA_ADD = 0.055;
const GAMMA_DIV = 1.055;
const GAMMA = 2.4;
const WEIGHTS = [0.2126, 0.7152, 0.0722];
const LIGHT = 0.4;
const linear = (c: number) => (c <= LINEAR_CUT ? c / LINEAR_DIV : ((c + GAMMA_ADD) / GAMMA_DIV) ** GAMMA);

/** Black or white, whichever reads better on a color (for button words). */
export function inkOn(hex: string): "#000000" | "#ffffff" {
  const h = hex.length === SHORT_HEX ? hex.slice(1).split("").map((c) => c + c).join("") : hex.slice(1);
  const lum = CHANNEL_STARTS.map((at, n) => linear(parseInt(h.slice(at, at + CHANNEL_LEN), HEX_BASE) / CHANNEL_MAX) * WEIGHTS[n]!).reduce((a, b) => a + b, 0);
  return lum > LIGHT ? "#000000" : "#ffffff";
}

// Custom CSS ----------------------------------------------------------------------------------------------------------

export const CSS_MAX = 20480;
// What Custom CSS may not hold (site_css_ok in 203 refuses the same).
// An import: "@import url(x.css);" matches; "a{color:red}" doesn't.
// https://regex101.com/?regex=%40import%5B%5E%3B%5D*%3B%3F&testString=%40import%20url(x.css)%3B%20a%7Bcolor%3Ared%7D
const IMPORTS = /@import[^;]*;?/gi;
// A style or script tag, opening or closing: "</style>" and "<script>" match; "a>b" doesn't.
// https://regex101.com/?regex=%3C%5Cs*%5C%2F%3F%5Cs*(script%7Cstyle)%5Cb%5B%5E%3E%5D*%3E%3F&testString=%3C%2Fstyle%3E%3Cscript%3E
const TAGS = /<\s*\/?\s*(script|style)\b[^>]*>?/gi;
// A javascript: address: "url(javascript:alert(1))" matches; "url(https://a.com/x.png)" doesn't.
// https://regex101.com/?regex=javascript%5Cs*%3A&testString=url(javascript%3Aalert(1))
const JS_URL = /javascript\s*:/gi;
// An old IE expression: "width:expression(alert(1))" matches; "width:10px" doesn't.
// https://regex101.com/?regex=expression%5Cs*%5C(&testString=width%3Aexpression(alert(1))
const EXPRESSION = /expression\s*\(/gi;
// A binding: "-moz-binding:url(x)" and "behavior:url(x)" match; "color:red" doesn't.
// https://regex101.com/?regex=-moz-binding%7Cbehavior%5Cs*%3A&testString=-moz-binding%3Aurl(x)
const BINDING = /-moz-binding|behavior\s*:/gi;
// Any "<" left: "a<b" matches; "a>b" doesn't. CSS never needs one, and it sits inside a <style> tag.
// https://regex101.com/?regex=%3C&testString=a%3Cb
const LT = /</g;
/** Each rule is removed this many times, so "@im@importport" can't put a rule back together. */
const CSS_PASSES = 3;
const strip = (s: string) => s.replace(IMPORTS, "").replace(TAGS, "").replace(JS_URL, "").replace(EXPRESSION, "").replace(BINDING, "");

/** Custom CSS with what's not allowed removed, cut to 20 KB. */
export function cleanCss(raw: unknown): string {
  const s = Array.from({ length: CSS_PASSES }).reduce<string>((acc) => strip(acc), typeof raw === "string" ? raw : "");
  return s.replace(LT, "").slice(0, CSS_MAX);
}

// The menu ----------------------------------------------------------------------------------------------------------

export const MENU_MAX = 5;
export const MENU_LABEL_MAX = 40;
export const URL_MAX = 2000;
export type MenuItem = { label: string; url?: string; page?: string };
// A page's address: lowercase letters, numbers and dashes; "start-here" matches, "-about" and "Start Here" don't.
// https://regex101.com/?regex=%5E%5Ba-z0-9%5D(%5Ba-z0-9-%5D%7B0%2C38%7D%5Ba-z0-9%5D)%3F%24&testString=start-here
export const SLUG = /^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/;
// A web address a menu link may go to: "https://acme.com/shop" matches; "acme.com" and "javascript:x" don't.
// https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F%5B%5E%5Cs%3C%3E%22%5D%2B%24&testString=https%3A%2F%2Facme.com%2Fshop
const WEB = /^https?:\/\/[^\s<>"]+$/;

function menuItem(v: unknown, pages: string[]): MenuItem | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const label = typeof r.label === "string" ? r.label.trim().slice(0, MENU_LABEL_MAX) : "";
  if (!label) return null;
  if (typeof r.page === "string" && pages.includes(r.page)) return { label, page: r.page };
  const url = typeof r.url === "string" ? r.url.trim() : "";
  return WEB.test(url) && url.length <= URL_MAX ? { label, url } : null;
}

/** Up to 5 links, each with a name and an outside address or one of the newsletter's pages. Bad ones are left out. */
export function cleanMenu(raw: unknown, pages: string[]): MenuItem[] {
  return (Array.isArray(raw) ? raw : [])
    .map((v) => menuItem(v, pages))
    .filter((m): m is MenuItem => !!m)
    .slice(0, MENU_MAX);
}

// Addresses -----------------------------------------------------------------------------------------------------------

// Characters that aren't allowed in an address: " " and "!" in "Start here!" match; "start" has none.
// https://regex101.com/?regex=%5B%5Ea-z0-9%5D%2B&testString=start%20here!
const NOT_SLUG = /[^a-z0-9]+/g;
// Dashes at either end: both in "-about-" match; "start-here" has none.
// https://regex101.com/?regex=%5E-%2B%7C-%2B%24&testString=-about-
const EDGES = /^-+|-+$/g;

// Accent marks after NFKD splits them off: the mark in "é" matches; "e" doesn't.
// https://regex101.com/?regex=%5B%5Cu0300-%5Cu036f%5D&testString=e%CC%81
const ACCENTS = /[\u0300-\u036f]/g;
export const SLUG_MAX = 40;
export const POST_SLUG_MAX = 80;

/** An address from words: "Start here!" becomes "start-here", at most `max` characters. */
export function toSlug(words: string, max = SLUG_MAX): string {
  return words.toLowerCase().normalize("NFKD").replace(ACCENTS, "").replace(NOT_SLUG, "-").replace(EDGES, "").slice(0, max).replace(EDGES, "");
}

// Pages ---------------------------------------------------------------------------------------------------------------

export const PAGES_MAX = 3;
export const CATEGORIES_MAX = 20;
export const CATEGORIES_PER_POST = 3;
export const PAGE_STARTERS = ["About", "Sponsor us", "Start here"];

// SEO -----------------------------------------------------------------------------------------------------------------

export type Seo = { title?: string; slug?: string; description?: string; image?: string };
export const SEO_TITLE_MAX = 120;
export const SEO_DESCRIPTION_MAX = 300;
/** The share picture's size: 1200 × 675. */
export const SHARE_W = 1200;
export const SHARE_H = 675;

/** SEO as the page uses it: each part filled from the post when the writer left it empty. */
export function seoFor(seo: Seo | null | undefined, post: { subject: string; preheader: string; image?: string | null }): Required<Omit<Seo, "image">> & { image: string | null } {
  return {
    title: (seo?.title || post.subject).slice(0, SEO_TITLE_MAX),
    slug: seo?.slug || toSlug(post.subject, POST_SLUG_MAX) || "post",
    description: (seo?.description || post.preheader).slice(0, SEO_DESCRIPTION_MAX),
    image: seo?.image || post.image || null,
  };
}

/** The first picture in an email doc's blocks, for the share picture. */
export function firstPicture(doc: unknown): string | null {
  const d = doc as { sections?: { columns?: { blocks?: { type?: string; src?: string }[] }[] }[] } | null;
  const blocks = (d?.sections ?? []).flatMap((x) => (x.columns ?? []).flatMap((c) => c.blocks ?? []));
  return blocks.find((b) => b.type === "image" && typeof b.src === "string" && b.src.startsWith("https://"))?.src ?? null;
}

// The custom domain -----------------------------------------------------------------------------------------------------

/** Where a custom domain's CNAME points. */
export const NEWSLETTER_TARGET = "newsletters.tryclaritia.com";
export const DOMAIN_CHECK_MINUTES = 10;
export const DOMAIN_CHECK_HOURS = 48;
export type DomainStatus = "none" | "pending" | "verified" | "failed";
