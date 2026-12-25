// A team's own calendar on a form's thank-you (docs/forms-calendar.md): Calendly, Cal.com, HubSpot Meetings and the
// rest, from a pasted link or a pasted embed code. Only the address is ever read out of what's pasted: no script of it
// runs or is kept. The page holds it as <div data-cl-calendar="https://...">, and the form draws the frame itself with
// the person's name and email filled in. An address that isn't a calendar we know can only be the button's link, so a
// form never frames a page nobody checked. The list is the tools that offer a frame of their own; the others (TidyCal,
// Chili Piper, Bookings with me) open from the button. Pure but for drawCalendars. Browser and server.

type Who = { first?: string; last?: string; email?: string };
type Tool = {
  name: string;
  host: RegExp;
  /** The booking pages on that host, when it holds other pages too. */
  path?: RegExp;
  /** The name and email, as this tool's address takes them. */
  fill?: (set: (k: string, v?: string) => void, who: Who, name: string) => void;
};
const both: Tool["fill"] = (set, who, name) => (set("name", name), set("email", who.email));

const TOOLS: Tool[] = [
  // embed_domain is what makes Calendly say how tall it is.
  { name: "Calendly", host: /^(www\.)?calendly\.com$/, path: /^\/[^/]+/, fill: (set, who, name) => (both(set, who, name), set("embed_type", "Inline"), set("embed_domain", "1")) },
  // Never `embed`: with it Cal.com stays blank until its own script answers from the page around it.
  { name: "Cal.com", host: /^((app|www)\.)?cal\.(com|eu)$|^[a-z0-9-]+\.cal\.(com|eu)$/, path: /^\/[^/]+/, fill: both },
  { name: "HubSpot Meetings", host: /^meetings(-[a-z0-9]+)?\.hubspot\.com$/, path: /^\/[^/]+/, fill: (set, who) => (set("embed", "true"), set("firstName", who.first), set("lastName", who.last), set("email", who.email)) },
  { name: "SavvyCal", host: /^savvycal\.com$/, path: /^\/[^/]+\/[^/]+/, fill: (set, who, name) => (set("display_name", name), set("email", who.email)) },
  { name: "Google Calendar", host: /^calendar\.google\.com$/, path: /^\/calendar\/appointments\/(schedules\/)?[\w-]{10,}/, fill: (set) => set("gv", "true") },
  { name: "Microsoft Bookings", host: /^outlook\.(office365|office)\.com$/, path: /^\/(owa\/calendar\/.+\/bookings|book\/)/i },
  { name: "Acuity Scheduling", host: /^(app\.acuityscheduling\.com|[a-z0-9-]+\.as\.me|[a-z0-9-]+\.acuityscheduling\.com)$/, fill: (set, who) => (set("firstName", who.first), set("lastName", who.last), set("email", who.email)) },
  { name: "YouCanBookMe", host: /^[a-z0-9-]+\.youcanbook\.me$/ },
  { name: "Zoho Bookings", host: /^[a-z0-9-]+\.zohobookings\.(com|eu|in|com\.au)$/ },
  { name: "Koalendar", host: /^(www\.)?koalendar\.com$/, path: /^\/(e|u)\/[^/]+/ },
];
/** The calendars a form can hold, by name. */
export const CALENDAR_TOOLS = TOOLS.map((t) => t.name);

const read = (raw: string): URL | null => {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.username && !u.password && !u.port && u.hostname.includes(".") ? u : null;
  } catch {
    return null;
  }
};
const toolOf = (u: URL) => TOOLS.find((t) => t.host.test(u.hostname) && (!t.path || t.path.test(u.pathname)));

/** The address as it's kept: a calendar we know, https, with nobody's name in it. "" for anything else. */
export function cleanCalendar(raw: string): string {
  const u = read(raw.trim());
  if (!u) return "";
  // Google's Share link names which of the owner's accounts is open; visitors have their own.
  if (u.hostname === "calendar.google.com") u.pathname = u.pathname.replace(/^\/calendar\/u\/\d+\//, "/calendar/");
  // Cal.com's embed pages stay blank without its script; the same page without "embed" doesn't.
  if (/(^|\.)cal\.(com|eu)$/.test(u.hostname)) u.pathname = u.pathname.replace(/\/embed\/?$/, "");
  if (!toolOf(u)) return "";
  for (const k of ["embed", "embed_type", "embed_domain", "name", "first_name", "last_name", "firstName", "lastName", "display_name", "email"]) u.searchParams.delete(k);
  return u.href.length <= 480 ? u.href : "";
}

/** The tool an address belongs to, by name. */
export const calendarName = (url: string): string => {
  const u = read(url);
  return (u && toolOf(u)?.name) ?? "";
};

const BOOKED: Record<string, (d: Record<string, unknown>) => boolean> = {
  Calendly: (d) => d.event === "calendly.event_scheduled",
  // A page of Cal.com says so in any frame, with or without its own script around it.
  "Cal.com": (d) => d.originator === "CAL" && (d.type === "bookingSuccessfulV2" || d.type === "bookingSuccessful"),
  "HubSpot Meetings": (d) => d.meetingBookSucceeded === true,
};

/** Whether this calendar tells the page around it that a time was booked. The others can't. */
export const reportsBooking = (url: string): boolean => calendarName(url) in BOOKED;

/** Whether a message from the calendar's frame says a time was booked. */
export const saysBooked = (tool: string, data: unknown): boolean => {
  let d = data;
  // HubSpot has sent its messages as text too.
  if (typeof d === "string" && d.startsWith("{") && d.length < 20_000)
    try {
      d = JSON.parse(d);
    } catch {
      return false;
    }
  return !!d && typeof d === "object" && !!BOOKED[tool]?.(d as Record<string, unknown>);
};

/** Whether an origin is the tool's own: a tool can move its page to another of its hosts. */
const fromTool = (origin: string, tool: string) => {
  try {
    const u = new URL(origin);
    return u.protocol === "https:" && !!TOOLS.find((t) => t.name === tool)?.host.test(u.hostname);
  } catch {
    return false;
  }
};

/** What someone pasted: a calendar for the form, a page for the button, or nothing usable. */
export type Pasted = { calendar: string; name: string } | { link: string } | null;

/**
 * A pasted link, or the address inside a pasted embed code: a frame's src, Calendly's data-url and initInlineWidget,
 * HubSpot's data-src, Cal.com's calLink, SavvyCal's link and TidyCal's data-path. A bare "calendly.com/maya" counts.
 */
export function readCalendar(raw: string): Pasted {
  const t = raw.replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim().slice(0, 20_000);
  if (!t) return null;
  const found: string[] = [];
  const code = /[<{(]/.test(t);
  if (!code) found.push(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
  else {
    const all = (re: RegExp) => [...t.matchAll(re)].map((m) => m[1]!.trim());
    // Cal.com and SavvyCal name the page, not its whole address. Cal.com's own origin says which server it's on.
    const cal = all(/\bcalLink["']?\s*[:=]\s*["'{]*\s*([\w./?=&%+-]+)/g).concat(all(/\bdata-cal-link\s*=\s*["']([^"']+)["']/g));
    const at = all(/\bcalOrigin["']?\s*[:=]\s*["']([^"']+)["']/g).concat(all(/\borigin["']?\s*:\s*["']([^"']+)["']/g))[0];
    const base = /^https:\/\//.test(at ?? "") ? at!.replace("://app.cal.com", "://cal.com").replace(/\/$/, "") : "https://cal.com";
    found.push(...cal.map((x) => `${base}/${x.replace(/^\//, "")}`));
    if (/savvycal/i.test(t)) found.push(...all(/\blink\s*:\s*["']([\w./-]+)["']/g).map((x) => `https://savvycal.com/${x.replace(/^\//, "")}`));
    if (/tidycal/i.test(t)) found.push(...all(/\bdata-path\s*=\s*["']([\w./-]+)["']/g).map((x) => `https://tidycal.com/${x.replace(/^\//, "")}`));
    found.push(...all(/\b(?:data-url|data-src)\s*=\s*["']([^"']+)["']/g), ...all(/<iframe\b[^>]*?\ssrc\s*=\s*["']([^"']+)["']/gi), ...all(/\burl\s*:\s*["']([^"']+)["']/g), ...all(/<a\b[^>]*?\shref\s*=\s*["']([^"']+)["']/gi));
  }
  for (const x of found) {
    const calendar = cleanCalendar(x.replace(/^\/\//, "https://"));
    if (calendar) return { calendar, name: calendarName(calendar) };
  }
  // Never the tool's own script or stylesheet: only a link someone can open.
  const link = found.map((x) => read(x.replace(/^\/\//, "https://"))).find((u) => u && !/\.(js|css)$/i.test(u.pathname));
  return link ? { link: link.href } : null;
}

/** Whether a page's thank-you still waits for the team's calendar: a button that opens nothing, and no calendar. */
export function wantsCalendar(html: string): boolean {
  const box = /<section[^>]*\sdata-cl-thanks[^>]*>[\s\S]*?<\/section>/.exec(html)?.[0];
  // An opening tag with data-cl-cta and an href, in either order.
  const buttons = box?.match(/<a\b[^>]*\sdata-cl-cta[^>]*>/g) ?? [];
  return !!box && !box.includes("data-cl-calendar=") && buttons.length > 0 && !buttons.some((a) => /\shref="[^"]+"/.test(a));
}

const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/**
 * A form's page with this calendar on its thank-you, as Studio's own Calendar box puts it: after the thank-you's button,
 * which the live form then leaves out. A link that isn't a calendar we know becomes the button's own. A page with no
 * thank-you is left as it is. The page is one Claritia wrote (formToPage), so its thank-you has no section inside it.
 */
export function withCalendar(html: string, pasted: Pasted): string {
  if (!pasted) return html;
  // <section data-cl-thanks hidden id="thanks">...</section>
  // https://regex101.com/?regex=%3Csection%5B%5E%3E%5D*%5Csdata-cl-thanks%5B%5E%3E%5D*%3E%5B%5Cs%5CS%5D*%3F%3C%5C%2Fsection%3E&testString=%3Csection%20data-cl-thanks%20hidden%3EThanks%3C%2Fsection%3E
  return html.replace(/<section[^>]*\sdata-cl-thanks[^>]*>[\s\S]*?<\/section>/, (box) => {
    if ("link" in pasted) return box.replace(/<a class="btn" data-cl-cta>/, () => `<a class="btn" data-cl-cta href="${attr(pasted.link)}">`);
    return box.replace(/<\/section>$/, () => `<div data-cl-calendar="${attr(pasted.calendar)}"></div></section>`);
  });
}

/** The frame's address, with the person's name and email filled in. "" when the kept address isn't a calendar. */
export function calendarSrc(kept: string, who: Who = {}): string {
  const clean = cleanCalendar(kept);
  if (!clean) return "";
  const u = new URL(clean);
  const set = (k: string, v?: string) => void (v && u.searchParams.set(k, v.slice(0, 200)));
  toolOf(u)!.fill?.(set, who, [who.first, who.last].filter(Boolean).join(" "));
  // Spaces as %20: not every calendar reads a plus sign as one.
  u.search = u.search.replace(/\+/g, "%20");
  return u.href;
}

export const CALENDAR_CSS =
  "[data-cl-calendar]{align-self:stretch;width:100%}[data-cl-calendar]:empty{display:none}[data-cl-calendar] iframe{display:block;width:100%;height:700px;border:0;background:#fff;color-scheme:light}[data-cl-calendar] a{display:inline-block;padding:12px;font-size:14px;color:inherit}.thanks:has([data-cl-calendar]){justify-content:flex-start;min-height:0}";

/**
 * Draws each calendar on the page once, with a link under it for a browser or a site that blocks frames. `still` is the
 * Studio's canvas: the calendar shows and takes no clicks. `booked` is called once, when a time is booked.
 */
export function drawCalendars(w: ParentNode, who: Who = {}, still = false, booked?: () => void) {
  w.querySelectorAll<HTMLElement>("[data-cl-calendar]").forEach((box) => {
    const src = calendarSrc(box.getAttribute("data-cl-calendar") ?? "", who);
    if (!src || box.querySelector("iframe")) return;
    const f = document.createElement("iframe");
    f.src = src;
    f.title = "Select a time";
    f.allow = "payment; fullscreen";
    f.referrerPolicy = "strict-origin-when-cross-origin";
    if (still) {
      f.tabIndex = -1;
      f.style.pointerEvents = "none";
      return box.replaceChildren(f);
    }
    const a = document.createElement("a");
    a.href = src.replace(/([?&])(embed|embed_type|embed_domain|gv)=[^&]*/g, "$1").replace(/[?&]+$/, "").replace(/([?&])&+/g, "$1");
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "Open the calendar in a new tab";
    box.replaceChildren(f, a);
    // Calendly and HubSpot say how tall they are, so the page scrolls and the calendar doesn't.
    const tool = calendarName(src);
    let told = false;
    const heard = (e: MessageEvent) => {
      if (!f.isConnected) return removeEventListener("message", heard);
      if (e.source !== f.contentWindow || !fromTool(e.origin, tool)) return;
      if (booked && !told && saysBooked(tool, e.data)) {
        told = true;
        booked();
      }
      const d = e.data as { event?: string; payload?: { height?: string }; height?: number } | null;
      const px = Math.round(d?.event === "calendly.page_height" ? parseFloat(d.payload?.height ?? "") : Number(d?.height));
      if (px >= 300 && px <= 3000) f.style.height = `${px}px`;
    };
    addEventListener("message", heard);
  });
}
