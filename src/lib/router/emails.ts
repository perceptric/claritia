// The router's emails (docs/router.md 3.8 and Part 17): a new lead to its rep, a lead with no owner to the owners,
// and the response-time nudge. Every value from a person is escaped. Server only.

import type { MailParts } from "../email/mime.ts";

type Block =
  | { p: string }
  | { rows: [string, string, string?][] }
  | { list: string[] }
  | { buttons: { label: string; url: string; primary?: boolean }[] }
  | { small: string }
  /** A small gray heading over the next block. */
  | { label: string }
  | { divider: true }
  /** Lines only the text version has. */
  | { textOnly: string[] };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const safeUrl = (u: string) => (/^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : "");

// Email clients don't read CSS variables, so the brand's paper, ink and muted gray are written out here.
const PAPER = "#f7f7f5";
const CARD = "#ffffff";
const INK = "#0f0f0f";
const BODY = "#3d3d3d";
const MUTED = "#737373";
const LINE = "#ebebeb";
const BRAND = "#333333";
const FONT = "Inter,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

function render(o: { preheader: string; heading: string; blocks: Block[]; footer?: string }): { html: string; text: string } {
  const html: string[] = [];
  const text: string[] = [o.heading, ""];
  for (const b of o.blocks) {
    if ("p" in b) {
      // Line breaks the writer typed stay.
      html.push(`<p style="margin:0 0 16px;color:${BODY}">${esc(b.p).replace(/\n/g, "<br>")}</p>`);
      text.push(b.p, "");
    } else if ("label" in b) {
      html.push(`<p style="margin:8px 0 8px;font:600 12px/1.4 ${FONT};color:${MUTED};letter-spacing:.02em">${esc(b.label)}</p>`);
      text.push(/[?:]$/.test(b.label) ? b.label : `${b.label}:`);
    } else if ("textOnly" in b) {
      text.push(...b.textOnly, "");
    } else if ("divider" in b) {
      html.push(`<div style="height:1px;background:${LINE};margin:8px 0 20px;line-height:1px;font-size:1px">&nbsp;</div>`);
    } else if ("small" in b) {
      html.push(`<p style="margin:16px 0 0;font-size:13px;color:${MUTED}">${esc(b.small)}</p>`);
      text.push(b.small, "");
    } else if ("rows" in b) {
      const rows = b.rows.filter(([, v]) => v);
      html.push(
        `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 20px;border-collapse:collapse">` +
          rows
            .map(([k, v, url]) => {
              const u = url ? safeUrl(url) : "";
              const val = u ? `<a href="${esc(u)}" style="color:${INK};text-decoration:underline">${esc(v)}</a>` : esc(v).replace(/\n/g, "<br>");
              return `<tr><td style="padding:6px 16px 6px 0;color:${MUTED};font-size:13px;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;vertical-align:top">${val}</td></tr>`;
            })
            .join("") +
          `</table>`,
      );
      for (const [k, v, url] of rows) text.push(`${k}: ${v}${url && url !== v ? ` (${url})` : ""}`);
      text.push("");
    } else if ("list" in b) {
      html.push(`<ul style="margin:0 0 20px;padding:0 0 0 20px">${b.list.map((x) => `<li style="margin:0 0 6px">${esc(x)}</li>`).join("")}</ul>`);
      for (const x of b.list) text.push(`- ${x}`);
      text.push("");
    } else {
      const items = b.buttons.filter((x) => safeUrl(x.url));
      html.push(
        `<p style="margin:4px 0 8px">` +
          items
            .map((x) => {
              const style = x.primary
                ? `background:${BRAND};color:#ffffff;border:1px solid ${BRAND};padding:11px 22px;font-size:15px`
                : `background:${CARD};color:${INK};border:1px solid ${LINE};padding:8px 16px;font-size:14px`;
              return `<a href="${esc(x.url)}" style="display:inline-block;margin:0 8px 8px 0;border-radius:999px;font-weight:500;text-decoration:none;${style}">${esc(x.label)}</a>`;
            })
            .join("") +
          `</p>`,
      );
      for (const x of items) text.push(`${x.label}: ${x.url}`);
      text.push("");
    }
  }
  const doc =
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(o.heading)}</title></head>` +
    `<body style="margin:0;padding:0;background:${PAPER}">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(o.preheader)}</div>` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:${PAPER}"><tr><td style="padding:32px 16px">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;max-width:520px;margin:0 auto;background:${CARD};border:1px solid ${LINE};border-radius:20px"><tr><td style="padding:28px;font:15px/1.55 ${FONT};color:${INK}">` +
    `<h1 style="margin:0 0 14px;font:600 22px/1.25 ${FONT};letter-spacing:-0.02em;color:${INK}">${esc(o.heading)}</h1>` +
    html.join("") +
    `</td></tr></table>` +
    // The footer: who it's from, under the card.
    `<p style="max-width:520px;margin:16px auto 0;text-align:center;font:12px/1.5 ${FONT};color:${MUTED}">${o.footer ? `${esc(o.footer)}<br>` : ""}Sent with <a href="https://tryclaritia.com" style="color:${MUTED};text-decoration:underline">Claritia</a></p>` +
    `</td></tr></table></body></html>`;
  if (o.footer) text.push("", o.footer);
  return { html: doc, text: text.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n" };
}

// The emails ------------------------------------------------------------------------------------------------------

export type RoutedView = { lead: string; company: string | null; from: string | null; why: string; link: string; unassigned?: boolean };

/** To a rep when the router gives them a lead, or to the owners when no one could take it (docs/router.md 3.8). */
export function leadRoutedEmail(v: RoutedView): MailParts {
  const title = v.unassigned ? `Lead awaiting assignment: ${v.lead}` : `New lead: ${v.lead}${v.company ? `, ${v.company}` : ""}`;
  return {
    subject: title,
    ...render({
      preheader: v.why,
      heading: title,
      blocks: [{ rows: [["Company", v.company ?? ""], ["From", v.from ?? ""], ["Reason", v.why]] }, { buttons: [{ label: v.unassigned ? "Assign" : "Open lead", url: v.link, primary: true }] }],
    }),
  };
}

/** A response-time nudge to the rep, or the note that the time ran out (docs/router.md Part 17). */
export function slaEmail(v: { lead: string; company: string | null; left: string | null; link: string }): MailParts {
  const title = v.left ? `${v.lead} is waiting: ${v.left} remaining` : `${v.lead} exceeded the response time`;
  return {
    subject: title,
    ...render({
      preheader: v.left ? "Open the lead and contact them." : "Contact them now.",
      heading: title,
      blocks: [{ rows: [["Company", v.company ?? ""]] }, { buttons: [{ label: "Open lead", url: v.link, primary: true }] }],
    }),
  };
}

