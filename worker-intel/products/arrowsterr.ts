// Arrowsterr's getting-started emails (docs/transactional-build.md, "Our own products"), as its app designed them. The
// app decides who gets which one and when, and calls each by its event with the person's own details. `product.ts
// workflows` puts them in its workspace once, as drafts. From then on they're edited there, not here. Until one is
// live the app sends its own copy of it (src/lib/claritiaFlow.ts there), so the event names and details match that file.

import { button, col, edge, gap, heading, one, pad, part, picture, put, RIGHT, round, section, text, type Decls } from "../../src/lib/design/email/gallery/kit.ts";
import type { Block, EmailCond, Section } from "../../src/lib/design/email/doc.ts";
import { FOLDERS, type MailSpec, type Piece } from "./arrowsterrMails.ts";
import type { Mail, Product } from "./types.ts";

const APP = "https://app.arrowsterr.com";
/** The app's own colors (src/lib/emailKit.ts there), light and dark. */
const C = { shell: "#f5f5f5", panel: "#ffffff", soft: "#fafafa", line: "#ebebeb", ink: "#171717", quiet: "#737373", blue: "#0943b0", white: "#ffffff", onBlue: "#bacae9", pill: "#3061bd" };
const D = { shell: "#161614", panel: "#1f1f1d", soft: "#1a1a18", line: "#2c2c29", ink: "#e8e8e3", quiet: "#9a9a95", btn: "#4f7fe0" };
const HERO = "linear-gradient(135deg, #062f80 0%, #0943b0 55%, #2e66d9 100%)";
const SIDE = 20;
const INNER = 32;
const HERO_WIDTH = 494;

const e = (key: string, fallback?: string) => `{{event.${key}${fallback === undefined ? "" : `|${fallback}`}}}`;
const known = (key: string): EmailCond => ({ field: `event.${key}`, op: "is_set" });
const unknown = (key: string): EmailCond => ({ field: `event.${key}`, op: "is_not_set" });
const when = <T extends Block | Section>(c: EmailCond, x: T): T => ({ ...x, showIf: c });

// Words -----------------------------------------------------------------------------------------------------------------

const ink = (html: string | string[], s: Decls = {}) => text(html, { s: { "font-size": "15px", "line-height": "24px", color: C.ink, ...s }, dark: { color: D.ink } });
const quiet = (html: string, s: Decls = {}) => text(html, { s: { "font-size": "13px", "line-height": "18px", color: C.quiet, ...s }, dark: { color: D.quiet } });
const white = (html: string, s: Decls = {}) => text(html, { s: { "font-size": "15px", "line-height": "22px", color: C.white, ...s }, dark: { color: C.white } });

// Sections --------------------------------------------------------------------------------------------------------------

/** A piece of the white panel: its sides line up with the piece above. */
const panel = (s: Section, top: number, bottom: number, last = false): Section => {
  const line = { "border-left-color": D.line, "border-right-color": D.line, ...(last ? { "border-bottom-color": D.line } : {}) };
  put(s.id, "section", {
    base: { "background-color": C.panel, "margin-left": `${SIDE}px`, "margin-right": `${SIDE}px`, ...pad(top, INNER, bottom), ...edge("left", C.line), ...edge("right", C.line), ...(last ? { ...edge("bottom", C.line), "border-bottom-left-radius": "12px", "border-bottom-right-radius": "12px" } : {}) },
    "base:dark": { "background-color": D.panel, ...line },
    phone: { "margin-left": "12px", "margin-right": "12px", "padding-left": "24px", "padding-right": "24px" },
  });
  return s;
};
const plain = (blocks: Block[], top = 0, bottom = 0) => panel(one({}, blocks), top, bottom);

/** The hero: the logo above it, then the animated scene, a tag, the title and one big value. */
const hero = (o: { scene: string; alt: string; kicker: string; title: string; sub?: string; subIf?: string; more?: Block[] }): Section[] => {
  const logo = picture({ src: `${APP}/brand/arrowsterr-logo-color.png`, alt: "Arrowsterr" }, "wide", 152);
  if (logo.type === "image") logo.align = "left";
  // Its dark words need a light plate in dark mode. A phone keeps its size.
  put(logo.id, "image", { "base:dark": { "background-color": C.white, ...pad(6, 8), ...round(6) }, phone: { "max-width": "152px" } });
  const head = one({ "margin-left": `${SIDE}px`, "margin-right": `${SIDE}px`, ...pad(32, 4, 20) }, [logo]);
  const title = heading(o.title, 27, 1, { s: { color: C.white, "font-size": "28px", "line-height": "34px", "letter-spacing": "-0.7px" }, dark: { color: C.white } });
  const tag = text(o.kicker, { s: { "font-size": "12px", "line-height": "18px", "font-weight": "600", "letter-spacing": "0.5px", "text-transform": "uppercase", "text-align": "center", color: C.white, "background-color": C.pill, width: `${Math.round(o.kicker.replace(/\{\{.*?\}\}/g, "Oct 26 to Nov 1").length * 8.6 + 24)}px`, ...pad(3, 0), ...round(20) }, dark: { color: C.white } });
  const body = one(
    { "background-color": C.blue, "background-image": HERO, "margin-left": `${SIDE}px`, "margin-right": `${SIDE}px`, "border-top-left-radius": "12px", "border-top-right-radius": "12px", "border-bottom-left-radius": "0px", "border-bottom-right-radius": "0px", ...pad(32, INNER, 30) },
    [picture({ src: `${APP}/emails/${o.scene}.gif`, alt: o.alt }, "wide", HERO_WIDTH, round(12)), gap(24), tag, gap(14), title, ...(o.sub ? [gap(8), o.subIf ? when(known(o.subIf), white(o.sub, { color: C.onBlue })) : white(o.sub, { color: C.onBlue })] : []), ...(o.more?.length ? [gap(22), ...o.more] : [])],
    { phone: { "margin-left": "12px", "margin-right": "12px" } },
  );
  return part("hero", head, body);
};
/** The hero's one big value, with the words under it. */
const big = (value: string, words: string): Block[] => [
  heading(value, 27, 2, { s: { color: C.white, "font-size": "56px", "line-height": "62px", "letter-spacing": "-2px" }, dark: { color: C.white }, phone: { "font-size": "42px", "line-height": "48px" } }),
  white(words, { "font-size": "14px", color: C.onBlue }),
];

/** "Hi Sam," and the first lines. */
const hello = (...lines: (string | [EmailCond, string])[]) => part("hello", plain([ink(`Hi ${e("first_name", "there")},`, { "margin-bottom": "12px" }), ...lines.map((l) => (typeof l === "string" ? ink(l, { "margin-bottom": "12px" }) : when(l[0], ink(l[1], { "margin-bottom": "12px" }))))], 28, 0));
const label = (words: string, c?: EmailCond) => {
  const s = plain([quiet(words, { "font-size": "12px", "line-height": "16px", "font-weight": "500" })], 20, 8);
  return part("label", c ? when(c, s) : s);
};

type Tone = "good" | "bad" | "blue" | "spark" | "neutral";
const TONES: Record<Tone, [back: string, front: string]> = { good: ["#e6f4ee", "#0b7a54"], bad: ["#fdecea", "#b42318"], blue: ["#e8eefa", "#0943b0"], spark: ["#fff4dc", "#8a4b00"], neutral: ["#f0f0f0", "#404040"] };
type Line = { title: string; meta?: string; right?: string; tone?: Tone; url?: string; if?: EmailCond };
/** Lines with a title, a quieter line under it, and a value or a tag on the right. */
const lines = (...list: Line[]) =>
  part(
    "lines",
    ...list.map((l) => {
      const said = [ink(l.url ? `<a href="${l.url}">${l.title}</a>` : l.title, { "font-size": "14px", "line-height": "20px", "font-weight": "500" }), ...(l.meta ? [quiet(l.meta)] : [])];
      const [back, front] = TONES[l.tone ?? "neutral"];
      const tag = l.tone ? { "background-color": back, color: front, "font-size": "12px", "line-height": "18px", "font-weight": "500", "text-align": "center", ...pad(2, 6), ...round(6), "margin-top": "2px" } : { ...RIGHT, "font-size": "14px", "line-height": "20px" };
      const value = l.right ? text(l.right, { s: { color: C.ink, ...tag }, dark: l.tone ? { "background-color": back, color: front } : { color: D.ink } }) : null;
      const s = panel(value ? section({}, [col(76, ...said), col(24, value)], { keep: true }) : one({}, said), 10, 10);
      put(s.id, "section", { base: edge("top", C.line), "base:dark": { "border-top-color": D.line } });
      return l.if ? when(l.if, s) : s;
    }),
  );
/** A checklist: `mark` is the step's number, or a tick once it's done. */
const steps = (...list: [mark: string, title: string, meta?: string][]) =>
  part(
    "steps",
    ...list.map(([mark, title, meta], i) => {
      const dot = text(mark, { s: { width: "24px", "font-size": "12px", "line-height": "24px", "font-weight": "600", "text-align": "center", color: C.blue, "background-color": "#e8eefa", ...round(12) }, dark: { color: C.blue, "background-color": "#e8eefa" } });
      const s = panel(section({}, [col(9, dot), col(91, ink(title, { "font-size": "14px", "line-height": "20px", "font-weight": "500", "padding-top": "2px" }), ...(meta ? [quiet(meta)] : []))], { keep: true }), 10, 10);
      if (i) put(s.id, "section", { base: edge("top", C.line), "base:dark": { "border-top-color": D.line } });
      return s;
    }),
  );
/** Words in a soft box. */
const box = (words: string, c?: EmailCond) => {
  const b = text(words, { s: { "background-color": C.soft, "font-size": "14px", "line-height": "21px", color: C.ink, ...pad(12, 14), ...round(8), ...edge("top", C.line), ...edge("right", C.line), ...edge("bottom", C.line), ...edge("left", C.line) }, dark: { "background-color": D.soft, color: D.ink, "border-top-color": D.line, "border-right-color": D.line, "border-bottom-color": D.line, "border-left-color": D.line } });
  const s = plain([b], 8, 8);
  return part("box", c ? when(c, s) : s);
};
const note = (words: string) => part("note", plain([quiet(words, { "line-height": "20px" })], 14, 0));

/** The button and the rest of the white panel, then why the reader got it. `links`: what the last line offers. */
const finish = (o: { go?: string; more?: Block[]; sign?: boolean; why: string; links: string }): Section[] => {
  const act: Block[] = [];
  if (o.go) {
    const b = { ...button(o.go), url: e("url") } as Block;
    put(b.id, "button", { base: { "background-color": C.blue, color: C.white, "font-size": "14px", "line-height": "20px", "font-weight": "500", ...pad(10, 20), ...round(100) }, "base:dark": { "background-color": D.btn, color: C.white } });
    act.push(b);
  }
  const signed = () => [gap(18), ink("Talk soon,", { "line-height": "22px" }), ink(e("sign", "Zippie and the Arrowsterr team"), { "line-height": "22px", "font-weight": "500" }), when(known("sign_role"), quiet(e("sign_role", "")))];
  const close = panel(one({}, [...act, ...(o.more ?? []), ...(o.sign === false ? [] : signed())]), 22, 32, true);
  const offers: Record<string, string> = { billing: ` <a href="${e("billing_url", `${APP}/settings/billing`)}">Billing</a>`, stop: ` <a href="${e("stop_url")}">Unsubscribe</a> &nbsp; <a href="${e("emails_url")}">Choose your emails</a>` };
  const foot = [`${o.why}${offers[o.links] ?? ""}`, `Arrowsterr, AI visibility and SEO in one place. &nbsp; <a href="https://docs.arrowsterr.com">Help</a> &nbsp; <a href="https://arrowsterr.com/privacy">Privacy</a>`].map((w) => {
    const t = quiet(w, { "font-size": "12px" });
    put(t.id, "link", { base: { color: C.quiet, "font-weight": "400" }, "base:dark": { color: D.quiet } });
    return t;
  });
  return part("end", close, one({ "margin-left": `${SIDE}px`, "margin-right": `${SIDE}px`, ...pad(20, 4, 40) }, [foot[0]!, gap(12), foot[1]!]));
};
/** The end of a getting-started email: its button, a quieter link, a friendly last line and who it's from. */
const end = (go: string, last: string, o: { more?: [words: string, key: string]; admin?: true } = {}): Section[] =>
  finish({
    go,
    more: [...(o.more ? [gap(12), when(known(o.more[1]), quiet(`<a href="${e(o.more[1])}">${o.more[0]}</a>`, { "font-size": "14px" }))] : []), gap(14), quiet(last, { "line-height": "20px" })],
    why: o.admin ? "You get this because you're an admin of this workspace." : "You get tips and feature emails for this workspace.",
    links: o.admin ? "billing" : "stop",
  });

/** What each plan includes: the details' names, then the trial, Starter and Pro. */
const plans = (n: number) =>
  part(
    "plans",
    ...["cols", ...Array.from({ length: n }, (_, i) => `row${i + 1}`)].map((row, i) => {
      const cell = (key: string, bold: boolean) => ink(e(`${row}_${key}`, ""), { "font-size": i ? "14px" : "13px", "line-height": "20px", "text-align": "center", ...(bold || !i ? { "font-weight": "600" } : {}), ...(!i ? { color: bold ? C.blue : C.quiet } : {}) });
      const s = panel(section({}, [col(40, i ? quiet(e(`${row}_label`, "")) : quiet("&nbsp;")), col(20, cell("trial", false)), col(20, cell("starter", true)), col(20, cell("pro", false))], { keep: true }), 10, 10);
      put(s.id, "section", { base: edge("bottom", C.line), "base:dark": { "border-bottom-color": D.line } });
      return i ? when(known(`${row}_label`), s) : s;
    }),
  );

const all = (...parts: Section[][]) => parts.flat();
const mail = (subject: string, preheader: string, make: () => Section[]): Mail => ({ mail: subject, preheader, to: APP, make });
const flow = (name: string, event: string, m: Mail): Product["workflows"][number] => ({ name, event, instant: true, steps: [m] });

// The other emails: their words are in arrowsterrMails.ts -------------------------------------------------------------------

const safe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A part that may be left out can't make a detail required, so there every one has words for when it's missing: none. */
const soft = (s: string, key?: string) => safe(key ? s.replace(/\{\{event\.(\w+)\}\}/g, "{{event.$1|}}") : s);
const orHome = (url: string) => url.replace(/^\{\{event\.(\w+)\}\}$/, `{{event.$1|${APP}}}`);
const maybe = <T extends Block | Section>(key: string | undefined, x: T): T => (key ? when(known(key), x) : x);
/** One piece as a block of its own, for under the button. */
const block = (p: Piece): Block[] => {
  if ("code" in p) return [maybe(p.if, ink(soft(p.code, p.if), { "font-size": "28px", "line-height": "36px", "font-weight": "600", "letter-spacing": "4px" }))];
  if ("label" in p) return [gap(14), maybe(p.if, quiet(soft(p.label, p.if)))];
  return "small" in p ? [gap(14), maybe(p.if, quiet(soft(p.small, p.if), { "line-height": "20px" }))] : [];
};
const pieces = (list: Piece[], greet: boolean): Section[][] => {
  const out: Section[][] = [];
  let words: Block[] = greet ? [ink(`Hi ${e("first_name", "there")},`, { "margin-bottom": "12px" })] : [];
  const flush = () => {
    if (words.length) out.push(part("words", plain(words, out.length ? 14 : 28, 0)));
    words = [];
  };
  for (const p of list) {
    if ("p" in p) {
      words.push(maybe(p.if, ink(soft(p.p, p.if), { "margin-bottom": "12px" })));
      continue;
    }
    flush();
    if ("label" in p) out.push(label(soft(p.label, p.if), p.if ? known(p.if) : undefined));
    else if ("callout" in p) out.push(box(soft(p.callout, p.if), p.if ? known(p.if) : undefined));
    else if ("lines" in p) out.push(lines(...p.lines.map((l) => ({ ...l, title: soft(l.title, l.if), meta: l.meta && soft(l.meta, l.if), right: l.right && soft(l.right, l.if), url: l.url && orHome(l.url), if: l.if ? known(l.if) : undefined }))));
    else if ("small" in p) out.push(part("note", maybe(p.if, plain([quiet(soft(p.small, p.if), { "line-height": "20px" })], 14, 0))));
  }
  flush();
  return out;
};
const drawn = (m: MailSpec): Product["workflows"][number] => ({
  name: m.name,
  event: m.event,
  instant: true,
  ...(m.hide ? { hide: true as const } : {}),
  steps: [
    mail(m.subject, m.preheader, () =>
      all(
        hero({ scene: m.scene, alt: m.alt, kicker: safe(m.kicker), title: safe(m.title), sub: m.sub && soft(m.sub, m.subIf), subIf: m.subIf, more: m.visual && big(soft(m.visual.value, m.visual.if), soft(m.visual.words, m.visual.if)).map((b) => maybe(m.visual!.if, b)) }),
        ...pieces(m.blocks, m.greet !== false),
        finish({
          go: m.button,
          more: [...(m.link ? [gap(12), maybe(m.link[1]!.match(/event\.(\w+)/)?.[1], quiet(`<a href="${orHome(m.link[1]!)}">${safe(m.link[0]!)}</a>`, { "font-size": "14px" }))] : []), ...m.after.flatMap(block)],
          sign: m.sign,
          why: safe(m.foot),
          links: m.links,
        }),
      ),
    ),
  ],
});

// Pieces that a few emails share -------------------------------------------------------------------------------------------

const zippie = (rest: string) => `Zippie, the Arrowsterr mascot, ${rest}`;
/** The brands AI names, most first: name and share. */
const topBrands = (n: number) => lines(...Array.from({ length: n }, (_, i) => ({ title: e(`brand${i + 1}`, ""), right: e(`share${i + 1}`, ""), if: known(`brand${i + 1}`) })));
/** One AI answer: the engine, the question and who it named. */
const answer = (missed: boolean) =>
  all(
    label(missed ? "Missed answer" : "Sample answer", known("engine")),
    box(
      `<b>${e("engine", "")}</b><br>${e("question", "")}<br><br>${e("named", "")}${missed ? `<br><br>Not named: <b>${e("brand")}</b>` : ""}`,
      known("engine"),
    ),
  );
const face = () => [
  ...big(`${e("share")} vs ${e("rival_share", "")}`, `${e("brand")} vs ${e("rival", "")}`).map((b) => when(known("rival"), b)),
  ...big(e("share"), "of AI answers name you").map((b) => when(unknown("rival"), b)),
];
const welcomeSteps = () =>
  steps(...([1, 2, 3, 4, 5] as const).map((n): [string, string, string?] => [e(`mark${n}`, String(n)), ["Workspace", "Brand", "First answers", "10 prompts", "Content Plan"][n - 1]!, [undefined, "Paste your website and Arrowsterr does the rest", "From every AI, usually within a day", "The questions your buyers ask AI", "The pages to write so AI quotes you"][n - 1]]));

export const ARROWSTERR: Product = {
  folder: "Getting started",
  fields: [],
  page: { light: C.shell, dark: D.shell },
  look: {
    font: "'Inter', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    fontUrl: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
    text: C.ink,
    muted: C.quiet,
    background: C.white,
    inputBg: C.soft,
    border: C.line,
    accent: C.blue,
    buttonBg: C.blue,
    buttonText: C.white,
    buttonRadius: 100,
    buttonWeight: 500,
    radius: 12,
  },
  workflows: [
    flow("Welcome", "tips_welcome", mail(`Welcome${e("hi", "")}! Your first AI answers for ${e("brand")} are on the way`, "First numbers from every AI, usually within a day.", () =>
      all(
        hero({ scene: "welcome", alt: zippie("smiling beside tiles that slide into place"), kicker: "Welcome", title: `Welcome! ${e("brand")}'s first AI answers land within a day`, sub: e("sub", "Here's your first week."), more: [white(`${e("done")} of 5 done`, { "font-weight": "600" })] }),
        hello(`We're so glad you're here! We're already asking every AI about ${e("brand")}.`, "Answers usually land within a day. Check your prompts meanwhile, since they shape your score."),
        welcomeSteps(),
        end("Open your workspace →", "If you get stuck on anything, just reply and our team will help."),
      ),
    )),
    flow("Welcome, no brand yet", "tips_welcome_no_brand", mail(`Welcome${e("hi", "")}! See what ChatGPT says about your brand`, "Add your website to see how often AI names you.", () =>
      all(
        hero({ scene: "plug", alt: zippie("beside a plug lifting toward a socket"), kicker: "Welcome", title: "Welcome! Let's see what AI says about you", sub: e("sub", "Here's your first week."), more: [white(`${e("done")} of 5 done`, { "font-weight": "600" })] }),
        hello("We're so glad you're here! Add your website to get started.", "Arrowsterr suggests your prompts and competitors, so you never start from a blank page."),
        welcomeSteps(),
        end("Add your brand →", "If you get stuck on anything, just reply and our team will help."),
      ),
    )),
    flow("Add your brand", "tips_add_brand", mail("Your first AI visibility score takes 2 minutes", "Paste your website. Arrowsterr suggests the prompts and competitors.", () =>
      all(
        hero({ scene: "plug", alt: zippie("beside a plug lifting toward a socket"), kicker: "Quick setup", title: "2 minutes to your first AI visibility score", sub: "Your workspace is ready. It just needs a brand.", more: big("2 min", "from your website to your first score") }),
        hello("All it takes is your website. Arrowsterr suggests prompts and competitors from it.", "You can change any of them later, so there's no pressure to get it perfect."),
        steps(["1", "Website", "Paste your homepage address"], ["2", "Prompts and competitors", "Suggested for you, and easy to edit"], ["3", "First AI answers", "Usually within a day"]),
        end("Add your brand →", "Happy to help if anything feels unclear. Just reply to this email."),
      ),
    )),
    flow("First look, a competitor leads", "tips_first_look_behind", mail(`${e("rival")} shows up in AI answers more than ${e("brand")}`, `${e("rival")} is in ${e("rival_share")} of answers. ${e("brand")} is in ${e("share")}.`, () =>
      all(
        hero({ scene: "dish", alt: zippie("beside a satellite dish turning to listen"), kicker: "First look", title: "Here's who AI recommends instead of you", sub: `From your first ${e("answers")} AI answers.`, more: face() }),
        hello("Your first answers are in! A first look usually shows a few gaps, and that's what it's for.", [known("engine"), `${e("rival")} leads for now. Here's one answer where AI skipped ${e("brand")}, so you can see what to fix.`], [unknown("engine"), `${e("rival")} leads for now.`]),
        label("Top brands"),
        topBrands(4),
        answer(true),
        end("See every answer →", "Pages that answer questions like these are usually how brands climb."),
      ),
    )),
    flow("First look, the brand leads", "tips_first_look_leading", mail(`${e("brand")} is in ${e("share")} of AI answers so far`, `From your first ${e("answers")} answers.`, () =>
      all(
        hero({ scene: "dish", alt: zippie("beside a satellite dish turning to listen"), kicker: "First look", title: `AI names ${e("brand")} more than anyone so far`, sub: `From your first ${e("answers")} AI answers.`, more: face() }),
        hello(`Your first answers are in, and ${e("brand")} leads so far!`, "It's worth keeping an eye on, because AI answers shift from week to week."),
        label("Top brands", known("brand1")),
        topBrands(4),
        answer(false),
        end("See every answer →", "Pages that answer questions like these are usually how brands climb."),
      ),
    )),
    flow("Meet Zippie", "tips_zippie", mail(e("subject", "Meet Zippie, your helper inside Arrowsterr"), "He reads your answers and competitors, so you can ask in plain words.", () =>
      all(
        hero({ scene: "relay", alt: zippie("smiling beside a hub whose paths light up tile by tile"), kicker: "Meet Zippie", title: "Meet Zippie, your helper inside Arrowsterr", sub: `He knows ${e("brand")}'s answers, prompts and competitors.` }),
        hello("Zippie is the assistant built into Arrowsterr. He knows all your workspace's data.", "Ask him anything, like you'd ask a teammate. We've typed a first question in for you."),
        label("Your first question"),
        box(e("question")),
        label("What else he can do"),
        lines(
          { title: "Pull apart a competitor", meta: "Where they're named, and the sources AI trusts for them" },
          { title: "Write a page for a missed question", meta: "A full draft in your brand's voice" },
          { title: "Check a page for problems", meta: "Titles, speed, structured data and links" },
          { title: "Look up keywords and websites", meta: "Searches a month, and what a competitor ranks for" },
        ),
        note(`A question usually uses ${e("cost")} of the ${e("tasks")} in your trial, so there's lots of room to explore.`),
        end("Ask Zippie →", "Zippie never changes your site on his own. You approve every fix before it goes live."),
      ),
    )),
    flow("Add prompts", "tips_prompts", mail("The questions your buyers ask AI", `${e("brand")} tracks ${e("prompts")}. A few more give you a truer score.`, () =>
      all(
        hero({ scene: "query", alt: zippie("thinking beside a big question mark"), kicker: "Prompts", title: "Add the questions your buyers ask AI", sub: "More prompts, truer score.", more: big(`${e("count")}/${e("limit")}`, "prompts tracked") }),
        hello(`${e("brand")} tracks ${e("prompts")} so far, which is a good start.`, "A few more give you a truer score, since one answer can swing a small sample a lot."),
        label("Prompt ideas", known("idea1")),
        lines(...[1, 2, 3, 4].map((n) => ({ title: e(`idea${n}`, ""), right: e(`stage${n}`, ""), tone: "blue" as const, if: known(`idea${n}`) }))),
        end("Add prompts →", "A good rule is to add the ones that sound like your buyers and skip the rest."),
      ),
    )),
    flow("Make a Content Plan", "tips_content_plan", mail("Turn your AI gaps into a content plan", `The pages to write for ${e("site")}, closest to a sale first.`, () =>
      all(
        hero({ scene: "format", alt: zippie("smiling beside lines of a page snapping into order"), kicker: "Content Plan", title: "Get the pages to write so AI quotes you", sub: e("sub", "Planned for your site in one click.") }),
        hello(`A Content Plan lists the pages to write where AI skips ${e("brand")}.`, "It starts with the ones closest to a sale, so your first hour of writing counts most."),
        lines(
          { title: "New pages", meta: "For questions where AI names someone else", right: "Ready to buy", tone: "blue" },
          { title: "Page updates", meta: "Small changes to pages you already have", right: "Update", tone: "spark" },
          { title: "Briefs", meta: "An outline for each page, ready to write from", right: "Ready", tone: "good" },
        ),
        end("Make my Content Plan →", "It takes one click to start, and we'll email you when it's ready."),
      ),
    )),
    flow("Try Research", "tips_research", mail(e("subject", "See what your competitors rank for on Google"), "Keywords, top pages and backlinks for any website, inside your trial.", () =>
      all(
        hero({ scene: "loupe", alt: zippie("beside a magnifying glass sweeping over a page"), kicker: "Research", title: "See what your competitors rank for", sub: `Keyword and website research is in your trial for ${e("brand")}.` }),
        hello("Arrowsterr has Google research too, right next to your AI answers.", "It helps to start with a competitor, since their best pages show what your buyers search for."),
        label("Your competitors", known("site1")),
        lines(...[1, 2, 3].map((n) => ({ title: e(`site${n}`, ""), meta: e(`site${n}_about`, ""), url: e(`site${n}_url`, APP), if: known(`site${n}`) }))),
        label("Also in Research"),
        lines(
          { title: "Keyword research", meta: "Searches a month, how hard it is to rank, and related ideas", url: `${APP}/research/keywords` },
          { title: "Backlinks", meta: "The sites that link to a page, so you know who to ask next", url: `${APP}/research/backlinks` },
          { title: "Keyword gap", meta: "Searches a competitor shows up for on Google where you don't", url: `${APP}/research/competitors` },
        ),
        note(`A lookup uses ${e("cost")} of the ${e("tasks")} in your trial, so you can try plenty.`),
        end(e("button", "Open Research →"), "A good first lookup is your own site, so you have something to compare competitors against."),
      ),
    )),
    flow("Write your first draft", "tips_first_draft", mail(e("subject", "Write your first draft with Arrowsterr"), `Research, outline and article in ${e("brand")}'s voice. Your trial includes ${e("drafts")} per brand.`, () =>
      all(
        hero({ scene: "laptop", alt: zippie("beside a laptop with its lid opening"), kicker: "First draft", title: "Write your first draft in your own voice", sub: `Your trial includes ${e("drafts")} for each brand.` }),
        hello("Your Content Plan is ready! The quickest way to see it work is to draft its top piece.", `The Writer researches, outlines and writes in ${e("brand")}'s voice, so you skip the blank page.`),
        label("Top of your plan", known("piece")),
        lines({ title: e("piece", ""), meta: e("searches", ""), right: e("stage", "Planned"), tone: "blue", if: known("piece") }),
        box("Tip: add a few pages you love under Tone of voice, so the draft sounds like you.", known("voice_url")),
        end("Write the draft →", "We'll email you when the draft is ready, so you can get on with your day while it writes.", { more: ["Set your tone of voice", "voice_url"] }),
      ),
    )),
    flow("3 days left on the trial", "trial_ending", mail(`${e("left")} left on your Arrowsterr trial`, "Pick a plan to keep every AI checked daily. Nothing is deleted.", () =>
      all(
        hero({ scene: "slow", alt: zippie("beside a conveyor belt that slows down"), kicker: "Trial", title: `${e("left")} left on your trial`, sub: `Your trial ends on ${e("ends")}.` }),
        hello(`We hope you've enjoyed exploring Arrowsterr with ${e("workspace")}! It ends on ${e("ends")}.`, "After that the workspace is read-only until you pick a plan, and prompts stop being checked.", "Nothing is deleted, so you can come back anytime."),
        label("What your trial found", known("found")),
        lines({ title: "Visibility", right: e("visibility", ""), if: known("visibility") }, { title: "Prompts tracked", right: e("prompts", ""), if: known("prompts") }, { title: "Briefs", right: e("briefs", ""), if: known("briefs") }),
        label("Still in your trial", known("try1")),
        lines(...[1, 2, 3, 4].map((n) => ({ title: e(`try${n}`, ""), meta: e(`try${n}_about`, ""), url: e(`try${n}_url`, APP), if: known(`try${n}`) }))),
        label("Plans"),
        lines(...[1, 2, 3, 4].map((n) => ({ title: e(`plan${n}`, ""), meta: e(`plan${n}_about`, ""), right: e(`plan${n}_price`, ""), if: known(`plan${n}`) }))),
        end("Pick a plan →", "Not sure which plan fits? Write to support@arrowsterr.com and we'll help you choose.", { admin: true }),
      ),
    )),
    flow("Trial ended", "trial_ended", mail("Your trial ended. Your data is safe.", `${e("workspace")} is read-only until you pick a plan. Nothing was deleted.`, () =>
      all(
        hero({ scene: "vault", alt: zippie("beside a vault door with its dial turning"), kicker: "Trial end", title: "Your trial ended. Your data is safe.", sub: `${e("workspace")} is read-only until you pick a plan. Nothing was deleted.`, more: big("100%", "of your brands, prompts and history kept") }),
        hello("Thank you for trying Arrowsterr! Everything you set up is still here.", "Pick up right where you left off whenever you're ready. Here's what each plan includes."),
        plans(6),
        end(`Get ${e("plan")}, ${e("price")} a month →`, "Questions about plans or pricing? Reply anytime and we'll help you choose."),
      ),
    )),
    flow("Upgrade from Free", "tips_upgrade", mail(`You're seeing ${e("seen")} of ${e("all")} AIs for ${e("brand")}`, `${e("missing")} also answer your buyers.`, () =>
      all(
        hero({ scene: "router", alt: zippie("smiling beside a router with its antennas turning"), kicker: "Your plan", title: `You're seeing ${e("seen")} of ${e("all")} AIs`, sub: `Free checks ${e("checked")}, once a week.`, more: big(`${e("seen")} of ${e("all")}`, `${e("plan")} checks all ${e("all")}, every day`) }),
        hello(`Each AI picks its own favorites, so doing well in ${e("checked1", "one AI")} doesn't mean you're in ${e("missing1", "the rest")}.`, `${e("plan")} checks all ${e("all")} every day, so a change never catches you by surprise.`),
        lines({ title: e("checked"), right: "On", tone: "good" }, { title: e("missing"), right: "Off", tone: "neutral" }, { title: "Daily checks", right: "Daily", tone: "good" }, { title: `${e("plan_prompts")} prompts, ${e("plan_competitors")} competitors`, right: `Free: ${e("free_prompts")}`, tone: "neutral" }),
        end(`Get ${e("plan")}, ${e("price")} a month →`, "Happy with Free for now? That's completely fine, and your weekly checks keep running."),
      ),
    )),
    flow("Offer help", "tips_help", mail("Want a hand setting up Arrowsterr?", "Reply with your website. We'll set it up for you.", () =>
      all(
        hero({ scene: "keyboard", alt: zippie("beside a keyboard with its keys pressing down"), kicker: "Setup help", title: "Want us to set it up for you?", sub: "Just reply to this email." }),
        hello("Getting started can take time, and that's completely normal. We'd love to help.", `Tell us ${e("what", "your website")} and who buys it. We'll set up your prompts and competitors.`),
        end("Open Arrowsterr →", "Prefer to explore on your own? You can ask Zippie in the app anytime."),
      ),
    )),
    flow("Win-back, the score moved", "tips_win_back_moved", mail(`${e("brand")}'s AI visibility ${e("direction")} ${e("points")} points while you were away`, `From ${e("before")} the week of ${e("since")} to ${e("now")} now.`, () =>
      all(
        hero({ scene: "terrain", alt: zippie("beside a field of pillars rising and falling"), kicker: "Recap", title: `Your AI visibility ${e("direction")} while you were away`, more: [white(`Week of ${e("since")}: <b>${e("before")}</b> → This week`, { "font-size": "14px", color: C.onBlue }), ...big(e("now"), e("change"))] }),
        hello("It's been a little while, and we've missed you! Here's a quick catch-up.", `${e("brand")} went from ${e("before")} to ${e("now")} of AI answers since the week of ${e("since")}.`, "The app shows which prompts moved, so you'll know where to look first."),
        label("Who AI names most this week", known("brand1")),
        topBrands(4),
        end("See what changed →", "We kept everything running while you were away. Welcome back!"),
      ),
    )),
    flow("Win-back, about the same", "tips_win_back_steady", mail(`${e("brand")} is in ${e("now")} of AI answers this week`, `From ${e("before")} the week of ${e("since")} to ${e("now")} now.`, () =>
      all(
        hero({ scene: "terrain", alt: zippie("beside a field of pillars rising and falling"), kicker: "Recap", title: "Here's where you stand in AI answers", more: [white(`Week of ${e("since")}: <b>${e("before")}</b> → This week`, { "font-size": "14px", color: C.onBlue }), ...big(e("now"), e("change"))] }),
        hello("It's been a little while, and we've missed you! Here's a quick catch-up.", `${e("brand")} is in ${e("now")} of AI answers this week, about where it was.`, "The app shows which prompts are close to naming you. It's a nice place to start."),
        label("Who AI names most this week", known("brand1")),
        topBrands(4),
        end("See what changed →", "We kept everything running while you were away. Welcome back!"),
      ),
    )),
  ],  more: Object.entries(FOLDERS).map(([folder, mails]) => ({ folder, workflows: mails.map(drawn) })),
};
