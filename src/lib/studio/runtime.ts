// What a studio page runs on (docs/forms-chat-plan.md, Part 3): steps, show-if, required checks, progress and the
// thanks. The form script (src/lib/forms/element.ts) runs it on live forms; the studio's preview runs the same rules.

import { CALENDAR_CSS } from "./calendar.ts";
import { isFreeTop } from "../email/freeTop.ts";
import { AGE_IF, ageOn, splitIf } from "./showIf.ts";

export type Vals = Record<string, string | string[]>;

/** A text with the answers in it: {first_name} becomes what they typed, and an empty one leaves no stray comma.
 * {budget:n} is a number with its thousands apart. */
export function pipeText(template: string, v: Record<string, string | string[] | undefined>): string {
  return template
    .replace(/\{([A-Za-z][\w-]{0,60})(:n)?\}/g, (m, n: string, num?: string) => {
      if (!(n in v)) return m;
      const x = v[n];
      return Array.isArray(x) ? x.join(", ") : num && x && isFinite(+x) ? (+x).toLocaleString() : (x ?? "");
    })
    .replace(/[ ,]+([.!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Texts with answers in them ({first_name}), as written in data-cl-pipe (src/lib/studio/builder.ts). */
export function pipes(w: ParentNode, v: Vals) {
  w.querySelectorAll<HTMLElement>("[data-cl-pipe]").forEach((el) => (el.textContent = pipeText(el.getAttribute("data-cl-pipe")!, v)));
  // How far along a slider is, for the part of its line that's filled.
  w.querySelectorAll<HTMLInputElement>("input[type=range]").forEach((x) => x.style.setProperty("--p", `${((+x.value - +x.min) / (+x.max - +x.min || 1)) * 100}%`));
}

/** Choices in a new order for each visitor, once. */
export function shuffle(w: ParentNode) {
  w.querySelectorAll<HTMLElement>("[data-cl-shuffle]").forEach((box) => {
    const k = [...box.children];
    for (let i = k.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [k[i], k[j]] = [k[j]!, k[i]!];
    }
    box.append(...k);
  });
}

/** "None of these" (data-cl-none) clears the other ticks, and any other tick clears it. */
export function oneNone(e: { target: EventTarget | null }, w: ParentNode) {
  const el = e.target as HTMLInputElement | null;
  if (el?.type !== "checkbox" || !el.name || !el.checked) return;
  const none = el.hasAttribute("data-cl-none");
  w.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${CSS.escape(el.name)}"]`).forEach((x) => {
    if (x !== el && (none || x.hasAttribute("data-cl-none"))) x.checked = false;
  });
}

/** What a question's own limits say about its answer: its length, its number range, the most it may pick. */
export function limitMsg(el: HTMLInputElement, group: HTMLInputElement[]): string {
  if (el.type === "checkbox") {
    const most = Number(el.closest("[data-cl-limit]")?.getAttribute("data-cl-limit"));
    return most > 0 && group.filter((x) => x.checked).length > most ? `Select up to ${most}.` : "";
  }
  const t = el.value.trim();
  if (!t || el.type === "radio") return "";
  const lo = Number(el.getAttribute("minlength")),
    hi = Number(el.getAttribute("maxlength"));
  if (lo > 0 && t.length < lo) return `Write at least ${lo} characters.`;
  if (hi > 0 && t.length > hi) return `Use fewer than ${hi} characters.`;
  // Formatted text (a ZIP code, an ID): the page's own pattern, with its own words for a miss.
  const pat = el.getAttribute("pattern");
  if (pat) {
    try {
      if (!new RegExp(`^(?:${pat})$`).test(t)) return el.getAttribute("title") || "Enter a value in the correct format.";
    } catch {}
  }
  if (el.type === "number") {
    const n = Number(t),
      a = el.getAttribute("min"),
      b = el.getAttribute("max");
    if (!Number.isFinite(n)) return "Enter a number.";
    if (a && n < Number(a)) return `Enter ${a} or more.`;
    if (b && n > Number(b)) return `Enter ${b} or less.`;
  }
  return "";
}

/** Every named question's answer: a list for check boxes, the picked value for radios, the text for the rest. */
export function pageValues(w: ParentNode): Vals {
  const v: Vals = {};
  w.querySelectorAll<HTMLInputElement>("input[name],textarea[name],select[name]").forEach((el) => {
    const n = el.name;
    if (el.type === "radio") {
      if (el.checked) v[n] = el.value;
      else if (!(n in v)) v[n] = "";
    } else if (el.type === "checkbox") {
      const list = (Array.isArray(v[n]) ? v[n] : []) as string[];
      if (el.checked) list.push(el.value === "on" ? "yes" : el.value);
      v[n] = list;
    } else v[n] = el.value.trim();
  });
  return v;
}

const DAY = /^\d{4}-\d{2}-\d{2}/;
/** Today as YYYY-MM-DD where the visitor is, N days on. */
const dayAt = (n: number) => {
  const d = new Date(Date.now() + n * 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function clause(c: string, v: Vals): boolean {
  // A date within the next N days: move_in within 30 days.
  let m = /^([\w-]+)\s+within\s+(\d{1,4})\s+days$/i.exec(c);
  if (m) {
    const x = String(v[m[1]!] ?? "").slice(0, 10);
    return DAY.test(x) && x >= dayAt(0) && x <= dayAt(Number(m[2]));
  }
  // An age, from a date of birth: birth_date age < 18.
  m = AGE_IF.exec(c);
  if (m) {
    const age = ageOn(String(v[m[1]!] ?? ""), dayAt(0));
    if (age === null) return false;
    const than = Number(m[3]);
    return m[2] === ">" ? age > than : m[2] === "<" ? age < than : m[2] === ">=" ? age >= than : age <= than;
  }
  m = /^([\w-]+)\s+(filled|empty)$/i.exec(c);
  if (m) {
    const x = v[m[1]!];
    const f = Array.isArray(x) ? x.length > 0 : !!x;
    return m[2]!.toLowerCase() === "filled" ? f : !f;
  }
  m = /^([\w-]+)\s+in\s+\((.*)\)$/i.exec(c);
  if (m) {
    const list = [...m[2]!.matchAll(/'([^']*)'|"([^"]*)"|([^,\s]+)/g)].map((y) => y[1] ?? y[2] ?? y[3] ?? "");
    const x = v[m[1]!];
    return Array.isArray(x) ? x.some((y) => list.includes(y)) : list.includes(x ?? "");
  }
  m = /^([\w-]+)\s*(==|!=|>=|<=|>|<)\s*(?:'([^']*)'|"([^"]*)"|(\S+))$/.exec(c);
  if (!m) return true;
  const x = v[m[1]!];
  const val = m[3] ?? m[4] ?? m[5] ?? "";
  const list = Array.isArray(x) ? x : [x ?? ""];
  if (m[2] === "==") return list.includes(val);
  if (m[2] === "!=") return !list.includes(val);
  // Dates compare as days: start < '2026-12-01' is "before December 1".
  if (DAY.test(String(list[0])) && DAY.test(val)) {
    const a = String(list[0]).slice(0, 10),
      b = val.slice(0, 10);
    return m[2] === ">" ? a > b : m[2] === "<" ? a < b : m[2] === ">=" ? a >= b : a <= b;
  }
  const n = Number(list[0]);
  const t = Number(val);
  if (!Number.isFinite(n) || !Number.isFinite(t)) return false;
  return m[2] === ">" ? n > t : m[2] === "<" ? n < t : m[2] === ">=" ? n >= t : n <= t;
}

/** A show-if: clauses joined with and / or (and binds first). */
export const holds = (expr: string, v: Vals) => splitIf(expr, "or").some((part) => splitIf(part, "and").every((c) => clause(c.trim(), v)));

/** Whether an element shows by the page's conditions (not by which page is open): every show-if around it holds. */
export function showsByIf(el: Element, v: Vals): boolean {
  for (let p: Element | null = el; p; p = p.parentElement) {
    const e = p.getAttribute("data-cl-show-if");
    if (e && !holds(e, v)) return false;
  }
  return true;
}

/**
 * The answers to send and to price: an answer a show-if hides is dropped, as on every form, so a choice picked and
 * then hidden by a later change is never charged. Twice, so a question hidden because its parent is hidden goes too.
 */
export function shownValues(w: ParentNode, v: Vals): Vals {
  let cur = v;
  for (let pass = 0; pass < 2; pass++) {
    const keep = new Set<string>();
    w.querySelectorAll<HTMLInputElement>("input[name],textarea[name],select[name]").forEach((el) => {
      if (showsByIf(el, cur)) keep.add(el.name);
    });
    cur = Object.fromEntries(Object.entries(v).filter(([k]) => keep.has(k)));
  }
  return cur;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** `at` is the page in view, by its place on the form, and `open` goes back to one (a fill saved for later). */
export type PageRun = { done(): void; start(): void; at(): number; open(page: number): void; refresh(): void; errors(byName: Record<string, string>): void; busy(on: boolean): void; alert(text: string): void };

/**
 * What sits around the thank-you, to hide once it's sent: everything but the logo, so the form's own heading and
 * line go too, on one-page and multi-page forms alike. The welcome screen hides on its own.
 */
export function around(thanks: Element, w: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  const add = (el: Element): void => {
    if (el.matches("img[data-cl-logo],[data-cl-cover],.cl-badges")) return;
    if (!el.querySelector("img[data-cl-logo]")) out.push(el as HTMLElement);
    else for (const c of el.children) add(c);
  };
  for (let n: Element | null = thanks; n && n !== w && n.parentElement; n = n.parentElement)
    for (const sib of n.parentElement.children) if (sib !== n && !sib.contains(thanks)) add(sib);
  return out;
}

/** Where the consent line goes: above the row of buttons the send button sits in, else right above the button. */
export function consentSpot(send: Element, w: Element): Element {
  const row = send.parentElement;
  return row && row !== w && row.querySelectorAll("button,a").length > 1 && !row.matches("form,section,[data-cl-step]") ? row : send;
}

/**
 * Where what comes before the send goes (consent, the bot check, a code): at the send button, or on the last screen
 * everyone sees when an answer can hide the one with the button (one question at a time, one.ts).
 */
export function sendSpot(w: Element): Element | null {
  const here = w.querySelector("[data-cl-send-here] > .cl-one-nav");
  const send = [...w.querySelectorAll("[type=submit]")].find((b) => !b.closest("[data-cl-thanks]"));
  return here ?? (send ? consentSpot(send, w) : null);
}

/**
 * Whether the page in view is the last one for these answers, though others follow it: its Next then says what the send
 * button says (data-cl-sends keeps its own word) and sends.
 */
export function endsHere(w: ParentNode, steps: HTMLElement[], shown: HTMLElement[], at: number): boolean {
  w.querySelectorAll<HTMLElement>("[data-cl-sends]").forEach((b) => {
    b.textContent = b.getAttribute("data-cl-sends");
    b.removeAttribute("data-cl-sends");
  });
  const ends = at < steps.length - 1 && shown.length > 0 && shown[shown.length - 1] === steps[at];
  const words = ends && [...w.querySelectorAll("[type=submit]")].filter((b) => !b.closest("[data-cl-thanks]")).pop()?.textContent?.trim();
  if (words)
    steps[at]!.querySelectorAll<HTMLElement>("[data-cl-next]").forEach((b) => {
      if (b.children.length) return;
      b.setAttribute("data-cl-sends", b.textContent ?? "");
      b.textContent = words;
    });
  return ends;
}

// The Claritia badge under a live form on the trial ("Made with Claritia"; the small one with the mark and the name is no longer used). It links to
// the website with ?ref=form, so every form sent is a way in. Its own look, whatever the form wears.
const BADGE_MARK =
  '<svg width=16 height=16 viewBox="0 0 32 32"><rect width=32 height=32 rx=8 fill=#0C8C5E /><g fill=#fff><g opacity=.35><rect x=4 y=8 width=10 height=6 rx=3 /><rect x=18 y=8 width=10 height=6 rx=3 /><rect x=4 y=18 width=10 height=6 rx=3 /></g><rect x=18 y=18 width=10 height=6 rx=3 /></g></svg>';
export const BADGE_CSS =
  ".cl-badges{flex:none!important;display:flex;justify-content:center;padding:20px 16px 16px}.cl-badge{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:99px;background:#fff;color:#333;box-shadow:0 0 0 1px #0002;font:500 12px Inter,system-ui,sans-serif;text-decoration:none;white-space:nowrap}.cl-badge b{font-weight:600}.cl-small{padding:4px 10px;font-size:11px}";

/** The badge row for a plan's badge kind; null when the plan has none. */
export function badgeRow(kind: "full" | "small" | "none" | undefined): HTMLElement | null {
  if (!kind || kind === "none") return null;
  const row = document.createElement("div");
  row.className = "cl-badges";
  row.innerHTML = `<a class="cl-badge${kind === "small" ? " cl-small" : ""}" href="https://tryclaritia.com/?ref=form" target=_blank rel=noopener>${BADGE_MARK}${kind === "small" ? "" : "<span>Made with</span>"}<b>Claritia</b></a>`;
  return row;
}

/** Errors are tied to their question and read out as they appear (docs/studio-v2-plan.md 6.4). */
export function linkErrors(w: ParentNode) {
  w.querySelectorAll<HTMLElement>("[data-cl-error-for]").forEach((e, i) => {
    if (!e.id) e.id = `cl-err-${i}`;
    e.setAttribute("aria-live", "polite");
    w.querySelectorAll(`[name="${CSS.escape(e.getAttribute("data-cl-error-for")!)}"]`).forEach((x) => {
      const d = x.getAttribute("aria-describedby") ?? "";
      if (!d.split(" ").includes(e.id)) x.setAttribute("aria-describedby", `${d} ${e.id}`.trim());
    });
  });
}

/** Focus always shows, choice cards with hidden inputs too, the consent line takes its own row above the button, and
 * motion stops for people who ask for less. */
export const ACCESS_CSS =
  CALENDAR_CSS +
  // The welcome screen: its words and Start in the middle of the page.
  "[data-cl-cover]{display:flex;flex-direction:column;align-items:center;gap:14px;max-width:620px;box-sizing:border-box;margin-inline:auto;text-align:center}[data-cl-cover][hidden]{display:none}[data-cl-cover]>.logo{margin-bottom:6px}[data-cl-cover] .btn{margin-top:8px}" +
  "[data-cl-behind-cover],[data-cl-cta]:not([href]){display:none!important}[data-cl-cta]{text-decoration:none}.cl-later{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px;margin-top:10px}.cl-later p{flex:1 0 100%;margin:0;text-align:center}.cl-later .field{flex:1 1 200px;width:auto;min-width:0}.cl-later .cl-ask{min-height:44px;padding:0 12px;border:0;background:none;color:inherit;font:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer}.cl-consent,.cl-notice{flex:1 0 100%;margin:14px 0 8px}.cl-unit{display:flex;align-items:center;gap:8px}.cl-unit>input{flex:1;min-width:0}.cl-switch input{appearance:none;-webkit-appearance:none;width:36px;height:20px;border-radius:999px;background:rgba(127,127,127,.45);position:relative;flex:none;margin:0;cursor:pointer}.cl-switch input::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .15s}.cl-switch input:checked{background:var(--brand-primary,#111)}.cl-switch input:checked::after{transform:translateX(16px)}.cl-section{display:flex;flex-direction:column;gap:inherit}.cl-progress{height:6px;border-radius:999px;background:rgba(127,127,127,.2);overflow:hidden}.cl-progress>i{display:block;height:100%;width:calc(var(--cl-progress,0)*100%);background:var(--brand-primary,currentColor);transition:width .3s}.cl-review{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:6px 16px;margin:0}.cl-review dt{opacity:.7}.cl-review dd{margin:0;overflow-wrap:anywhere}.cl-timer{font-variant-numeric:tabular-nums}" +
  // Pages slide in (back slides the other way), and confetti falls on a thank-you that asks for it.
  "[data-cl-step]:not([hidden]),[data-cl-thanks]:not([hidden]){animation:cl-in .36s cubic-bezier(.22,1,.36,1)}[data-cl-dir=b] [data-cl-step]:not([hidden]){animation-name:cl-bk}@keyframes cl-in{from{opacity:0;transform:translateX(32px)}}@keyframes cl-bk{from{opacity:0;transform:translateX(-32px)}}.cl-conf{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:9}.cl-conf i{position:absolute;top:-12px;width:8px;height:13px;border-radius:2px;animation:cl-fall 2.4s cubic-bezier(.25,.6,.4,1) forwards}@keyframes cl-fall{to{transform:translate(var(--x),105vh) rotate(var(--r));opacity:0}}" +
  "@layer base{:where(input,button,select,textarea,a,summary):focus-visible{outline:2px solid currentColor;outline-offset:2px}label:has(input:focus-visible){outline:2px solid currentColor;outline-offset:2px}}@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}";

/** Confetti over `box` for a moment (none for people who ask for less motion). */
export function confetti(box: HTMLElement) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (getComputedStyle(box).position === "static") box.style.position = "relative";
  const c = document.createElement("div");
  c.className = "cl-conf";
  c.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 70; i++) {
    const b = document.createElement("i");
    b.style.cssText = `left:${Math.random() * 100}%;background:hsl(${(i * 47) % 360} 85% 58%);animation-delay:${Math.random() * 0.5}s;--x:${Math.round((Math.random() - 0.5) * 180)}px;--r:${Math.round(Math.random() * 900)}deg`;
    c.append(b);
  }
  box.append(c);
  setTimeout(() => c.remove(), 3200);
}

/** The page box: the page's .page, else the root. */
export const pageBox = (w: HTMLElement) => w.querySelector<HTMLElement>(".page") ?? w;

/**
 * Which page of how many, as CSS variables: --cl-page and --cl-pages on each page and on the progress bar, counting
 * only the pages this person sees. A form's own CSS draws the bar's parts and the "2 / 4" beside a page's name.
 */
export function pageCounts(w: ParentNode, shown: HTMLElement[], at: number) {
  const set = (el: HTMLElement, i: number) => {
    el.style.setProperty("--cl-page", String(i + 1));
    el.style.setProperty("--cl-pages", String(Math.max(1, shown.length)));
  };
  shown.forEach(set);
  w.querySelectorAll<HTMLElement>("[data-cl-progress]").forEach((el) => set(el, at));
}

/** The welcome screen in view (or not): everything else on the page waits behind it. */
export function showCover(page: HTMLElement, cover: HTMLElement, on: boolean) {
  if (cover.parentElement !== page) page.prepend(cover);
  cover.hidden = !on;
  for (const x of page.children) if (x !== cover) x.toggleAttribute("data-cl-behind-cover", on);
}

/**
 * Run a page in `w`. `onSend` gets the answers once every shown question checks out. `refresh` draws again once
 * the form script's second part arrives.
 */
export function runPage(w: HTMLElement, onSend: (v: Vals) => void, onNext: (page: HTMLElement, v: Vals) => boolean = () => true): PageRun {
  const steps = [...w.querySelectorAll<HTMLElement>("[data-cl-step]")];
  const thanks = w.querySelector<HTMLElement>("[data-cl-thanks]");
  const page = pageBox(w);
  // The welcome screen: shown first, until Start (or an answer from an email, or an error the server sends back).
  const cover = w.querySelector<HTMLElement>("[data-cl-cover]");
  let onCover = !!cover;
  let at = 0;
  linkErrors(w);
  shuffle(w);
  let finished = false;
  const errFor = (n: string) => w.querySelector<HTMLElement>(`[data-cl-error-for="${CSS.escape(n)}"]`);
  // A page with a timer (data-cl-timer, in seconds) moves on by itself when its time is up.
  let timed = -1;
  let tick = 0;
  const timer = () => {
    const st = steps[at];
    const secs = Number(st?.getAttribute("data-cl-timer"));
    if (finished || onCover || !st || !(secs > 0)) {
      clearInterval(tick);
      timed = -1;
      return;
    }
    if (timed === at) return;
    clearInterval(tick);
    timed = at;
    const end = Date.now() + secs * 1000;
    let left = st.querySelector<HTMLElement>("[data-cl-timer-left]");
    if (!left) {
      left = document.createElement("p");
      left.className = "text cl-timer";
      left.setAttribute("data-cl-timer-left", "");
      left.setAttribute("aria-live", "off");
      st.prepend(left);
    }
    const show = () => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      left!.textContent = `Time remaining ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (s > 0) return;
      clearInterval(tick);
      if (at < steps.length - 1 && !ends) move(1);
      else send();
    };
    show();
    tick = window.setInterval(show, 500);
  };
  // The page in view is the last one for these answers.
  let ends = false;
  const apply = () => {
    // An answer that's hidden doesn't count, so what followed it hides too, as in what's sent.
    const v = shownValues(w, pageValues(w));
    w.querySelectorAll<HTMLElement>("[data-cl-show-if]").forEach((el) => {
      if (!el.hasAttribute("data-cl-step")) el.hidden = !holds(el.getAttribute("data-cl-show-if")!, v);
    });
    const shown = steps.filter((s) => !s.hasAttribute("data-cl-show-if") || holds(s.getAttribute("data-cl-show-if")!, v));
    steps.forEach((s, i) => (s.hidden = finished || i !== at));
    if (thanks) thanks.hidden = !finished;
    // The thank-you takes the form's place, heading included (the logo stays).
    if (finished && thanks) for (const x of around(thanks, w)) x.hidden = true;
    const pos = shown.indexOf(steps[at]!);
    const p = steps.length ? (finished ? 1 : (Math.max(0, pos) + 1) / Math.max(1, shown.length)) : finished ? 1 : 0;
    w.querySelectorAll<HTMLElement>("[data-cl-progress]").forEach((el) => el.style.setProperty("--cl-progress", String(p)));
    pageCounts(w, shown, Math.max(0, pos));
    ends = endsHere(w, steps, shown, at);
    pipes(w, v);
    if (cover) showCover(page, cover, onCover && !finished);
    timer();
    return shown;
  };
  const start = () => {
    if (!onCover) return;
    onCover = false;
    apply();
    visible(steps[at] ?? w)[0]?.focus();
  };
  const visible = (scope: ParentNode) => [...scope.querySelectorAll<HTMLInputElement>("input[name],textarea[name],select[name]")].filter((el) => el.type !== "hidden" && !el.closest("[hidden]"));
  const check = (scope: ParentNode) => {
    let ok = true;
    const seen = new Set<string>();
    for (const el of visible(scope)) {
      if (seen.has(el.name)) continue;
      seen.add(el.name);
      const group = visible(scope).filter((x) => x.name === el.name);
      const filled = el.type === "radio" || el.type === "checkbox" ? group.some((x) => x.checked) : !!el.value.trim();
      let msg = "";
      if (group.some((x) => x.required) && !filled) msg = "This field is required.";
      else if (el.type === "email" && el.value && !EMAIL.test(el.value.trim())) msg = "Enter a valid email.";
      // A work email field refuses common free mail on its own page, before Next (the server checks the full list).
      else if (el.type === "email" && el.value && el.getAttribute("data-cl-check") === "work_email" && isFreeTop(el.value)) msg = "Use your work email.";
      else msg = limitMsg(el, group);
      group.forEach((x) => x.setAttribute("aria-invalid", msg ? "true" : "false"));
      const e = errFor(el.name);
      if (e) e.textContent = msg;
      if (msg && ok) {
        ok = false;
        el.focus();
      }
    }
    return ok;
  };
  const move = (dir: number) => {
    const shown = apply();
    let i = at + dir;
    while (i >= 0 && i < steps.length && !shown.includes(steps[i]!)) i += dir;
    if (i >= 0 && i < steps.length) at = i;
    w.setAttribute("data-cl-dir", dir < 0 ? "b" : "f");
    apply();
  };
  const clear = (e: Event) => {
    const n = (e.target as HTMLInputElement | null)?.name;
    if (!n) return;
    const er = errFor(n);
    if (er) er.textContent = "";
    w.querySelectorAll(`[name="${CSS.escape(n)}"]`).forEach((x) => x.setAttribute("aria-invalid", "false"));
  };
  const send = () => {
    if (check(w)) onSend(pageValues(w));
  };
  // Before anything reads the answers, so prices, show-ifs and the send all see the same ticks.
  w.addEventListener("change", (e) => oneNone(e, w), true);
  w.addEventListener("input", (e) => (clear(e), apply()));
  w.addEventListener("change", (e) => (clear(e), apply()));
  w.addEventListener("click", (e) => {
    const t = (e.target as Element | null)?.closest?.("[data-cl-next],[data-cl-back],[data-cl-start],[type=submit]");
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute("data-cl-start")) return start();
    if (t.hasAttribute("data-cl-back")) return move(-1);
    if (t.hasAttribute("data-cl-next")) return void (check(steps[at] ?? w) && (ends ? send() : onNext(steps[at] ?? w, pageValues(w)) && move(1)));
    send();
  });
  w.addEventListener("submit", (e) => (e.preventDefault(), send()));
  apply();
  let note: HTMLElement | null = null;
  let burst = false;
  return {
    done: () => {
      finished = true;
      apply();
      if (!burst && thanks?.hasAttribute("data-cl-confetti")) {
        burst = true;
        confetti(page);
      }
    },
    start,
    at: () => at,
    open: (page) => {
      onCover = false;
      const shown = apply();
      // The page they stopped on, or the nearest one before it that these answers still show.
      at = Math.max(0, Math.min(Math.round(page) || 0, steps.length - 1));
      while (at > 0 && !shown.includes(steps[at]!)) at--;
      apply();
    },
    refresh: () => void apply(),
    errors: (byName) => {
      onCover = false;
      let first = -1;
      for (const [n, msg] of Object.entries(byName)) {
        const e = errFor(n);
        if (e) e.textContent = msg;
        w.querySelectorAll(`[name="${CSS.escape(n)}"]`).forEach((x) => x.setAttribute("aria-invalid", "true"));
        // A block holds its answer under data-cl-name: an empty one on an earlier page opens that page.
        const s = steps.findIndex((st) => st.querySelector(`[name="${CSS.escape(n)}"],[data-cl-name="${CSS.escape(n)}"]`));
        if (s >= 0 && (first < 0 || s < first)) first = s;
      }
      if (first >= 0) at = first;
      apply();
    },
    busy: (on) => w.querySelectorAll<HTMLButtonElement>("[type=submit]").forEach((b) => (b.disabled = on)),
    alert: (text) => {
      note?.remove();
      note = null;
      if (!text) return;
      note = document.createElement("p");
      note.className = "cl-alert";
      note.setAttribute("role", "alert");
      note.textContent = text;
      const btn = [...w.querySelectorAll("[type=submit]")].find((b) => !b.closest("[hidden]"));
      if (btn) btn.after(note);
      else w.append(note);
    },
  };
}
