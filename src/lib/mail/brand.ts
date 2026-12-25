// The emails a form sends to the people who fill it (docs/claritia-emails.md): the team's logo, colors and button, never
// Claritia's. mail_look (246) reads the brand and the form as it's published. A look that can't be read never holds an
// email back: it goes in the calm default look, with the team's name in place of the logo.

import { emailTokens, mix } from "../design/email/look.ts";
import type { Tokens } from "../forms/brand.ts";
import type { MailParts } from "../forms/notify.ts";
import type { Rpc } from "../jobs.ts";
import { esc, FONT, table } from "./kit.ts";

export type MailLook = { name: string | null; logo: string | null; tokens: unknown; form: { name: string; body: unknown } | null };

/** The brand of a workspace, and one of its forms, for an email. Null when it can't be read. */
export async function mailLook(rpc: Rpc, ws: string, form: string | null = null): Promise<MailLook | null> {
  try {
    const { data, error } = await rpc("mail_look", { p_ws: ws, p_form: form });
    return error || !data || typeof data !== "object" ? null : (data as MailLook);
  } catch {
    return null;
  }
}

export const lookTokens = (look: MailLook | null | undefined): Tokens => emailTokens(look?.tokens);
/** Mail apps don't draw SVG, so those show the name. */
const logoOf = (look: MailLook | null | undefined) => (look?.logo && /^https:\/\/[^\s"'<>]+$/.test(look.logo) && !/\.svg(\?|$)/i.test(look.logo) ? look.logo : "");

export type BrandParts = {
  look: MailLook | null | undefined;
  subject: string;
  preheader: string;
  sender: string;
  /** A picture over the words, already drawn. */
  visual?: string;
  title?: string;
  /** HTML, from brandText or the caller's own table. */
  inner: string;
  button?: { label: string; url: string };
  /** A small line at the end. */
  after?: string;
  text: string[];
};

/** Paragraphs in the brand's text color, line breaks kept. */
export const brandText = (paras: string[], t: Tokens) =>
  paras.map((p, i) => `<p style="margin:${i ? 16 : 0}px 0 0;font-family:${FONT};font-size:16px;line-height:26px;color:${t.text};overflow-wrap:anywhere">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

export function brandMail(o: BrandParts): MailParts {
  const t = lookTokens(o.look);
  const page = mix(t.text, t.background, 0.04);
  const logo = logoOf(o.look);
  const name = o.look?.name || o.sender;
  const mark = logo ? `<img src="${esc(logo)}" height="32" alt="${esc(name)}" style="display:block;border:0;height:32px;width:auto;max-width:200px">` : `<span style="font-family:${FONT};font-size:17px;line-height:24px;font-weight:600;letter-spacing:-0.015em;color:${t.text}">${esc(name)}</span>`;
  const button = o.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 0"><tr><td bgcolor="${t.buttonBg}" style="background:${t.buttonBg};border-radius:${Math.min(t.buttonRadius, 99)}px"><a href="${esc(o.button.url)}" target="_blank" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:15px;line-height:18px;font-weight:600;color:${t.buttonText};text-decoration:none">${esc(o.button.label)}</a></td></tr></table>`
    : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"><title>${esc(o.subject)}</title></head>
<body style="margin:0;padding:0;background:${page};-webkit-text-size-adjust:100%;color:${t.text}">
<span style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;color:transparent">${esc(o.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${page}" style="background:${page}"><tr><td align="center" style="padding:36px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px"><tr><td bgcolor="${t.background}" style="background:${t.background};border:1px solid ${t.border};border-radius:18px;padding:32px 28px 32px">
${name || logo ? mark : ""}
${o.visual ? `<div style="padding-top:${name || logo ? 26 : 0}px">${o.visual}</div>` : ""}
${o.title ? `<h1 style="margin:26px 0 0;font-family:${FONT};font-size:28px;line-height:1.18;font-weight:600;letter-spacing:-0.03em;color:${t.text};overflow-wrap:anywhere;text-wrap:balance">${esc(o.title)}</h1>` : ""}
<div style="padding-top:${o.title ? 12 : 26}px">${o.inner}</div>${button}
${o.sender ? `<p style="margin:28px 0 0;font-family:${FONT};font-size:15px;line-height:22px;font-weight:600;color:${t.text}">${esc(o.sender)}</p>` : ""}${o.after ? `<p style="margin:16px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${t.muted}">${esc(o.after)}</p>` : ""}
</td></tr></table></td></tr></table></body></html>`;
  return { subject: o.subject, html, text: o.text.join("\n").replace(/\n{3,}/g, "\n\n") };
}

/** Names on the left, answers on the right, in the brand's colors. */
export const brandRows = (lines: { label: string; value: string }[], t: Tokens) =>
  table(lines.map((l) => `<tr><td valign="top" style="padding:12px 0;border-top:1px solid ${t.border};font-family:${FONT};font-size:14px;line-height:20px;color:${t.muted}">${esc(l.label)}</td><td align="right" valign="top" style="padding:12px 0 12px 16px;border-top:1px solid ${t.border};font-family:${FONT};font-size:15px;line-height:20px;font-weight:600;color:${t.text}">${esc(l.value)}</td></tr>`).join(""));
