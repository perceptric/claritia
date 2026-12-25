// The look of every email Claritia sends (docs/claritia-emails.md): the shell and the parts it's built from. The logo on
// the off-white page, one white card, and a picture at its top on a soft panel, drawn from the reader's own data (their
// form, their answers, their numbers). Then a short kicker, the title, a line, the details and one dark button.
// Built for mail apps: tables, inline styles, light only. Pure, so tests and scripts/mail-previews.ts run it.
// Emails that go to a team's own customers wear the team's brand instead (brand.ts).

import type { Tokens } from "../forms/brand.ts";
import type { MailParts } from "../forms/notify.ts";
import { isContent, type FieldType } from "../forms/schema.ts";
import { fillData } from "../workflows/merge.ts";

export const FONT = "Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const PAGE = "#fafaf5";
const FRAME = "#ebebe4";
/** The panel under the picture: plain, good news, something to fix, or something to read. */
const PANEL = { paper: "#f4f4ef", mint: "#e6f4ec", butter: "#fdf1dc", sky: "#e8f1fb" } as const;
export type Panel = keyof typeof PANEL;
export const CARD_LINE = "#e6e6df";
export const INK = "#0f0f0f";
export const TEXT = "#171717";
export const SUB = "#6c6c6d";
export const MUTED = "#737373";
export const FAINT = "#a3a3a3";
export const LINE = "#ebebeb";
export const BRAND = "#333333";
export const GREEN = "#0c8c5e";
export const GREEN_TEXT = "#086444";
export const GREEN_SOFT = "#e3f4ec";
export const BUTTER = "#9a3412";
/** The bar on butter: the same family, brighter, since it isn't text. */
const AMBER = "#e08a1e";
export const BUTTER_SOFT = "#ffe9cc";
/** Pictures the emails show, served by the app from public/email. */
export const ART = "https://app.tryclaritia.com/email";
const MONO = "ui-monospace,'SF Mono',Menlo,Consolas,monospace";
const LOGO = "https://tryclaritia.com/assets/email/logo.png";


export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const n = (x: number) => Math.round(x).toLocaleString("en-US");
export const plural = (x: number, one: string, many = `${one}s`) => `${n(x)} ${x === 1 ? one : many}`;
export const table = (inner: string, style = "", width = "100%") => `<table role="presentation" width="${width}" cellpadding="0" cellspacing="0" border="0" style="${style}">${inner}</table>`;
/** A white card inside the hero, like the cards in the sign-in pictures. */
export const card = (inner: string, pad = "18px 18px", width = "100%") =>
  table(`<tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${CARD_LINE};border-radius:16px;padding:${pad};box-shadow:0 1px 2px rgba(15,15,15,0.04)">${inner}</td></tr>`, "", width);
export const first = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] ?? "";

/** Badge tones (soft fill, deep text), as the app's status tags. */
const TAGS = { green: [GREEN_SOFT, GREEN_TEXT], gray: ["#ededed", "#333333"], butter: [BUTTER_SOFT, BUTTER], sky: ["#e2effd", "#1e4f9a"] } as const;
export type Tone = keyof typeof TAGS;
export const tag = (text: string, tone: Tone) =>
  `<span style="display:inline-block;background:${TAGS[tone][0]};color:${TAGS[tone][1]};font-family:${FONT};font-size:12px;line-height:18px;font-weight:500;border-radius:6px;padding:1px 8px;white-space:nowrap">${esc(text)}</span>`;

// ─────────────── hero visuals ───────────────

/** A progress bar on a white card: "2 of 6 done". */
export function progress(done: number, total: number, label: string, side: string, tone: "green" | "butter" = "green") {
  const pct = Math.min(100, Math.max(4, Math.round((done / (total || 1)) * 100)));
  const [fill, track] = tone === "green" ? [GREEN, GREEN_SOFT] : [AMBER, BUTTER_SOFT];
  return card(
    table(`<tr><td style="font-family:${FONT};font-size:15px;line-height:22px;font-weight:500;color:${INK}">${esc(label)}</td><td align="right" style="font-family:${FONT};font-size:13px;line-height:22px;color:${MUTED};white-space:nowrap">${esc(side)}</td></tr>`) +
      table(
        `<tr><td width="${pct}%" bgcolor="${fill}" style="background:${fill};height:8px;border-radius:99px;font-size:0;line-height:0">&nbsp;</td>${pct < 100 ? `<td bgcolor="${track}" style="background:${track};height:8px;border-radius:99px;font-size:0;line-height:0">&nbsp;</td>` : ""}</tr>`,
        "margin-top:14px",
      ),
    "20px 20px 22px",
  );
}

/** Two or three numbers, each on its own white card. */
export function stats(items: { n: string; label: string }[]) {
  const w = Math.floor(100 / Math.max(1, items.length));
  const td = items
    .map(
      (i, k) =>
        `<td width="${w}%" valign="top" style="padding:0 ${k < items.length - 1 ? 8 : 0}px 0 0">${card(`<div style="font-family:${FONT};font-size:28px;line-height:34px;font-weight:500;letter-spacing:-0.03em;color:${INK};font-variant-numeric:tabular-nums">${esc(i.n)}</div><div style="margin-top:2px;font-family:${FONT};font-size:12px;line-height:16px;color:${MUTED}">${esc(i.label)}</div>`, "14px 12px 13px 14px")}</td>`,
    )
    .join("");
  return table(`<tr>${td}</tr>`);
}

/** The website's prompt: one sentence in a box with the green ring, and the dark send button. */
export function prompt(words: string) {
  return table(
    `<tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${GREEN};border-radius:16px;padding:16px 14px 14px 18px;box-shadow:0 0 0 4px ${GREEN_SOFT}">
${table(`<tr><td valign="top" style="font-family:${FONT};font-size:16px;line-height:24px;color:${INK}">${esc(words)}</td><td width="44" valign="bottom" align="right" style="padding-left:12px"><div style="width:34px;height:34px;line-height:34px;border-radius:17px;background:${BRAND};color:#ffffff;font-family:${FONT};font-size:16px;font-weight:600;text-align:center">&uarr;</div></td></tr>`)}
</td></tr>`,
  );
}

/** A share link on a card. */
export function linkCard(link: string) {
  const shown = link.replace(/^https?:\/\//, "");
  return card(
    `<div style="font-family:${FONT};font-size:12px;line-height:16px;font-weight:500;color:${FAINT}">Your form's link</div>` +
      `<div style="padding-top:8px;font-family:${FONT};font-size:15px;line-height:22px;font-weight:500;color:${INK};overflow-wrap:anywhere;word-break:break-word"><a href="${esc(link)}" style="color:${INK};text-decoration:none">${esc(shown).replace(/\//g, "/<wbr>")}</a></div>`,
    "16px 18px 18px",
  );
}

/** A workflow as three steps joined by the dashed green line of the welcome picture. */
export function flow(steps: { label: string; kind: string }[]) {
  const node = (s: { label: string; kind: string }) =>
    card(
      table(`<tr><td style="font-family:${FONT};font-size:14px;line-height:20px;font-weight:500;color:${INK}">${esc(s.label)}</td><td align="right" style="padding-left:10px">${tag(s.kind, s.kind === "Email" ? "green" : "gray")}</td></tr>`),
      "12px 14px",
    );
  const join = `<tr><td align="center" style="font-size:0;line-height:0"><div style="width:0;height:18px;border-left:2px dashed ${GREEN};opacity:0.6;margin:0 auto">&nbsp;</div></td></tr>`;
  return table(steps.map((s, i) => `${i ? join : ""}<tr><td>${node(s)}</td></tr>`).join(""), "", "100%");
}

// ─────────────── body parts ───────────────

/** A numbered list, done steps ticked, like the sign-in email's "After that". */
export function steps(items: { title: string; line?: string; done?: boolean }[]) {
  return table(
    items
      .map((s, i) => {
        const mark = s.done
          ? `<div style="width:22px;height:22px;border-radius:7px;background:${GREEN};color:#ffffff;font-family:${FONT};font-size:12px;line-height:22px;font-weight:600;text-align:center">&#10003;</div>`
          : `<div style="width:22px;height:22px;border-radius:7px;background:${GREEN_SOFT};color:${GREEN_TEXT};font-family:${FONT};font-size:12px;line-height:22px;font-weight:600;text-align:center">${i + 1}</div>`;
        return `<tr><td width="28" valign="top" style="padding:12px 0 0">${mark}</td><td valign="top" style="padding:12px 0 0 6px"><p style="margin:0;font-family:${FONT};font-size:14px;line-height:20px;font-weight:500;color:${s.done ? FAINT : TEXT}">${esc(s.title)}</p>${s.line ? `<p style="margin:2px 0 0;font-family:${FONT};font-size:13px;line-height:19px;color:${MUTED}">${esc(s.line)}</p>` : ""}</td></tr>`;
      })
      .join(""),
  );
}

export function rows(items: { main: string; side?: string; tag?: { text: string; tone: Tone } }[]) {
  return table(
    items
      .map(
        (r) =>
          `<tr><td style="padding:11px 0;border-top:1px solid ${LINE};font-family:${FONT};font-size:14px;line-height:20px;font-weight:500;color:${TEXT}">${esc(r.main)}</td><td align="right" valign="top" style="padding:11px 0 11px 16px;border-top:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED};white-space:nowrap">${r.tag ? tag(r.tag.text, r.tag.tone) : esc(r.side ?? "")}</td></tr>`,
      )
      .join(""),
  );
}

export function compare(cols: string[], body: { label: string; values: string[] }[], pick: number) {
  const head = `<tr><td style="padding:0 0 10px"></td>${cols.map((c, i) => `<td align="center" style="padding:0 2px 10px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:500;color:${i === pick ? GREEN_TEXT : MUTED}">${i === pick ? `<span style="display:inline-block;background:${GREEN_SOFT};color:${GREEN_TEXT};border-radius:99px;padding:3px 10px">${esc(c)}</span>` : esc(c)}</td>`).join("")}</tr>`;
  return table(
    head +
      body
        .map((r) => `<tr><td style="padding:11px 8px 11px 0;border-top:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:18px;color:${MUTED}">${esc(r.label)}</td>${r.values.map((v, i) => `<td align="center" style="padding:11px 5px;border-top:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:20px;color:${TEXT};font-weight:${i === pick ? 600 : 400};font-variant-numeric:tabular-nums">${esc(v)}</td>`).join("")}</tr>`)
        .join(""),
  );
}

export const label = (t: string) => `<p style="margin:0 0 2px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:500;color:${FAINT}">${esc(t)}</p>`;
export const para = (t: string) => `<p style="margin:0;font-family:${FONT};font-size:15px;line-height:24px;color:${SUB}">${esc(t)}</p>`;
export const note = (html: string) => `<p style="margin:18px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED}">${html}</p>`;
export const quietLink = (text: string, href: string) => `<a href="${esc(href)}" style="color:${TEXT};text-decoration:underline">${esc(text)}</a>`;

export function button(text: string, href: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 0"><tr><td bgcolor="${BRAND}" style="border-radius:999px;background:${BRAND}"><a href="${esc(href)}" target="_blank" style="display:inline-block;padding:13px 24px;font-family:${FONT};font-size:15px;line-height:18px;font-weight:500;letter-spacing:-0.01em;color:#ffffff;text-decoration:none;border-radius:999px;border:1px solid #1f1f1f">${esc(text)}&nbsp;&nbsp;&rarr;</a></td></tr></table>`;
}

// ─────────────── pictures and rows ───────────────

const box = (inner: string) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${inner}</tr></table>`;

/** A gray tile with one of public/email/icons in it. */
export const iconTile = (icon: string, root = ART) =>
  box(`<td width="44" height="44" align="center" valign="middle" bgcolor="#f4f4ef" style="background:#f4f4ef;border-radius:10px;width:44px;height:44px"><img src="${root}/icons/${icon}.png" width="20" height="20" alt="" style="display:block;border:0;width:20px;height:20px;margin:0 auto"></td>`);
export const photoTile = (src: string) => `<img src="${esc(src)}" width="44" height="44" alt="" style="display:block;border:0;width:44px;height:44px;object-fit:cover;border-radius:10px">`;
export const tiaFace = (size: number, root = ART) => `<img src="${root}/tia.png" width="${size}" height="${size}" alt="Tia" style="display:block;border:0;width:${size}px;height:${size}px">`;

/** A small tile, then a name with a line under it, and where it opens (or a word at the end). */
export function row(o: { tile: string; name: string; line?: string; href?: string; go?: string; tag?: { text: string; tone: Tone } }) {
  const top = `border-top:1px solid ${LINE}`;
  const name = `font-size:14px;line-height:20px;font-weight:600;color:${INK};text-decoration:none`;
  const end = o.tag ? tag(o.tag.text, o.tag.tone) : o.href && o.go ? `<a href="${esc(o.href)}" style="color:${TEXT};text-decoration:underline">${esc(o.go)}</a>` : "";
  return `<tr><td width="44" valign="top" style="padding:14px 0;${top}">${o.tile}</td><td valign="middle" style="padding:14px 12px;${top};font-family:${FONT}">${o.href ? `<a href="${esc(o.href)}" style="${name}">${esc(o.name)}</a>` : `<span style="${name}">${esc(o.name)}</span>`}${o.line ? `<div style="font-size:13px;line-height:19px;color:${MUTED}">${esc(o.line)}</div>` : ""}</td><td align="right" valign="middle" style="padding:14px 0;${top};font-family:${FONT};font-size:13px;line-height:20px;font-weight:500;white-space:nowrap">${end}</td></tr>`;
}

/** Tia's face with her words in a bubble. `fill` is white on the panel, gray on the white card. */
export const bubble = (inner: string, fill = "#f4f4ef", root = ART) =>
  table(`<tr><td width="52" valign="top">${tiaFace(40, root)}</td><td valign="top" bgcolor="${fill}" style="background:${fill};border-radius:4px 14px 14px 14px;padding:12px 16px 14px;font-family:${FONT};font-size:14px;line-height:21px;color:${TEXT}">${inner}</td></tr>`);

/** Sheets of paper under the picture: there's more than this one. */
export const sheets = (more: number) =>
  Array.from({ length: Math.min(more, 2) }, (_, i) => `<div style="height:7px;margin:0 ${14 * (i + 1)}px;background:#ffffff;border:1px solid ${CARD_LINE};border-top:0;border-radius:0 0 12px 12px;font-size:0;line-height:0">&nbsp;</div>`).join("");

/** The dashed green line of the welcome picture, between two parts. */
export const join = `<div style="width:0;height:18px;border-left:2px dashed ${GREEN};opacity:0.6;margin:0 auto;font-size:0;line-height:0">&nbsp;</div>`;

/** A wide photo with words under it, on one card. */
export const photoCard = (file: string, title: string, line: string) =>
  card(`<img src="${ART}/${file}" width="454" alt="" style="display:block;width:100%;height:auto;border:0;border-radius:15px 15px 0 0"><div style="padding:16px 18px 18px;font-family:${FONT}"><div style="font-size:16px;line-height:22px;font-weight:600;color:${INK}">${esc(title)}</div><div style="padding-top:2px;font-size:13px;line-height:20px;color:${MUTED}">${esc(line)}</div></div>`, "0");

/** A person, and what they said in their own words. */
export function personCard(o: { name: string; line?: string; quote?: string; tag?: { text: string; tone: Tone } }) {
  const who = `<div style="font-family:${FONT};font-size:${o.quote ? 14 : 18}px;line-height:${o.quote ? 20 : 25}px;font-weight:600;color:${INK};overflow-wrap:anywhere">${esc(o.name)}</div>${o.line ? `<div style="padding-top:1px;font-family:${FONT};font-size:13px;line-height:19px;color:${MUTED};overflow-wrap:anywhere">${esc(o.line)}</div>` : ""}`;
  const foot = table(`<tr><td valign="middle">${who}</td>${o.tag ? `<td align="right" valign="middle" style="padding-left:12px">${tag(o.tag.text, o.tag.tone)}</td>` : ""}</tr>`);
  const quote = o.quote
    ? `<div style="padding:0 0 16px;font-family:${FONT};font-size:19px;line-height:28px;font-weight:500;letter-spacing:-0.015em;color:${INK};overflow-wrap:anywhere">&ldquo;${esc(o.quote).replace(/\n+/g, "<br>")}&rdquo;</div><div style="border-top:1px solid ${LINE};font-size:0;line-height:0;height:14px">&nbsp;</div>`
    : "";
  return card(quote + foot, "20px 20px 18px");
}

/** One big number with what it counts, and a bar when it's part of something. */
export function bigNumber(o: { value: string; label: string; share?: number; tone?: "green" | "butter" }) {
  const [fill, track] = o.tone === "butter" ? [AMBER, BUTTER_SOFT] : [GREEN, GREEN_SOFT];
  const pct = Math.min(100, Math.max(3, Math.round((o.share ?? 0) * 100)));
  const cell = (w: string, c: string) => `<td width="${w}" bgcolor="${c}" style="background:${c};height:8px;border-radius:99px;font-size:0;line-height:0">&nbsp;</td>`;
  return card(
    `<div style="font-family:${FONT};font-size:44px;line-height:50px;font-weight:500;letter-spacing:-0.04em;color:${INK};font-variant-numeric:tabular-nums">${esc(o.value)}</div><div style="padding-top:2px;font-family:${FONT};font-size:14px;line-height:20px;color:${MUTED}">${esc(o.label)}</div>` +
      (o.share === undefined ? "" : table(`<tr>${cell(`${pct}%`, fill)}${pct < 100 ? cell(`${100 - pct}%`, track) : ""}</tr>`, "margin-top:16px")),
    "18px 20px 20px",
  );
}

/** Each character of a code on its own white tile. */
export const codeTiles = (code: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>${[...code].map((c) => `<td style="padding:0 3px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="38" height="50" align="center" valign="middle" bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${CARD_LINE};border-radius:10px;width:38px;height:50px;font-family:${FONT};font-size:26px;line-height:32px;font-weight:600;color:${INK};font-variant-numeric:tabular-nums">${esc(c)}</td></tr></table></td>`).join("")}</tr></table>`;

/** Lines to copy, in a dark window. */
export const codeWindow = (code: string, title = "") =>
  table(
    `<tr><td bgcolor="#171717" style="background:#171717;border-radius:14px;padding:14px 18px 18px"><div style="font-size:0;line-height:0">${["#525252", "#525252", GREEN].map((c) => `<span style="display:inline-block;width:9px;height:9px;border-radius:9px;background:${c};margin-right:6px"></span>`).join("")}</div>${title ? `<div style="padding-top:12px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:500;color:#a3a3a3">${esc(title)}</div>` : ""}<div style="padding-top:${title ? 6 : 14}px;font-family:${MONO};font-size:12px;line-height:19px;color:#f5f5f5;white-space:pre-wrap;word-break:normal;overflow-wrap:anywhere">${esc(code)}</div></td></tr>`,
    "margin:0 0 4px",
  );

/** DNS records to copy: the type, then name and value on their own lines so they fit a phone. */
export const recordList = (records: { type: string; name: string; value: string }[], topLine = true) => {
  const line = (k: string, v: string) => `<tr><td width="52" valign="top" style="padding-top:6px;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED}">${k}</td><td valign="top" style="padding-top:6px;font-family:${MONO};font-size:12px;line-height:18px;color:${TEXT};word-break:normal;overflow-wrap:anywhere">${esc(v)}</td></tr>`;
  return table(records.map((r, i) => `<tr><td style="padding:14px 0${i || topLine ? `;border-top:1px solid ${LINE}` : ""}">${tag(r.type, "gray")}${table(line("Name", r.name) + line("Value", r.value))}</td></tr>`).join(""));
};

/** Checks on a card, done or still to do. */
export const checks = (items: { text: string; ok: boolean; mono?: boolean }[]) =>
  card(
    table(
      items
        .map((x, i) => {
          const [bg, ink, mark] = x.ok ? [GREEN, "#ffffff", "&#10003;"] : [BUTTER_SOFT, BUTTER, "&#33;"];
          return `<tr><td width="22" valign="top" style="padding:${i ? 12 : 0}px 0 0"><div style="width:22px;height:22px;border-radius:7px;background:${bg};color:${ink};font-family:${FONT};font-size:12px;line-height:22px;font-weight:700;text-align:center">${mark}</div></td><td valign="top" style="padding:${i ? 12 : 0}px 0 0 12px;font-family:${x.mono ? MONO : FONT};font-size:${x.mono ? 12 : 14}px;line-height:22px;font-weight:500;color:${INK};word-break:break-word;overflow-wrap:anywhere">${esc(x.text)}</td></tr>`;
        })
        .join(""),
    ),
    "18px 18px",
  );

/** Two ends of a connection, one under the other, and the word on the line between them. */
export function connection(from: { name: string; line: string; tile: string }, to: { name: string; line: string; tile: string }, state: { text: string; tone: Tone }) {
  const end = (x: { name: string; line: string; tile: string }) =>
    card(table(`<tr><td width="44" valign="middle">${x.tile}</td><td valign="middle" style="padding-left:12px;font-family:${FONT}"><div style="font-size:15px;line-height:21px;font-weight:600;color:${INK};overflow-wrap:anywhere;word-break:break-word">${esc(x.name)}</div><div style="font-size:13px;line-height:19px;color:${MUTED};overflow-wrap:anywhere">${esc(x.line)}</div></td></tr>`), "12px 14px");
  const dash = `<div style="width:0;height:10px;border-left:2px dashed ${state.tone === "green" ? GREEN : "#d6a878"};margin:0 auto;font-size:0;line-height:0">&nbsp;</div>`;
  return `${end(from)}<div style="text-align:center">${dash}${tag(state.text, state.tone)}${dash}</div>${end(to)}`;
}

/** A CSV drawn as the corner of a sheet, with its name and row count. */
export function fileCard(name: string, line: string) {
  const cell = (w: number, head: boolean) => `<td style="padding:9px 10px;border-right:1px solid ${LINE};border-bottom:1px solid ${LINE};background:${head ? "#fafaf5" : "#ffffff"}"><div style="height:7px;width:${w}%;border-radius:7px;background:${head ? GREEN : "#e4e4e0"};font-size:0;line-height:0">&nbsp;</div></td>`;
  const sheet = [[60, 80, 45], [85, 60, 70], [55, 90, 50], [75, 65, 80]].map((r, i) => `<tr>${r.map((w) => cell(w, i === 0)).join("")}</tr>`).join("");
  return card(`${table(sheet)}<div style="padding:14px 18px 16px;font-family:${FONT}"><div style="font-size:15px;line-height:21px;font-weight:600;color:${INK};overflow-wrap:anywhere">${esc(name)}</div><div style="font-size:13px;line-height:19px;color:${MUTED}">${esc(line)}</div></div>`, "0");
}

// A form or an email drawn small, in its own brand ---------------------------------------------------------------------

export const pill = (text: string, t: Tokens) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px"><tr><td bgcolor="${t.buttonBg}" style="background:${t.buttonBg};border-radius:${Math.min(t.buttonRadius, 99)}px;padding:9px 18px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:600;color:${t.buttonText}">${esc(text)}</td></tr></table>`;
export const pictureFrame = (top: string, inner: string, t: Tokens) =>
  card(`${top}<div style="padding:18px 20px 22px;background:${t.background};border-radius:${top ? "0 0 15px 15px" : "15px"}">${inner}</div>`, "0");

const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
/** What someone typed, on one line, with data tags left out. */
export const words = (v: unknown) => (typeof v === "string" ? fillData(v, {}).replace(/\s+/g, " ").trim() : "");

/** The form drawn small: its title, first two questions and button. "" when it has no questions yet. */
export function drawForm(body: unknown, name: string, t: Tokens): { draw: string; questions: number } {
  const d = obj(body);
  const fields = list(d.steps).flatMap((s) => list(obj(s).fields)).map(obj).filter((x) => x.type !== "hidden" && !isContent(x.type as FieldType) && words(x.label));
  const field = (x: Record<string, unknown>) =>
    `<p style="margin:14px 0 5px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:500;color:${t.text}">${esc(words(x.label))}</p><div style="height:36px;border:1px solid ${t.border};border-radius:${Math.min(t.radius, 18)}px;background:${t.inputBg}">&nbsp;</div>`;
  const draw = pictureFrame("", `<p style="margin:0;font-family:${FONT};font-size:20px;line-height:26px;font-weight:600;letter-spacing:-0.02em;color:${t.text}">${esc(words(d.title) || name)}</p>` + fields.slice(0, 2).map(field).join("") + pill(words(obj(d.submit).label) || "Submit", t), t);
  return { draw: fields.length ? draw : "", questions: fields.length };
}

// ─────────────── the whole email ───────────────

export type Parts = { preheader: string; kicker: string; title: string; sub?: string; visual: string; panel?: Panel; body: string; button?: { label: string; url: string } | null; after?: string };

export function layout(o: Parts, foot: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${esc(o.title)}</title><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap" rel="stylesheet"></head>
<body style="margin:0;padding:0;background:${PAGE};font-family:${FONT};-webkit-text-size-adjust:100%;-webkit-font-smoothing:antialiased;color:${TEXT}">
<span style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;color:transparent">${esc(o.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE}" style="background:${PAGE}"><tr><td align="center" style="padding:40px 16px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px">
<tr><td style="padding:0 4px 20px"><a href="https://tryclaritia.com" style="text-decoration:none"><img src="${LOGO}" width="87" height="28" alt="Claritia" style="display:block;border:0;width:87px;height:28px"></a></td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:18px;border:1px solid ${FRAME};padding:8px">
${table(`<tr><td bgcolor="${PANEL[o.panel ?? "paper"]}" style="background:${PANEL[o.panel ?? "paper"]};border-radius:12px;padding:32px 24px">${o.visual}</td></tr>
<tr><td style="padding:28px 24px 28px">
${table(`<tr><td style="vertical-align:middle;padding-right:8px;font-size:0;line-height:0"><span style="display:inline-block;width:7px;height:7px;border-radius:99px;background:${GREEN}"></span></td><td style="vertical-align:middle;font-family:${FONT};font-size:13px;line-height:18px;font-weight:500;color:${GREEN_TEXT}">${esc(o.kicker)}</td></tr>`, "margin:0 0 12px", "auto")}
<h1 style="margin:0;font-family:${FONT};font-size:28px;line-height:1.15;overflow-wrap:anywhere;text-wrap:balance;font-weight:500;letter-spacing:-0.035em;color:${INK}">${esc(o.title)}</h1>
${o.sub ? `<p style="margin:10px 0 0;font-family:${FONT};font-size:15px;line-height:1.6;color:${SUB}">${esc(o.sub)}</p>` : ""}
${o.body ? `<div style="padding-top:22px">${o.body}</div>` : ""}${o.button ? button(o.button.label, o.button.url) : ""}${o.after ?? ""}
</td></tr>`)}
</td></tr>
<tr><td style="padding:22px 4px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${FAINT}">${foot}</td></tr>
<tr><td style="padding:14px 4px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:${FAINT}"><a href="https://tryclaritia.com" style="color:${MUTED};text-decoration:none;font-weight:500">Claritia</a>&nbsp;&nbsp;Forms, workflows and email in one app</td></tr>
</table></td></tr></table></body></html>`;
}

/** An email from Claritia: the parts, the same words as plain text, and why it came. */
export function systemMail(o: Parts & { subject: string; text?: string[]; foot: string }): MailParts {
  return {
    subject: o.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
    html: layout(o, esc(o.foot)),
    text: [o.title, ...(o.sub ? [o.sub] : []), ...(o.text?.length ? ["", ...o.text] : []), ...(o.button ? ["", `${o.button.label}: ${o.button.url}`] : []), "", "--", o.foot].join("\n"),
  };
}
