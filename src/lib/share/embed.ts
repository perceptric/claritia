// The code a form goes on a website with (Share, docs/sharing-plan.md): one script tag, then the
// <claritia-form> element in the mode picked. The element reads these attributes
// (src/lib/forms/element.ts). Runs in the browser and on the server.

export type FormMode = "inline" | "full" | "popup" | "slider" | "popover" | "sidetab" | "sticky";
export type Opens = "click" | "10" | "30" | "exit";

export type FormEmbed = {
  mode: FormMode;
  /** Popup and slider: a click on the site's button, a number of seconds, or leaving the page. */
  opens?: Opens;
  /** Popup: small, medium or large. */
  size?: "s" | "m" | "l";
  /** Slider: which side it comes from. */
  side?: "left" | "right";
  /** Sticky bar: along the top or the bottom edge (docs/v4-kd.md). */
  place?: "top" | "bottom";
  /** The button text for a click (popup, slider) and the side tab's text. */
  text?: string;
  /** Popover: its icon and the short note beside it. */
  icon?: "chat" | "calendar" | "form" | "logo";
  note?: string;
  /** Popup, slider, popover: not again by itself for someone who sent it. */
  once?: boolean;
  /** Over the page on a phone: the whole screen (default), or as on a computer. */
  phoneFull?: boolean;
  /** In the page: a fixed width in pixels (it never grows past the space it's in), else it fills the space. */
  width?: number | null;
  /** In the page: a fixed height in pixels (the form scrolls inside it), else it fits the form. */
  height?: number | null;
  /** In the page or full page: no background of its own, so the site's shows through. */
  clear?: boolean;
};

/** Text safe inside a double-quoted attribute or between tags. */
export const safe = (s: string, max = 60) =>
  s
    .replace(/[\u0000-\u001f]/g, " ")
    .trim()
    .slice(0, max)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

export const scriptTag = (origin: string) => `<script src="${origin}/forms/v1.js" async></script>`;

const OVER = new Set<FormMode>(["popup", "slider", "popover", "sidetab"]);
/** Whether a mode shows over the page (so the phone setting applies). */
export const overPage = (m: FormMode) => OVER.has(m);

/** The attributes and the button a form needs for its mode. */
export function formEmbedCode(origin: string, formId: string, o: FormEmbed): string {
  const id = safe(formId, 80);
  const attrs: string[] = [`form-id="${id}"`];
  const opens = o.opens ?? "click";
  const popupAttr = opens === "click" ? "click" : opens === "exit" ? "exit" : `delay:${opens}`;
  let button = "";
  switch (o.mode) {
    case "full":
      attrs.push("full");
      break;
    case "popup":
      attrs.push(`popup="${popupAttr}"`, `size="${o.size ?? "m"}"`);
      break;
    case "slider":
      attrs.push(`slider="${o.side === "left" ? "left" : "right"}"`, `popup="${popupAttr}"`);
      break;
    case "popover":
      attrs.push("popover", `icon="${o.icon ?? "chat"}"`);
      if (o.note?.trim()) attrs.push(`note="${safe(o.note)}"`);
      break;
    case "sidetab":
      attrs.push(`side-tab="${safe(o.text || "Contact us", 40)}"`);
      break;
    case "sticky":
      // A bar along an edge: it shows by itself (at once when nothing else is picked) and stays as on a computer.
      attrs.push(`sticky="${o.place === "top" ? "top" : "bottom"}"`, `popup="${opens === "click" ? "delay:0" : popupAttr}"`);
      if (o.once) attrs.push("once");
      break;
  }
  if ((o.mode === "popup" || o.mode === "slider") && opens === "click") button = `\n<button data-claritia-open="${id}">${safe(o.text || "Open the form")}</button>`;
  if (o.once && (o.mode === "popup" || o.mode === "slider") && opens !== "click") attrs.push("once");
  if (overPage(o.mode) && o.phoneFull === false) attrs.push(`mobile="keep"`);
  if (o.clear && (o.mode === "inline" || o.mode === "full")) attrs.push("clear");
  if (o.mode === "inline") {
    const px = (n: number | null | undefined, lo: number, hi: number) => (typeof n === "number" && Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(lo, n))) : null);
    const w = px(o.width, 280, 2000);
    const h = px(o.height, 200, 4000);
    const style = [w ? `width:${w}px;max-width:100%` : "", h ? `height:${h}px;overflow:auto` : ""].filter(Boolean).join(";");
    if (style) attrs.push(`style="${style}"`);
  }
  return `${scriptTag(origin)}\n<claritia-form ${attrs.join(" ")}></claritia-form>${button}`;
}

/** The site builders Share has steps for. */
export type Plat = "webflow" | "wordpress" | "framer" | "wix" | "squarespace" | "shopify" | "html";
export const PLATS: { v: Plat; l: string; domain?: string; how: string }[] = [
  { v: "webflow", l: "Webflow", domain: "webflow.com", how: "A Code Embed element" },
  { v: "wordpress", l: "WordPress", domain: "wordpress.org", how: "A Custom HTML block" },
  { v: "framer", l: "Framer", domain: "framer.com", how: "An Embed, set to HTML" },
  { v: "wix", l: "Wix", domain: "wix.com", how: "An Embed HTML element" },
  { v: "squarespace", l: "Squarespace", domain: "squarespace.com", how: "An Embed block" },
  { v: "shopify", l: "Shopify", domain: "shopify.com", how: "A Custom Liquid section" },
  { v: "html", l: "Any site", how: "The page's HTML" },
];

/**
 * How to put the code on a site in each builder, in a few words a step. `over`: the code shows over the page (a popup,
 * slider, popover, side tab or floating button), so it goes in the site's footer code where the builder has one.
 */
export function embedSteps(p: Plat, over: boolean): string[] {
  switch (p) {
    case "webflow":
      return over ? ["Paste into Site settings, Custom code, Footer code", "Publish your site"] : ["Paste into a Code Embed", "Publish your site"];
    case "wordpress":
      return ["Paste into a Custom HTML block", "Update the page"];
    case "framer":
      return over ? ["Paste into Site settings, Custom code, End of <body>", "Publish your site"] : ["Paste into an Embed, set to HTML", "Set its width to Fill and its height to Fit", "Publish your site"];
    case "wix":
      return over ? ["Paste into Settings, Custom code, Body - end", "Pick All pages and apply. It needs a Premium plan"] : ["Paste into an Embed HTML box", "Make the box tall enough, then publish"];
    case "squarespace":
      return over ? ["Paste into Settings, Code injection, Footer", "Save. It needs the Business plan or higher"] : ["Paste into an Embed block, as a code snippet", "Save the page"];
    case "shopify":
      return over ? ["Paste into theme.liquid, just before </body>", "Save"] : ["Paste into a Custom Liquid section", "Save"];
    default:
      return over ? ["Paste just before </body>, in your shared footer", "Publish your site"] : ["Paste where the form should go", "Publish the page"];
  }
}

/** A Studio page's code in one block to paste into a page: the brand's stylesheet, then the form's, then its HTML. */
export function pageHtmlCss(p: { html: string; css: string; brand: string }): string {
  return `<style>\n${p.brand.trim()}\n\n${p.css.trim()}\n</style>\n${p.html.trim()}\n`;
}
