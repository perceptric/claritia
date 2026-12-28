// Omniscient's emails (docs/transactional-build.md, "Our own products"), as its app designed them. The app decides who
// gets which one and when, and calls each by its event with the person's own details. `product.ts workflows` puts them
// in its workspace once, as drafts. From then on they're edited there, not here. Until one is live the app sends its own
// copy of it (src/lib/claritiaFlow.ts there), so the event names and details match the ones that repo sends.

import { button, col, CENTER, edge, gap, heading, one, pad, part, picture, put, RIGHT, round, section, text, type Decls } from "../../src/lib/design/email/gallery/kit.ts";
import type { Block, EmailCond, Section } from "../../src/lib/design/email/doc.ts";
import type { Flow, Product } from "./types.ts";

const APP = "https://app.tryomniscient.com";
const MARK = `${APP}/assets/brand/omniscient-app-icon-512.png`;
/** The app's own colors (src/lib/emailLayout.ts there), and the same look in dark mode. */
const C = { shell: "#f7f7f7", panel: "#ffffff", frame: "#e6e6e6", line: "#ededed", ink: "#0a0a0a", body: "#525252", faint: "#737373", white: "#ffffff" };
const D = { shell: "#0f0f0f", panel: "#1a1a1a", line: "#2e2e2e", ink: "#f2f2f2", body: "#c4c4c4", faint: "#9a9a9a" };
const HERO = { back: "#050505", quiet: "#a3a3a3", soft: "#262626", tile: "#171717" };
const SIDE = 40;
const INNER = 36;
const WIDTH = 520;

const e = (key: string, fallback?: string) => `{{event.${key}${fallback === undefined ? "" : `|${fallback}`}}}`;
const known = (key: string): EmailCond => ({ field: `event.${key}`, op: "is_set" });
const unknown = (key: string): EmailCond => ({ field: `event.${key}`, op: "is_not_set" });
const when = <T extends Block | Section>(c: EmailCond | undefined, x: T): T => (c ? { ...x, showIf: c } : x);
const upTo = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i + 1));

// Words -----------------------------------------------------------------------------------------------------------------

const body = (html: string, s: Decls = {}) => {
  const b = text(html, { s: { "font-size": "15px", "line-height": "24px", color: C.body, ...s }, dark: { color: D.body } });
  put(b.id, "link", { base: { color: C.body, "font-weight": "400" }, "base:dark": { color: D.body } });
  return b;
};
const ink = (html: string, s: Decls = {}) => text(html, { s: { "font-size": "14px", "line-height": "20px", "font-weight": "500", color: C.ink, ...s }, dark: { color: D.ink } });
const faint = (html: string, s: Decls = {}) => {
  const b = text(html, { s: { "font-size": "13px", "line-height": "20px", color: C.faint, ...s }, dark: { color: D.faint } });
  put(b.id, "link", { base: { color: C.body, "font-weight": "400" }, "base:dark": { color: D.body } });
  return b;
};
/** Words on the black hero, the same in dark mode. */
const onHero = (html: string, s: Decls = {}) => text(html, { s: { "font-size": "14px", "line-height": "20px", color: HERO.quiet, ...s }, dark: { color: s.color ?? HERO.quiet } });
/** A small filled shape with words in it: a tag, a step's number, someone's initials. */
const chip = (words: string, back: string, front: string, s: Decls) => text(words, { s: { ...CENTER, "background-color": back, color: front, ...s }, dark: { "background-color": back, color: front } });
const circle = (words: string, size: number, back: string, front: string, font: number) => chip(words, back, front, { width: `${size}px`, "font-size": `${font}px`, "line-height": `${size}px`, "font-weight": "600", ...round(size / 2) });
/** A pill as wide as its words. */
const pill = (words: string, back: string, front: string) => chip(words, back, front, { width: `${Math.round(words.replace(/\{\{.*?\}\}/g, "Northwind Trading").length * 6.8 + 26)}px`, "font-size": "12px", "line-height": "16px", "font-weight": "500", ...pad(5, 0), ...round(20) });

/** Round corners on one end only, for shapes that touch. */
const upper = (n: number): Decls => ({ ...round(n), "border-bottom-left-radius": "0px", "border-bottom-right-radius": "0px" });
const lower = (n: number): Decls => ({ ...round(n), "border-top-left-radius": "0px", "border-top-right-radius": "0px" });

// The card --------------------------------------------------------------------------------------------------------------

/** A piece of the white card: its sides line up with the piece above. */
const card = (s: Section, top = 0, bottom = 0, o: { first?: boolean; last?: boolean } = {}): Section => {
  const side = { "border-left-color": D.line, "border-right-color": D.line };
  put(s.id, "section", {
    base: {
      "background-color": C.panel, "margin-left": `${SIDE}px`, "margin-right": `${SIDE}px`, ...pad(top, INNER, bottom), ...edge("left", C.frame), ...edge("right", C.frame),
      ...(o.last ? { ...edge("bottom", C.frame), "border-bottom-left-radius": "20px", "border-bottom-right-radius": "20px" } : {}),
    },
    "base:dark": { "background-color": D.panel, ...side, ...(o.last ? { "border-bottom-color": D.line } : {}) },
    phone: { "margin-left": "12px", "margin-right": "12px", "padding-left": "24px", "padding-right": "24px" },
  });
  return s;
};
const plain = (blocks: Block[], top = 0, bottom = 0) => card(one({}, blocks), top, bottom);
/** A row under a hairline. */
const row = (cols: ReturnType<typeof col>[], c?: EmailCond): Section => {
  const s = card(section({}, cols, { keep: true }), 12, 12);
  // The line starts where the words do: it's the row's own top edge, inside the card's sides.
  put(s.id, "section", { base: edge("top", C.line), "base:dark": { "border-top-color": D.line } });
  return when(c, s);
};
const dark = (s: Section, top: number, bottom: number): Section => {
  put(s.id, "section", {
    base: { "background-color": HERO.back, "margin-left": `${SIDE}px`, "margin-right": `${SIDE}px`, ...pad(top, INNER, bottom) },
    "base:dark": { "background-color": HERO.back },
    phone: { "margin-left": "12px", "margin-right": "12px", "padding-left": "24px", "padding-right": "24px" },
  });
  return s;
};

const logo = (size: number, r: number) => {
  const b = picture({ src: MARK, alt: "Omniscient" }, "square", size, round(r));
  if (b.type === "image") b.align = "left";
  put(b.id, "image", { phone: { "max-width": `${size}px` } });
  return b;
};
/** The mark and name, then the art on top of the card. */
const top = (): Section[] => {
  const name = section({ "margin-left": `${SIDE}px`, "margin-right": `${SIDE}px`, ...pad(40, 4, 24) }, [col(8, logo(28, 8)), col(92, ink("Omniscient", { "font-size": "16px", "line-height": "28px", "font-weight": "600" }))], { keep: true, phone: { "margin-left": "12px", "margin-right": "12px", "padding-left": "4px", "padding-right": "4px" } });
  const art = dark(one({}, [picture({ src: `${APP}/assets/email/hero.jpg`, alt: "" }, "wide", WIDTH, upper(20))]), 0, 0);
  put(art.id, "section", { base: { "padding-left": "0px", "padding-right": "0px", ...upper(20) }, phone: { "padding-left": "0px", "padding-right": "0px" } });
  return part("top", name, art);
};

type Visual = { blocks: Block[] } | { rows: Section[] };
/** The black hero: a kicker, the title, one gray line and one big visual. */
const hero = (o: { kicker: string; title: string; subs?: [words: string, c?: EmailCond][]; visual?: Visual }): Section[] => {
  const words = [
    pill(o.kicker, HERO.soft, C.white),
    gap(16),
    heading(o.title, 27, 1, { s: { color: C.white, "font-size": "30px", "line-height": "36px", "font-weight": "600", "letter-spacing": "-0.9px" }, dark: { color: C.white } }),
    ...(o.subs ?? []).map(([w, c]) => when(c, onHero(w, { "font-size": "15px", "line-height": "22px", "margin-top": "10px" }))),
  ];
  const v = o.visual;
  if (!v) return part("hero", ...top(), dark(one({}, words), 4, 34));
  if ("blocks" in v) return part("hero", ...top(), dark(one({}, [...words, gap(26), ...v.blocks]), 4, 34));
  return part("hero", ...top(), dark(one({}, words), 4, 26), ...v.rows, dark(one({}, [gap(1)]), 0, 33));
};
/** One huge number or word, with a gray line under it. */
const big = (value: string, words: string): Visual => ({ blocks: [heading(value, 27, 2, { s: { color: C.white, "font-size": "64px", "line-height": "66px", "font-weight": "600", "letter-spacing": "-2.9px" }, dark: { color: C.white }, phone: { "font-size": "52px", "line-height": "56px" } }), onHero(words, { "margin-top": "6px" })] });
/** Three numbers side by side. */
const stats = (...list: [n: string, words: string][]): Visual => ({
  rows: [
    dark(section({}, list.map(([n, w], i) => {
      const side: Decls = i < list.length - 1 ? { "margin-right": "6px" } : {};
      return col(Math.floor(100 / list.length), heading(n, 26, 3, { s: { color: C.white, "background-color": HERO.tile, "font-weight": "600", "letter-spacing": "-0.8px", ...pad(14, 10, 0, 12), ...upper(14), ...side }, dark: { color: C.white, "background-color": HERO.tile } }), onHero(w, { "font-size": "12px", "line-height": "16px", "background-color": HERO.tile, ...pad(4, 10, 12, 12), ...lower(14), ...side }));
    }), { keep: true }), 0, 0),
  ],
});
/** Steps done, as a bar: one for each count, and only the reader's shows. */
const progress = (): Visual => {
  const piece = (color: string) => text("&nbsp;", { s: { "font-size": "8px", "line-height": "8px", "background-color": color, ...round(4) }, dark: { "background-color": color } });
  const bar = (n: number) => when({ field: "event.done", op: "is", value: String(n) }, dark(section({}, n === 5 ? [col(100, piece(C.white))] : [col(n * 20, piece(C.white)), col(100 - n * 20, piece(HERO.soft))], { keep: true }), 0, 0));
  return { rows: [dark(one({}, [onHero(`${e("done")} of 5 done`, { color: C.white, "font-weight": "600", "margin-bottom": "10px" })]), 0, 0), ...upTo(5, bar)] };
};
/** The person's initials beside three empty seats. */
const seats = (): Visual => {
  const seat = () => text("+", { s: { ...CENTER, width: "42px", "font-size": "20px", "line-height": "42px", color: "#8a8a8a", ...edge("top", "#5c5c5c"), ...edge("right", "#5c5c5c"), ...edge("bottom", "#5c5c5c"), ...edge("left", "#5c5c5c"), "border-top-style": "dashed", "border-right-style": "dashed", "border-bottom-style": "dashed", "border-left-style": "dashed", ...round(22) }, dark: { color: "#8a8a8a" } });
  return { rows: [dark(section({}, [col(13, circle(e("initials", "+"), 44, C.white, C.ink, 15)), col(13, seat()), col(13, seat()), col(61, seat())], { keep: true }), 0, 0), dark(one({}, [onHero("Just you so far")]), 12, 0)] };
};
/** The teammate the email is from, when there is one. */
const person = (): Visual => ({ rows: [when(known("sign"), dark(section({}, [col(15, circle(e("initials", ""), 52, C.white, C.ink, 18)), col(85, onHero(e("sign", ""), { "font-size": "15px", "line-height": "22px", "font-weight": "600", color: C.white, "padding-top": "6px" }), when(known("sign_role"), onHero(e("sign_role", ""), { "font-size": "13px", "line-height": "18px" })))], { keep: true }), 0, 0))] });

/** The title on white, for the shorter emails. `initials`: a person's, over their name. */
const title = (words: string, o: { kicker?: string; initials?: string } = {}): Section[] =>
  part("title", ...top(), plain([
    ...(o.initials ? [circle(o.initials, 48, C.ink, C.white, 17), gap(18)] : []),
    ...(o.kicker ? [pill(o.kicker, "#f2f2f2", C.body), gap(14)] : []),
    heading(words, 27, 1, { s: { color: C.ink, "font-size": "28px", "line-height": "35px", "font-weight": "600", "letter-spacing": "-0.7px" }, dark: { color: D.ink } }),
  ], 36, 0));

// The rest of the card ----------------------------------------------------------------------------------------------------

type Line = string | [words: string, c: EmailCond];
const words = (...list: Line[]): Section[] => part("words", plain(list.map((l, i) => { const s: Decls = i ? { "margin-top": "12px" } : {}; return typeof l === "string" ? body(l, s) : when(l[1], body(l[0], s)); }), 16, 0));
const label = (said: string, c?: EmailCond, above = 28): Section[] => part("label", when(c, plain([faint(said, { "line-height": "18px", "font-weight": "500" })], above, 8)));
const air = (h: number): Section[] => part("air", plain([gap(h)]));

const TONES = { green: ["#e3f4ec", "#086444"], blue: ["#e2effd", "#1e4f9a"], purple: ["#e9e3fd", "#5429d6"], gray: ["#ededed", "#171717"] } as const;
/** Lines with a tag on the right. */
const tagged = (...list: [words: string, tag: string, tone: keyof typeof TONES][]): Section[] =>
  part("tagged", ...list.map(([w, tag, tone]) => row([col(74, ink(w)), col(26, chip(tag, TONES[tone][0], TONES[tone][1], { "font-size": "12px", "line-height": "18px", "font-weight": "500", ...pad(1, 2), ...round(6) }))])));
/** Up to `n` lines the app fills in: each a title, a quieter line and a note on the right. */
const list = (n: number, key: string, sub?: (i: number) => string, side?: (i: number) => string): Section[] =>
  part("list", ...upTo(n, (i) => {
    const said = [ink(e(`${key}${i}`, "")), ...(sub ? [when(known(sub(i)), faint(e(sub(i), "")))] : [])];
    return row(side ? [col(68, ...said), col(32, faint(e(side(i), ""), RIGHT))] : [col(100, ...said)], known(`${key}${i}`));
  }));
/** A name and what it is. */
const facts = (...items: [name: string, value: string, c?: EmailCond][]): Section[] => part("facts", ...items.map(([n, v, c]) => row([col(36, faint(n)), col(64, ink(v, { "font-weight": "400" }))], c)));
/** The first week: a green tick once a step is done, its number until then. */
const steps = (...titles: string[]): Section[] =>
  part("steps", ...titles.map((t, k) => {
    const i = k + 1;
    const number = text(String(i), { s: { ...CENTER, width: "22px", "font-size": "12px", "line-height": "22px", "font-weight": "600", color: C.faint, ...edge("top", "#dadada"), ...edge("right", "#dadada"), ...edge("bottom", "#dadada"), ...edge("left", "#dadada"), ...round(12) }, dark: { color: D.faint } });
    const said = (color: string, night: string) => text(t, { s: { "font-size": "14px", "line-height": "24px", "font-weight": "500", color }, dark: { color: night } });
    return row([col(9, when(known(`done${i}`), circle("✓", 24, TONES.green[0], TONES.green[1], 13)), when(unknown(`done${i}`), number)), col(91, when(known(`done${i}`), said(C.faint, D.faint)), when(unknown(`done${i}`), said(C.ink, D.ink)))]);
  }));
/** Plans side by side, the middle one stressed. */
const plans = (n: number): Section[] => {
  const wide = (i: number) => (i === 2 ? 30 : 20);
  const cell = (key: string, pick: boolean) => ink(e(key, ""), { ...CENTER, "font-weight": pick ? "600" : "400" });
  const head = (i: number) => (i === 2 ? chip(e("plan2", ""), C.ink, C.white, { "font-size": "12px", "line-height": "18px", "font-weight": "600", ...pad(3, 0), ...round(20) }) : faint(e(`plan${i}`, ""), { ...CENTER, "line-height": "24px", "font-weight": "600" }));
  const names = card(section({}, [col(30, faint("&nbsp;")), ...upTo(3, (i) => col(wide(i), head(i)))], { keep: true }), 0, 10);
  return part("plans", names, ...upTo(n, (r) => row([col(30, faint(e(`row${r}`, ""), { "line-height": "18px" })), ...upTo(3, (i) => col(wide(i), cell(`row${r}_plan${i}`, i === 2)))], known(`row${r}`))));
};
/** A code to type, in a soft box. */
const code = (): Section[] => part("code", plain([faint("Your code", { "margin-bottom": "8px" }), text(e("code"), { s: { ...CENTER, "font-size": "32px", "line-height": "38px", "font-weight": "600", "letter-spacing": "10px", color: C.ink, "background-color": C.shell, ...pad(20, 12), ...round(12) }, dark: { color: D.ink, "background-color": "#262626" } })], 28, 0));

/** The button and the end of the card, then why the reader got it. */
const end = (o: { go?: string; after?: Line; spelled?: boolean; why?: string; links?: "stop" }): Section[] => {
  const act: Block[] = [];
  if (o.go) {
    const b = { ...button(`${o.go}&nbsp;&nbsp;→`.replace(/&nbsp;/g, "\u00a0")), url: e("url") } as Block;
    put(b.id, "button", { base: { "background-color": C.ink, color: C.white, "font-size": "15px", "line-height": "18px", "font-weight": "600", ...pad(14, 26), ...round(100) }, "base:dark": { "background-color": C.white, color: C.ink } });
    act.push(b);
  }
  if (o.after) act.push(gap(16), typeof o.after === "string" ? faint(o.after) : when(o.after[1], faint(o.after[0])));
  if (o.spelled) act.push(gap(24), faint(`If the button doesn't work, paste this link into your browser:<br><a href="${e("url")}">${e("url")}</a>`));
  const close = card(one({}, act.length ? act : [gap(1)]), act.length ? 28 : 0, 40, { last: true });
  const foot = { "margin-left": `${SIDE}px`, "margin-right": `${SIDE}px` };
  const small = { "margin-left": "12px", "margin-right": "12px", "padding-left": "4px", "padding-right": "4px" };
  const why = o.why && `${o.why}${o.links ? ` <a href="${e("stop_url")}">Turn them off</a>&nbsp;&nbsp;<a href="${e("emails_url")}">Choose your emails</a>` : ""}`;
  return part("end", close,
    ...(why ? [one({ ...foot, ...pad(24, 4, 0) }, [faint(why, { "font-size": "12px", "line-height": "19px" })], { phone: small })] : []),
    section({ ...foot, ...pad(why ? 18 : 24, 4, 48) }, [col(6, logo(16, 4)), col(94, faint(`<a href="https://tryomniscient.com"><b>Omniscient</b></a>&nbsp;&nbsp;The agentic CRM for modern brands`, { "font-size": "12px", "line-height": "17px" }))], { keep: true, phone: small }));
};

const all = (...parts: Section[][]) => parts.flat();
const flow = (name: string, event: string, subject: string, preheader: string, make: () => Section[], o: { hide?: true } = {}): Flow => ({ name, event, instant: true, ...o, steps: [{ mail: subject, preheader, to: APP, make }] });

// The emails --------------------------------------------------------------------------------------------------------------

const tips = (go: string, after?: Line) => end({ go, after, why: "You get getting-started tips because you made this workspace.", links: "stop" });
const busiest = () => list(3, "company", (i) => `emails${i}`, (i) => `when${i}`);
const LINK_WHY = `You got this email because someone used ${e("email")} with Omniscient. If it wasn't you, you can ignore it.`;

/** A change to someone's account. `lines` say what changed. */
const security = (name: string, event: string, subject: string, preheader: string, ...lines: Line[]) =>
  flow(name, event, subject, preheader, () =>
    all(
      title(subject, { kicker: "Security" }),
      words(...lines),
      air(24),
      facts(["When", e("when")], ["Device", e("device", ""), known("device")], ["Country", e("country", ""), known("country")]),
      words("If this was you, there's nothing to do. If it wasn't, sign out everywhere now and choose a new password."),
      end({ go: "This wasn't me", why: `You get this email for changes to your account's security. <a href="${e("settings_url")}">Review your security settings</a>.` }),
    ), { hide: true });
/** A contract's email: what happened, what the sender or signer wrote, and the link. */
const contract = (name: string, event: string, subject: string, said: string, o: { lines?: Line[]; go?: string; hide?: true } = {}) =>
  flow(name, event, subject, said, () => all(title(said), ...(o.lines ? [words(...o.lines)] : []), end({ go: o.go, spelled: !!o.go })), o.hide ? { hide: true } : {});
const MESSAGE: Line = [e("message", ""), known("message")];
const lead = (name: string, event: string, go: string, why: string) =>
  flow(name, event, `New: ${e("name")} from ${e("source")}`, `${e("name")} came in from ${e("source")}.`, () =>
    all(
      title(e("name"), { initials: e("initials", "+"), kicker: "New lead" }),
      words([e("email", ""), known("email")], `Came in from ${e("source")}.`),
      air(24),
      facts(...upTo(12, (i): [string, string, EmailCond] => [e(`field${i}`, ""), e(`value${i}`, ""), known(`field${i}`)])),
      end({ go, why }),
    ));

export const OMNISCIENT: Product = {
  folder: "Getting started",
  fields: [],
  page: { light: C.shell, dark: D.shell },
  look: {
    font: "'Inter', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    fontUrl: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
    text: C.ink,
    muted: C.faint,
    background: C.white,
    inputBg: C.shell,
    border: C.line,
    accent: C.ink,
    buttonBg: C.ink,
    buttonText: C.white,
    buttonRadius: 100,
    buttonWeight: 600,
    radius: 12,
  },
  workflows: [
    flow("Welcome", "welcome", `Welcome to Omniscient, ${e("workspace")} is ready`, "Connect your inbox and your CRM fills itself in.", () =>
      all(
        hero({ kicker: "Welcome to Omniscient", title: "Your CRM is ready. Let's fill it.", subs: [[`Pro is free until ${e("trial_ends", "")}. No card needed.`, known("trial_ends")], ["Here's your first week.", unknown("trial_ends")]], visual: progress() }),
        air(20),
        steps("Make your workspace", "Connect your inbox", "See your first companies", "Invite your team", "Turn on Otto"),
        tips("Open Omniscient"),
      )),
    flow("Connect your inbox", "connect_inbox", "One click and your CRM fills itself in", "Connect Gmail or Outlook. Companies, people and meetings show up on their own.", () =>
      all(
        hero({ kicker: "Connect your inbox", title: "One click and your CRM fills itself in", subs: [["No typing, no importing."]], visual: big("1 click", "to turn your inbox into a CRM") }),
        air(20),
        tagged(["Companies and people from your emails", "Automatic", "green"], ["Meetings from your calendar", "Automatic", "green"], ["What each teammate can see", "You choose", "gray"]),
        tips("Connect your inbox", "Works with Gmail, Outlook and any IMAP inbox."),
      )),
    flow("First companies", "first_companies", `Omniscient found ${e("found")} in your inbox`, `${e("people_words")} and ${e("emails_words")}, sorted for you.`, () =>
      all(
        hero({ kicker: "Your CRM so far", title: "Here's what Omniscient found", subs: [["All from your inbox and calendar."]], visual: stats([e("companies"), "Companies"], [e("people"), "People"], [e("emails"), "Emails"]) }),
        label("Most active", known("company1")),
        busiest(),
        part("words", when(unknown("company1"), plain([body("Open your companies to see who you talk to most.")], 28, 0))),
        tips("See your companies"),
      )),
    flow("Invite your team", "invite_team", "Omniscient works better with your team", "Invite your team. Everyone's emails and meetings land in one place.", () =>
      all(
        hero({ kicker: "Invite your team", title: "A CRM works better with your team", subs: [["Everyone's emails and meetings, in one place."]], visual: seats() }),
        air(20),
        tagged(["One view of every account", "Shared", "blue"], ["Each inbox stays private unless shared", "You choose", "gray"], ["Invite by email or with a link", "1 minute", "green"]),
        tips("Invite your team"),
      )),
    ...([true, false] as const).map((quiet) =>
      flow(quiet ? "Otto, companies to follow up" : "Meet Otto", quiet ? "otto_follow_ups" : "meet_otto", quiet ? `${e("quiet_words")} a follow-up` : "Let Otto handle your follow-ups", "Otto drafts the follow-ups. Nothing sends until you approve.", () =>
        all(
          hero({ kicker: "Meet Otto", title: "Let Otto handle your follow-ups", subs: [["Otto drafts. You approve. Nothing sends on its own."]], visual: quiet ? big(e("quiet"), e("quiet_label")) : big("5 min", "to set up your first agent") }),
          air(20),
          tagged(["Draft follow-ups on quiet deals", "Daily", "purple"], ["Keep close dates up to date", "Daily", "purple"], ["Every draft waits for you", "You approve", "gray"]),
          tips("Turn on Otto"),
        ))),
    flow("Trial ending", "trial_ending", `${e("left")} left on your Omniscient Pro trial`, `Your Pro trial ends ${e("ends")}. Your data stays either way.`, () =>
      all(
        hero({ kicker: "Pro trial", title: `${e("left")} left on Pro`, subs: [[`Your trial ends ${e("ends")}. Your data stays either way.`]], visual: big(e("days"), `${e("days_word")} of Pro left`) }),
        label("What a plan keeps on"),
        tagged(["Verified leads and outreach workflows", "Email", "gray"], ["LinkedIn requests and messages", "Multichannel", "gray"], ["Call notes, meeting briefs and follow-ups", "Pro", "gray"], ["Website visits and a second AI agent", "Pro", "gray"], ["Deal reviews", "Pro", "gray"]),
        tips("Pick a plan"),
      )),
    flow("Trial over", "trial_over", "Your Pro trial ended. Your data is safe.", `Everything in ${e("workspace")} is still there.`, () =>
      all(
        hero({ kicker: "Trial over", title: "Your trial ended. Your data is safe.", subs: [[`Every company, person and email in ${e("workspace")} is still there. Pick a plan to keep finding leads and sending.`]], visual: big("100%", "of your CRM kept") }),
        air(28),
        plans(6),
        tips(`Get ${e("plan")}, ${e("price")} a seat`, `<a href="${e("stay_url")}">Open your CRM</a>&nbsp;&nbsp;Prices are per seat a month, billed yearly. ${e("contacts")}`),
      )),
    flow("Setup help", "setup_help", "Want a hand setting up Omniscient?", "Reply and we'll set it up with you.", () =>
      all(
        hero({ kicker: "We can help", title: "Want us to set it up with you?", subs: [["Just reply to this email."]], visual: person() }),
        part("words", plain([body("Tell us how your team sells today and where your customers live. We'll connect what you need and send back a setup that fits.")], 32, 0)),
        tips("Open Omniscient"),
      )),
    flow("While you were away", "while_away", `${e("came_in")} came in since ${e("since")}`, `${e("meetings_words")} and ${e("companies_words")} too. All sorted.`, () =>
      all(
        hero({ kicker: "While you were away", title: "Your CRM kept up while you were away", subs: [[`Since ${e("since")}.`]], visual: stats([e("emails"), "Emails"], [e("meetings"), "Meetings"], [e("companies"), "New companies"]) }),
        air(20),
        busiest(),
        tips("Catch up"),
      )),
  ],
  more: [
    {
      folder: "Digests and alerts",
      workflows: [
        flow("Daily digest", "daily_digest", e("subject"), `Your day in ${e("workspace")}`, () =>
          all(
            title(e("subject"), { kicker: "Your day" }),
            part("stats", card(section({}, upTo(3, (i) => {
              const side: Decls = i < 3 ? { "margin-right": "8px" } : {};
              const c = known(`stat${i}`);
              return col(33, when(c, heading(e(`stat${i}`, ""), 27, 3, { s: { color: C.ink, "background-color": C.shell, "font-size": "34px", "line-height": "38px", "font-weight": "600", "letter-spacing": "-1px", ...pad(18, 10, 0, 18), ...upper(14), ...side }, dark: { color: D.ink, "background-color": "#262626" } })), when(c, text(e(`stat${i}_label`, ""), { s: { "font-size": "13px", "line-height": "18px", color: C.faint, "background-color": C.shell, ...pad(4, 6, 16, 18), ...lower(14), ...side }, dark: { color: D.faint, "background-color": "#262626" } })));
            }), { keep: true }), 28, 0)),
            label("Meetings today", known("meeting1")),
            list(10, "meeting", (i) => `meeting${i}_company`, (i) => `meeting${i}_time`),
            label("Emails to answer", known("reply1")),
            list(8, "reply", (i) => `reply${i}_company`, (i) => `reply${i}_when`),
            label("Need attention", known("deal1")),
            list(5, "deal", (i) => `deal${i}_reason`),
            part("words", when(known("suggestions"), plain([body(`Otto has <b>${e("suggestions", "")}</b> for you to review.`)], 28, 0))),
            end({ go: "Open Omniscient", why: `You get this because the daily digest is on. <a href="${e("settings_url")}">Turn it off</a>` }),
          )),
        lead("New lead, opportunity", "new_lead", "Open opportunity", "You get this because you own this opportunity."),
        lead("New lead, person", "new_lead_person", "Open person", "You get this because new leads come to you."),
        flow("Page visit", "page_visit", `${e("company")} opened ${e("page")}`, e("text"), () => all(title(e("text"), { kicker: "Visit" }), end({ go: "See their visit" }))),
        flow("Site activity", "site_activity", e("task"), e("text"), () => all(title(e("text"), { kicker: "Site activity" }), end({ go: "Open the site" }))),
        flow("Books ending", "books_ending", `Books for ${e("workspace")} will be deleted ${e("when")}`, `Books for ${e("workspace")} will be deleted on ${e("day")}.`, () =>
          all(
            title(`Books will be deleted on ${e("day")}`),
            words(`Books for ${e("workspace")} has been read-only since the add-on ended. On ${e("day")} every account, entry, document and receipt in it will be deleted. Turn Books back on in Billing to keep it, or export everything from Settings, Books.`),
            end({ go: "Open Books settings", why: "You get this because you own this workspace." }),
          )),
      ],
    },
    {
      folder: "Team",
      workflows: [
        flow("Workspace invite", "team_invite", `${e("who")} invited you to ${e("team")} on Omniscient`, `${e("who")} invited you to ${e("team")} on Omniscient.`, () =>
          all(
            title(`Join ${e("team")} on Omniscient`),
            words(`${e("who")} invited you to ${e("team")}. Sign in with ${e("email")} to join.`),
            end({ go: "Accept invite", why: `You got this email because someone invited ${e("email")} to Omniscient. If you weren't expecting it, you can ignore it.` }),
          )),
      ],
    },
    {
      folder: "Contracts",
      workflows: [
        contract("Contract to sign", "contract_to_sign", e("subject"), `${e("from")} sent you ${e("contract")} to sign.`, { lines: [MESSAGE], go: "Review and sign", hide: true }),
        contract("Contract to approve", "contract_to_approve", e("subject"), `${e("from")} sent you ${e("contract")} to approve.`, { lines: [MESSAGE], go: "Review and approve", hide: true }),
        contract("Contract to view", "contract_to_view", e("subject"), `${e("from")} shared ${e("contract")} with you.`, { lines: [MESSAGE], go: "View document", hide: true }),
        contract("Signing reminder", "contract_reminder", `Reminder: ${e("contract")} from ${e("seller")}`, `${e("seller")} is waiting for your signature on ${e("contract")}.`, { lines: [MESSAGE], go: "Review and sign", hide: true }),
        contract("Signing handed on", "contract_handed_on", e("subject"), `${e("from")} asked you to sign ${e("contract")} from ${e("seller")} in their place.`, { lines: [MESSAGE], go: "Review and sign", hide: true }),
        flow("Signing code", "contract_code", `${e("code")} is your code for ${e("contract")}`, "It works for 10 minutes.", () =>
          all(title(`Your code to open ${e("contract")} from ${e("seller")}`), code(), words("It works for 10 minutes. If you didn't ask for it, you can ignore this email."), end({})), { hide: true }),
        contract("Contract voided", "contract_voided", `Voided: ${e("contract")}`, `${e("seller")} voided ${e("contract")}. Its signing links no longer work.`, { lines: [`Reason: ${e("reason", "none given")}`] }),
        contract("Contract declined", "contract_declined", `Declined: ${e("contract")}`, `${e("who")} declined to ${e("verb")} ${e("contract")}.`, { lines: [`Reason: ${e("reason", "none given")}`] }),
        contract("Contract update", "contract_update", e("title"), e("title"), { go: "Open the contract" }),
      ],
    },
    {
      folder: "Sign-in and security",
      workflows: [
        flow("Sign-in link", "sign_in_link", `Your Omniscient sign-in code is ${e("code")}`, "Your code works once and expires in 1 hour.", () =>
          all(title("Sign in to Omniscient"), words("Click the button to sign in, or type the code on the sign-in screen. Both work once and expire in 1 hour."), code(), end({ go: "Sign in", spelled: true, why: LINK_WHY })), { hide: true }),
        flow("Confirm sign-up", "sign_up", `Your Omniscient sign-in code is ${e("code")}`, "Your code works once and expires in 1 hour.", () =>
          all(title("Welcome to Omniscient"), words("Click the button to finish creating your account, or type the code on the sign-in screen. Both work once and expire in 1 hour."), code(), end({ go: "Create my account", spelled: true, why: LINK_WHY })), { hide: true }),
        flow("Reset password", "password_reset", `Your Omniscient reset code is ${e("code")}`, "Your code works once and expires in 1 hour.", () =>
          all(title("Reset your password"), words(`Click the button to choose a new password for ${e("email")}, or type the code on the sign-in screen. Both work once and expire in 1 hour.`), code(), end({ go: "Choose a new password", spelled: true, why: "If you didn't ask for this, ignore this email and your password stays as it is." })), { hide: true }),
        flow("Account invite", "sign_in_invite", "You're invited to Omniscient", "Your team invited you to Omniscient.", () =>
          all(title("Join your team on Omniscient"), words("Your team runs its sales on Omniscient, the agentic CRM. Accept to sign in and join them."), end({ go: "Accept invite", spelled: true, why: `You got this email because a teammate invited ${e("email")} to Omniscient. If you weren't expecting it, you can ignore it.` })), { hide: true }),
        flow("Confirm new email", "email_change", "Confirm your new email for Omniscient", `Confirm the change to ${e("new_email")}.`, () =>
          all(title("Confirm your new email"), words(`You asked to change the email on your Omniscient account from <b>${e("email")}</b> to <b>${e("new_email")}</b>.`), end({ go: "Confirm new email", spelled: true, why: "If you didn't ask for this, ignore this email and your account stays as it is." })), { hide: true }),
        flow("Confirmation code", "security_code", `Your Omniscient confirmation code is ${e("code")}`, "Your code works once and expires soon.", () =>
          all(title("Confirm it's you"), words("Type this code in Omniscient to finish what you started. It works once and expires soon."), code(), end({ why: "If you didn't ask for this, someone may know your password. Ignore this email and change it." })), { hide: true }),
        flow("New password after signing out", "new_password", "Choose a new password for Omniscient", "Choose a new password for Omniscient.", () =>
          all(title("Choose a new password"), words("You signed out everywhere. Choose a new password to sign in again. The link works once and expires in 1 hour."), end({ go: "Choose a new password" })), { hide: true }),
        security("New sign-in", "new_device", "New sign-in to Omniscient", "Your account was just used to sign in on a device it hasn't used before.", "Your account was just used to sign in on a device it hasn't used before."),
        security("Password changed", "password_set", "Your password was changed", "The password on your Omniscient account was just set or changed.", "The password on your Omniscient account was just set or changed."),
        security("Password removed", "password_removed", "Your password was removed", "Your Omniscient account no longer has a password.", "Your Omniscient account no longer has a password. You sign in with an email code, a passkey or a connected account."),
        security("Email changed", "email_changed", "Your email was changed", "The email on your Omniscient account changed.", [`The email on your Omniscient account changed to ${e("new_email", "")}.`, known("new_email")], ["The email on your Omniscient account changed.", unknown("new_email")]),
        security("Two-step verification on", "mfa_on", "Two-step verification is on", "Two-step verification was turned on for your Omniscient account.", `Two-step verification with ${e("method", "a second step")} was turned on for your Omniscient account.`),
        security("Two-step verification off", "mfa_off", "Two-step verification was turned off", "A second step was removed from your Omniscient account.", `${e("method_start", "A second step")} was removed from your Omniscient account.`),
        security("Passkey added", "passkey_added", "A passkey was added", "A passkey was added to your Omniscient account.", [`A passkey (${e("passkey", "")}) was added to your Omniscient account.`, known("passkey")], ["A passkey was added to your Omniscient account.", unknown("passkey")]),
        security("Backup code used", "backup_code_used", "A backup code was used", "A backup code was used to sign in to your Omniscient account.", `A backup code was used to sign in to your Omniscient account. ${e("left", "0")} left.`),
        security("Sign-in method connected", "identity_linked", "A sign-in method was connected", "A sign-in method was connected to your Omniscient account.", `${e("method", "Another account")} can now sign in to your Omniscient account.`),
        security("Sign-in method disconnected", "identity_unlinked", "A sign-in method was disconnected", "A sign-in method was disconnected from your Omniscient account.", `${e("method", "An account")} can no longer sign in to your Omniscient account.`),
      ],
    },
  ],
};
