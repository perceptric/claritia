// The brand reader's page read (docs/brand-reader.md steps 2 to 4). Runs in the runner's browser next to the scan's
// READ (scan.ts) and collects what code can measure: every color with where it was seen, the fonts each kind of text
// draws, the computed styles of the real main button, a field, a heading and body text, the logo, site photos and
// animations, and the nav links that lead to a second page. `factsFrom` turns one or two pages of it into the fixed
// facts the guide writer is given.

import { brandFonts, colorRoles, fallbackFor, hexOf, type BrandFonts, type ColorUse, type FontUse, type RoleColor } from "./roles.ts";

export type PartStyle = { bg: string | null; color: string | null; radius: string; padding: string; shadow: string | null; weight: string; size: string; family: string | null; transform: string | null; border: string | null };
export type RawFacts = {
  colors: ColorUse[];
  themeColor: string | null;
  fonts: FontUse[];
  parts: { button: PartStyle | null; field: PartStyle | null; heading: PartStyle | null; body: PartStyle | null };
  logos: { svg: string | null; img: string | null; darkImg: string | null; touch: string | null };
  photos: { src: string; alt: string; width: number; height: number }[];
  animations: { src: string; kind: "video" | "gif" }[];
  next: { href: string; kind: "pricing" | "contact" | "about" }[];
};
export type BrandFacts = {
  colors: RoleColor[];
  fonts: BrandFonts & { fallbacks: { heading: string; body: string; mono: string } };
  parts: RawFacts["parts"];
  logos: RawFacts["logos"];
  photos: RawFacts["photos"];
  animations: RawFacts["animations"];
  pages: string[];
};

const MAX_PHOTOS = 10;
const MAX_ANIMATIONS = 4;

/** Runs in the page. Plain JavaScript only: it's serialized into the browser, so its numbers are named inside it. */
export const READ_FACTS = (): RawFacts => {
  const MAX_ELEMENTS = 2500;
  const MIN_SIDE = 2;
  const MIN_OPACITY = 0.1;
  const AREA_UNIT = 1000;
  const VIEW_W = 1280;
  const VIEW_H = 900;
  const MAX_AREA = VIEW_W * VIEW_H;
  const BORDER_UNIT = 50;
  const MAX_BUTTON_HEIGHT = 90;
  const MAX_BUTTON_WORDS = 40;
  const MIN_PHOTO = 400;
  const MAX_PHOTOS = 10;
  const MAX_ANIMATIONS = 4;
  const MAX_SVG = 60000;
  const DARK = 0.35;
  const RGB_MAX = 255;
  const LUMA_R = 0.299;
  const LUMA_G = 0.587;
  const LUMA_B = 0.114;
  const MIN_PHOTO_H = MIN_PHOTO / MIN_SIDE;
  const MAX_ALT = 120;
  const vis = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > MIN_SIDE && r.height > MIN_SIDE && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > MIN_OPACITY;
  };
  const css = (el: Element) => getComputedStyle(el);
  // Whitespace, taken out so "rgba(0, 0, 0, 0)" reads as "rgba(0,0,0,0)". Matches " "; leaves "0" alone.
  // https://regex101.com/?regex=%5Cs&testString=rgba(0%2C%200%2C%200%2C%200)
  const SPACE = /\s/g;
  const clear = (c: string) => c === "transparent" || c.replace(SPACE, "").endsWith(",0)");
  const ownText = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? "").join("").trim().length;
  const colors: ColorUse[] = [];
  const fonts: FontUse[] = [];
  const all = [...document.querySelectorAll("body *")].slice(0, MAX_ELEMENTS).filter(vis);
  const isButton = (el: Element) => el.matches("button, [role=button], input[type=submit], a[class*=btn i], a[class*=button i]");
  // A class word that marks brand color. Matches "btn-primary", "brand bar", "text_accent"; rejects "primarynav".
  // https://regex101.com/?regex=(%5E%7C%5B%5Cs_-%5D)(brand%7Cprimary%7Caccent)(%5B%5Cs_-%5D%7C%24)&flags=i&testString=btn-primary
  const BRAND_CLASS = /(^|[\s_-])(brand|primary|accent)([\s_-]|$)/i;
  const isBrand = (el: Element) => typeof el.className === "string" && BRAND_CLASS.test(el.className);
  const bgKind = (el: Element): ColorUse["kind"] => (isButton(el) && "button") || (isBrand(el) && "brand") || "bg";
  const fontKind = (el: Element): FontUse["kind"] => (el.closest("h1, h2, h3") && "heading") || (el.closest("code, pre, kbd") && "mono") || "body";
  all.forEach((el) => {
    const s = css(el);
    const r = el.getBoundingClientRect();
    const own = ownText(el);
    if (!clear(s.backgroundColor)) colors.push({ color: s.backgroundColor, kind: bgKind(el), weight: isButton(el) || isBrand(el) ? 1 : Math.min(r.width * r.height, MAX_AREA) / AREA_UNIT });
    if (own) colors.push({ color: s.color, kind: el.closest("a") && !isButton(el) ? "link" : "text", weight: own });
    if (parseFloat(s.borderTopWidth) > 0 && !clear(s.borderTopColor)) colors.push({ color: s.borderTopColor, kind: "border", weight: (r.width / BORDER_UNIT) * parseFloat(s.borderTopWidth) });
    if (own) fonts.push({ family: s.fontFamily, kind: fontKind(el), weight: own });
  });
  const part = (el: Element | undefined): PartStyle | null => {
    if (!el) return null;
    const s = css(el);
    return { bg: clear(s.backgroundColor) ? null : s.backgroundColor, color: s.color, radius: s.borderTopLeftRadius, padding: `${s.paddingTop} ${s.paddingRight} ${s.paddingBottom} ${s.paddingLeft}`, shadow: s.boxShadow === "none" ? null : s.boxShadow, weight: s.fontWeight, size: s.fontSize, family: s.fontFamily, transform: s.textTransform === "none" ? null : s.textTransform, border: parseFloat(s.borderTopWidth) > 0 ? `${s.borderTopWidth} ${s.borderTopStyle} ${s.borderTopColor}` : null };
  };
  // Words on a call to action. Matches "Get started", "Book a demo"; rejects "Read more".
  // https://regex101.com/?regex=demo%7Ccontact%7Cstart&flags=i&testString=Get%20started
  const CTA = /demo|contact|start|sign ?up|get started|talk|book|try|request|subscribe|join|buy|shop/i;
  const buttons = all.filter((el) => (isButton(el) || el.tagName === "A") && !clear(css(el).backgroundColor) && el.getBoundingClientRect().height < MAX_BUTTON_HEIGHT && (el.textContent ?? "").trim().length < MAX_BUTTON_WORDS);
  const button = buttons.sort((a, b) => Number(CTA.test(b.textContent ?? "")) - Number(CTA.test(a.textContent ?? "")))[0];
  const field = all.find((el) => el.matches("input[type=text], input[type=email], input:not([type]), textarea"));
  const heading = all.find((el) => el.matches("h1")) ?? all.find((el) => el.matches("h2"));
  const body = all.filter((el) => el.matches("p")).sort((a, b) => (b.textContent ?? "").length - (a.textContent ?? "").length)[0];
  const lum = (c: string) => {
    // The numbers in a CSS color. Matches "12" and "0.5" in "rgba(12, 34, 56, 0.5)"; skips "rgba".
    // https://regex101.com/?regex=%5Cd%2B(%5C.%5Cd%2B)%3F&flags=g&testString=rgba(12%2C%2034%2C%2056%2C%200.5)
    const NUMBERS = /\d+(\.\d+)?/g;
    const m = c.match(NUMBERS)?.map(Number) ?? [RGB_MAX, RGB_MAX, RGB_MAX];
    return (m[0]! * LUMA_R + m[1]! * LUMA_G + m[2]! * LUMA_B) / RGB_MAX;
  };
  const bgOf = (el: Element | null): string => {
    const found = el ? [el, ...(function* up(n: Element | null): Generator<Element> { if (n) { yield n; yield* up(n.parentElement); } })(el.parentElement)].find((n) => !clear(css(n).backgroundColor)) : null;
    return found ? css(found).backgroundColor : "rgb(255, 255, 255)";
  };
  const https = (u: string | null | undefined) => (u && u.startsWith("https://") ? u : null);
  const LOGO = "img[alt*=logo i], img[src*=logo i], img[class*=logo i], a[class*=logo i] img, [class*=logo i] img";
  const header = document.querySelector("header, nav, [class*=header i]");
  const headerSvg = header?.querySelector("a svg, [class*=logo i] svg") ?? null;
  const headerImg = (header?.querySelector(LOGO) ?? header?.querySelector("img")) as HTMLImageElement | null;
  const footerImg = ([...document.querySelectorAll(`footer ${LOGO}, footer img`)] as HTMLImageElement[]).find((i) => lum(bgOf(i)) < DARK) ?? null;
  const touch = (document.querySelector("link[rel=apple-touch-icon]") as HTMLLinkElement | null)?.href;
  const logoSrc = headerImg?.currentSrc || headerImg?.src;
  // A picture file ending .svg (icons and drawings, never photos). Matches "a.svg", "a.svg?v=2"; rejects "a.svg.png".
  // https://regex101.com/?regex=%5C.svg(%5C%3F%7C%24)&flags=i&testString=a.svg%3Fv%3D2
  const SVG_FILE = /\.svg(\?|$)/i;
  // A picture file ending .gif. Matches "hero.gif", "hero.gif?x=1"; rejects "hero.gift".
  // https://regex101.com/?regex=%5C.gif(%5C%3F%7C%24)&flags=i&testString=hero.gif
  const GIF_FILE = /\.gif(\?|$)/i;
  const imgs = ([...document.querySelectorAll("img")] as HTMLImageElement[]).filter((i) => i.naturalWidth >= MIN_PHOTO && i.naturalHeight >= MIN_PHOTO_H && !i.matches(LOGO) && https(i.currentSrc || i.src) && !SVG_FILE.test(i.currentSrc || i.src));
  const og = (document.querySelector("meta[property='og:image']") as HTMLMetaElement | null)?.content;
  const photos = [...(https(og) ? [{ src: og!, alt: "Share picture", width: 0, height: 0 }] : []), ...imgs.map((i) => ({ src: i.currentSrc || i.src, alt: (i.alt || "").slice(0, MAX_ALT), width: i.naturalWidth, height: i.naturalHeight }))]
    .filter((p, i, a) => a.findIndex((q) => q.src === p.src) === i)
    .slice(0, MAX_PHOTOS);
  const videos = ([...document.querySelectorAll("video")] as HTMLVideoElement[]).flatMap((v) => (https(v.currentSrc || v.src || v.querySelector("source")?.src) ? [{ src: v.currentSrc || v.src || v.querySelector("source")!.src, kind: "video" as const }] : []));
  const gifs = ([...document.querySelectorAll("img")] as HTMLImageElement[]).flatMap((i) => (GIF_FILE.test(i.src) && https(i.src) ? [{ src: i.src, kind: "gif" as const }] : []));
  // Nav links worth a second read, in order. Pricing matches "/pricing", "Plans"; contact matches "/contact-sales",
  // "Book a demo"; about matches "/about-us", "Our story". None match "/blog".
  // https://regex101.com/?regex=pricing%7Cplans&flags=i&testString=%2Fpricing
  const PRICING = /pricing|plans/i;
  // https://regex101.com/?regex=contact%7Cdemo%7Ctalk%7Csales&flags=i&testString=Book%20a%20demo
  const CONTACT = /contact|demo|talk|sales/i;
  // https://regex101.com/?regex=about%7Ccompany%7Cstory&flags=i&testString=Our%20story
  const ABOUT = /about|company|story/i;
  const NEXT: [RegExp, "pricing" | "contact" | "about"][] = [
    [PRICING, "pricing"],
    [CONTACT, "contact"],
    [ABOUT, "about"],
  ];
  const navLinks = ([...document.querySelectorAll("header a[href], nav a[href], footer a[href]")] as HTMLAnchorElement[]).filter((a) => a.host === location.host);
  const next = NEXT.flatMap(([re, kind]) => {
    const a = navLinks.find((l) => re.test(`${l.pathname} ${l.textContent ?? ""}`));
    return a ? [{ href: a.href.split("#")[0]!, kind }] : [];
  });
  const svg = headerSvg ? headerSvg.outerHTML : null;
  return {
    colors,
    themeColor: (document.querySelector("meta[name=theme-color]") as HTMLMetaElement | null)?.content ?? null,
    fonts,
    parts: { button: part(button), field: part(field), heading: part(heading), body: part(body) },
    logos: { svg: svg && svg.length < MAX_SVG ? svg : null, img: https(logoSrc), darkImg: https(footerImg?.currentSrc || footerImg?.src), touch: https(touch) },
    photos,
    animations: [...videos, ...gifs].slice(0, MAX_ANIMATIONS),
    next,
  };
};

/** The page to read after the home page: pricing first, then contact, then about. */
// One slash at the end of an address. Matches the "/" in "https://a.com/"; leaves "https://a.com/x" alone.
// https://regex101.com/?regex=%5C%2F%24&testString=https%3A%2F%2Fa.com%2F
const END_SLASH = /\/$/;
export const secondPage = (raw: RawFacts, home: string): string | null => raw.next.map((n) => n.href).find((h) => h.replace(END_SLASH, "") !== home.replace(END_SLASH, "")) ?? null;

/** One or two pages of raw facts as the fixed facts the guide writer gets and the card shows. */
export function factsFrom(pages: { url: string; raw: RawFacts }[]): BrandFacts {
  const [home] = pages;
  const fonts = brandFonts(pages.flatMap((p) => p.raw.fonts));
  const firstPart = (k: keyof RawFacts["parts"]) => pages.map((p) => p.raw.parts[k]).find(Boolean) ?? null;
  const photos = pages.flatMap((p) => p.raw.photos).filter((p, i, a) => a.findIndex((q) => q.src === p.src) === i);
  return {
    colors: colorRoles(pages.flatMap((p) => p.raw.colors), home?.raw.themeColor && hexOf(home.raw.themeColor)),
    fonts: { ...fonts, fallbacks: { heading: fallbackFor(fonts.heading, "heading"), body: fallbackFor(fonts.body, "body"), mono: fallbackFor(fonts.mono, "mono") } },
    parts: { button: firstPart("button"), field: firstPart("field"), heading: firstPart("heading"), body: firstPart("body") },
    logos: home?.raw.logos ?? { svg: null, img: null, darkImg: null, touch: null },
    photos: photos.slice(0, MAX_PHOTOS),
    animations: pages.flatMap((p) => p.raw.animations).slice(0, MAX_ANIMATIONS),
    pages: pages.map((p) => p.url),
  };
}

