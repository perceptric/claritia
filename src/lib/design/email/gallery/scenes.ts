// The larger parts the complete workflows' emails are built from (docs/b2b-workflows.md, Email design): an opening on
// the brand's color with a photo, a headline in two colors, a card with a status, tiles, a timeline, a comparison, plans
// and a line of stages. Made of the same ordinary blocks as kit.ts, so every bit stays editable, and colored only with
// brand variables, so a style or a brand restyles them. Browser and server.

import { DARK } from "../look.ts";
import type { Block, Section } from "../doc.ts";
import { BAND, button, CENTER, col, edge, fit, gap, heading, ON, onBand, one, pad, panel, part, picture, put, RIGHT, round, section, small, SOFT, text, TINT, TINT_DARK, wordmark, type Decls, type Look, type Pic } from "./kit.ts";
import { iconUrl, type IconName } from "./icons.ts";

const LINE_DARK: Decls = { "border-top-color": DARK.line, "border-right-color": DARK.line, "border-bottom-color": DARK.line, "border-left-color": DARK.line };
const ACCENT: Look = { s: { color: "$accent" }, dark: { color: "$accent-dark" } };

/** A short label in a rounded tag. An email can't size a box to its words, so its width is worked out from them. */
function tag(words: string, o: { band?: boolean; mid?: boolean } = {}): Block {
  const width = Math.round(words.length * 7.9 + 28);
  return text(words, {
    s: { "font-size": "14px", "line-height": "1.3", "font-weight": "600", width: `${width}px`, ...CENTER, ...pad(6, 0), ...round(20), ...(o.band ? { "background-color": "$button-text", color: "$button-bg" } : { ...TINT, color: "$accent" }) },
    dark: o.band ? { "background-color": "$button-text", color: "$button-bg" } : { ...TINT_DARK, color: "$accent-dark" },
  });
}
const icon = (name: IconName, back: "$tint" | "$background"): Block => {
  const b: Block = { id: text("").id, type: "image", src: iconUrl(name), alt: "Icon", width: 22, align: "left" };
  put(b.id, "image", { base: { "background-color": back, ...pad(10), ...round(10) }, "base:dark": { "background-color": back } });
  return b;
};

/** The logo, with a quiet word on the right, over a hairline. */
export const mast = (right: string) =>
  part("mast", section({ ...pad(24, 40, 20), ...edge("bottom") }, [col(50, wordmark()), col(50, small(right, { s: { ...RIGHT, "padding-top": "3px" } }))], { keep: true, dark: LINE_DARK }));

type Opening = { tag?: string; lead: string; go?: string; note?: string };
/** A headline in two colors: what it's about, then the part that matters in the brand's accent. */
export const open = (words: string, accent: string, o: Opening) => {
  const size = Math.min(fit(words, 46), fit(accent, 46));
  return part(
    o.go ? "open-act" : "open",
    one(pad(38, 40, 32), [
      ...(o.tag ? [tag(o.tag), gap(18)] : []),
      heading(words, size, 1),
      heading(accent, size, 2, ACCENT),
      gap(16),
      text(o.lead, { s: { "font-size": "18px", "line-height": "1.55", color: "$muted" }, dark: { color: DARK.muted } }),
      ...(o.go ? [gap(24), button(o.go)] : []),
      ...(o.note ? [gap(12), small(o.note)] : []),
    ]),
  );
};

/** The email opens on the brand's color: logo, headline, the step, and a photo that rises from its lower edge. */
export const cover = (words: string, o: Opening & { photo?: Pic }) => {
  // One section for all of it: two on the same color can show a hairline between them where an email is scaled.
  const flat = { "border-bottom-left-radius": "0px", "border-bottom-right-radius": "0px" };
  const lines: Block[] = [
    wordmark("left", true),
    gap(38),
    ...(o.tag ? [tag(o.tag, { band: true }), gap(18)] : []),
    heading(words, fit(words, 52), 1, { s: ON, dark: ON }),
    gap(16),
    onBand(o.lead, { "font-size": "18px", "line-height": "1.55" }),
    ...(o.go ? [gap(26), button(o.go, { band: true })] : []),
    ...(o.note ? [gap(12), onBand(o.note, { "font-size": "14px" })] : []),
    ...(o.photo ? [gap(36), picture(o.photo, "wide", 520, { ...SOFT, ...flat })] : []),
  ];
  return part(o.go ? "cover-act" : "cover", one({ ...BAND, ...pad(28, 40, o.photo ? 0 : 44) }, lines));
};

/** The same, with a tall photo on the right that runs to the email's edge. */
export const half = (words: string, photo: Pic, o: Opening) => {
  const said = col(
    54,
    ...[
      wordmark("left", true),
      gap(34),
      ...(o.tag ? [tag(o.tag, { band: true }), gap(16)] : []),
      heading(words, words.length <= 22 ? 38 : 34, 1, { s: ON, dark: ON }),
      gap(14),
      onBand(o.lead, { "font-size": "16px", "line-height": "1.55" }),
      ...(o.go ? [gap(22), button(o.go, { band: true })] : []),
    ],
  );
  put(said.id, "column", { base: { "vertical-align": "middle" } });
  const shown = col(41, picture(photo, "tall", 216, SOFT));
  put(shown.id, "column", { base: { "vertical-align": "middle" } });
  // The room between them is a column of its own, which a phone turns into the space above the photo.
  return part(o.go ? "half-act" : "half", section({ ...BAND, ...pad(32, 32, 32, 40) }, [said, col(5, gap(28)), shown]));
};

/** A tall photo beside words, in one tinted panel. */
export const beside = (photo: Pic, head: string, words: string, flip = false) => {
  const pic = col(40, picture(photo, "tall", 186, SOFT));
  const said = col(55, heading(head, 25, 2, { s: { "margin-bottom": "8px" } }), text(words));
  for (const c of [pic, said]) put(c.id, "column", { base: { "vertical-align": "middle" } });
  const between = col(5, gap(20));
  return part(flip ? "beside-flip" : "beside", ...panel(section({ ...TINT, ...pad(24, 40) }, flip ? [said, between, pic] : [pic, between, said], { dark: TINT_DARK })));
};

export type CardRow = [label: string, value: string];
/** A card like one from a product: a bar with its name, a status, one large value, lines and the step. */
export const card = (o: { bar: string; status?: string; big?: string; sub?: string; rows?: CardRow[]; go?: string }) => {
  const rows = o.rows ?? [];
  const bar = section({ ...TINT, ...pad(13, 40) }, [col(18, small("•••", { s: { "letter-spacing": "3px", "line-height": "1.4" }, dark: { color: DARK.muted } })), col(64, small(o.bar, { s: { ...CENTER, "font-weight": "600", "line-height": "1.4", color: "$text" }, dark: { color: DARK.text } })), col(18, gap(1))], { keep: true, dark: TINT_DARK });
  const head = o.big ? [one(pad(26, 40, rows.length || o.go ? 20 : 28), [...(o.status ? [tag(o.status), gap(14)] : []), heading(o.big, 32, 2, { phone: { "font-size": "27px" } }), ...(o.sub ? [gap(6), small(o.sub, { s: { "font-size": "15px" } })] : [])])] : [];
  const lines = rows.map(([a, b], i) => section({ ...pad(14, 40, i === rows.length - 1 && !o.go ? 20 : 14), ...edge("top") }, [col(34, small(a, { s: { "font-size": "15px", "line-height": "1.45" }, phone: { "font-size": "14px" } })), col(66, text(b, { s: { ...RIGHT, "font-size": "15px", "line-height": "1.45", "font-weight": "600" }, phone: { "font-size": "14px" } }))], { keep: true, dark: LINE_DARK }));
  const go = o.go ? [one({ ...pad(18, 40, 28), ...edge("top") }, [{ ...button(o.go, { align: "center" }), full: true } as Block], { dark: LINE_DARK })] : [];
  const all = [bar, ...head, ...lines, ...go];
  all.forEach((s, i) => put(s.id, "section", { base: { ...edge("left"), ...edge("right"), ...(i ? {} : edge("top")), ...(i === all.length - 1 ? edge("bottom") : {}) }, "base:dark": LINE_DARK }));
  return part(o.go ? "card-act" : "card", ...panel(...all));
};

export type Tile = [icon: IconName, title: string, words: string];
/** Two tiles to a row on the brand's tint, each with its icon. */
export const tiles = (head: string, list: Tile[]) => {
  const pairs = list.reduce<Tile[][]>((out, t, i) => (i % 2 ? out.at(-1)!.push(t) : out.push([t]), out), []);
  const cell = ([name, a, b]: Tile) => col(47, icon(name, "$background"), gap(14), heading(a, 18, 3, { s: { "margin-bottom": "4px" } }), small(b, { s: { "font-size": "15px" } }));
  return part(
    "tiles",
    one({ ...TINT, ...pad(36, 40, 24) }, [heading(head, 27, 2)], { dark: TINT_DARK }),
    ...pairs.map((p, i) => section({ ...TINT, ...pad(4, 40, i === pairs.length - 1 ? 38 : 26) }, p.length > 1 ? [cell(p[0]!), col(6, gap(1)), cell(p[1]!)] : [cell(p[0]!)], { keep: true, dark: TINT_DARK })),
  );
};

/** What happens when, down one line. */
export const timeline = (head: string, list: [when: string, title: string, words: string][]) =>
  part(
    "timeline",
    one(pad(30, 40, 20), [heading(head, 27, 2)]),
    ...list.map(([when, a, b], i) => {
      const last = i === list.length - 1;
      return section(pad(0, 40, last ? 16 : 0), [
        col(24, small(when, { s: { "font-weight": "600", color: "$accent", "padding-top": "3px", "padding-right": "12px" }, dark: { color: "$accent-dark" } })),
        col(76, heading(a, 18, 3, { s: { ...edge("left", "$accent", 3), "padding-left": "20px" }, dark: { color: DARK.title, "border-left-color": "$accent-dark" } }), small(b, { s: { "font-size": "15px", ...edge("left", "$border", 3), "padding-left": "20px", "padding-top": "4px", "padding-bottom": last ? "4px" : "26px" }, dark: { color: DARK.muted, "border-left-color": DARK.line } })),
      ], { keep: true });
    }),
  );

/** Two choices, point by point. The second is the one in the brand's color. */
export const compare = (a: string, b: string, list: [point: string, a: string, b: string][]) => {
  const cell = (words: string, o: Look = {}) => text(words, { ...o, s: { "font-size": "15px", "line-height": "1.45", "padding-right": "10px", ...o.s }, phone: { "font-size": "14px", "padding-right": "6px" } });
  const head = section({ ...BAND, ...pad(15, 40) }, [col(28, onBand("&nbsp;", { "font-size": "15px", "line-height": "1.45" })), ...[a, b].map((w) => col(36, onBand(w, { "font-size": "15px", "line-height": "1.45", "font-weight": "700", "padding-right": "10px" })))], { keep: true });
  const lines = list.map(([p, x, y], i) => section({ ...pad(15, 40), ...(i ? edge("top") : {}), ...(i === list.length - 1 ? edge("bottom") : {}) }, [col(28, cell(p, { s: { "font-weight": "700" } })), col(36, cell(x, { s: { color: "$muted" }, dark: { color: DARK.muted } })), col(36, cell(y, { s: { "font-weight": "600" } }))], { keep: true, dark: LINE_DARK }));
  for (const s of lines) put(s.id, "section", { base: { ...edge("left"), ...edge("right") }, "base:dark": LINE_DARK });
  return part("compare", ...panel(head, ...lines));
};

/** Plans one under another, the usual choice in the brand's color. */
export const plans = (list: [name: string, words: string, price: string][], pick = 1) =>
  part(
    "plans",
    ...list.flatMap(([name, words, price], i) => {
      const on = i === pick;
      const left = on ? [heading(name, 21, 3, { s: ON, dark: ON }), onBand(words, { "font-size": "15px", "line-height": "1.5", "margin-top": "2px" })] : [heading(name, 21, 3), small(words, { s: { "font-size": "15px", "margin-top": "2px" } })];
      const right = heading(price, 18, 3, { s: { ...RIGHT, ...(on ? ON : { color: "$accent" }), "line-height": "1.4" }, dark: on ? ON : { color: "$accent-dark" } });
      const s = panel(section({ ...(on ? BAND : { ...edge("top"), ...edge("right"), ...edge("bottom"), ...edge("left") }), ...pad(24, 40) }, [col(56, ...left), col(44, right)], { keep: true, ...(on ? {} : { dark: LINE_DARK }) }));
      put(s[0]!.id, "section", { base: { "margin-top": i ? "0px" : "12px", "margin-bottom": i === list.length - 1 ? "18px" : "12px" } });
      return s;
    }),
  );

/** Where someone is on the way: the stages in a row, those reached in the brand's color. */
export const stages = (list: string[], at: number) =>
  part(
    "stages",
    section(
      pad(26, 40, 0),
      list.map((w, i) => {
        const on = i <= at;
        return col(Math.floor(100 / list.length), small(w, { s: { ...edge("top", on ? "$accent" : "$border", 4), "padding-top": "10px", "margin-right": i === list.length - 1 ? "0px" : "8px", "line-height": "1.35", ...(i === at ? { color: "$accent", "font-weight": "700" } : {}) }, dark: { color: i === at ? "$accent-dark" : DARK.muted, "border-top-color": on ? "$accent-dark" : DARK.line } }));
      }),
      { keep: true },
    ),
  );

/** One sentence worth stopping at, set large beside a line of the accent. */
export const pull = (words: string) => part("pull", one(pad(20, 40, 22), [text(words, { s: { "font-family": "$heading-font", "font-size": "25px", "line-height": "1.4", "letter-spacing": "-0.3px", ...edge("left", "$accent", 4), "padding-left": "24px" }, dark: { color: DARK.title, "border-left-color": "$accent-dark" }, phone: { "font-size": "21px" } })]));

/** The email ends on the brand's color, edge to edge, with the step. */
export const finish = (head: string, words: string, go: string): Section[] =>
  part("finish-act", one({ ...BAND, ...pad(44, 40, 46) }, [heading(head, 34, 2, { s: ON, dark: ON }), gap(10), onBand(words), gap(24), button(go, { band: true })]));
