// The emails a form sends (docs/claritia-emails.md). To the team, in Claritia's look: a new submission, opening on what
// the person said, and a workflow's alert about someone. To the person who filled it, in the team's own brand: the
// thank-you, their results, and the link back to a form they saved. Sent by worker-intel/jobs/forms.ts and workflows.ts.

import { brandMail, brandRows, brandText, lookTokens, type MailLook } from "../mail/brand.ts";
import { codeTiles, drawForm, esc, first, FONT, label, LINE, MUTED, note, personCard, systemMail, table, TEXT } from "../mail/kit.ts";
import { merge, type MailParts, type MergeValues, type Reply } from "./notify.ts";

type Answer = { label: string; value: string };
export type AlertView = { form: string; lead: MergeValues; answers: Answer[]; showAnswers: boolean; subject: string; link: string; owner?: string | null };

/** From this many letters an answer is something they wrote, not an option they picked. */
const WROTE_MIN = 40;
/** Longer than this it reads better in the list than as the picture. */
const QUOTE_MAX = 320;

const answerRows = (rows: Answer[]) =>
  table(rows.map((a) => `<tr><td width="38%" valign="top" style="padding:12px 0;border-top:1px solid ${LINE};font-family:${FONT};font-size:13px;line-height:21px;color:${MUTED}">${esc(a.label)}</td><td valign="top" style="padding:12px 0 12px 14px;border-top:1px solid ${LINE};font-family:${FONT};font-size:14px;line-height:21px;font-weight:500;color:${TEXT};overflow-wrap:anywhere;word-break:break-word">${esc(a.value).replace(/\n/g, "<br>")}</td></tr>`).join(""));

const FOOT_TEAM = "You're receiving this email because your team sends you this form's submissions.";

/** The team's email for one submission. */
export function alertEmail(v: AlertView): MailParts {
  const who = v.lead.name || v.lead.email || "Someone";
  const rows = v.showAnswers ? v.answers.filter((a) => a.value) : [];
  const quote = rows.filter((a) => a.value.length >= WROTE_MIN && a.value.length <= QUOTE_MAX && /\s/.test(a.value.trim())).sort((a, b) => b.value.length - a.value.length)[0];
  const listed = rows.filter((a) => a !== quote);
  const about = [v.lead.company, v.lead.email !== who ? v.lead.email : null].filter(Boolean).join(", ");
  const answerTo = v.lead.email ? (first(v.lead.name) || v.lead.email) : "";
  return systemMail({
    subject: merge(v.subject, { ...v.lead, form: v.form }).slice(0, 200) || `New submission: ${v.form}`,
    preheader: quote?.value ?? `${who} submitted ${v.form}`,
    kicker: v.form,
    title: `${who} just reached out`,
    sub: v.owner ? `Routed to ${v.owner}.` : undefined,
    panel: "mint",
    visual: personCard({ name: who, line: about, quote: quote?.value }),
    body: listed.length ? label("Answers") + answerRows(listed) : "",
    button: { label: "Open submission", url: v.link },
    after: answerTo ? note(`Reply to this email to write to ${esc(answerTo)} directly.`) : "",
    text: [...(about ? [about, ""] : []), ...rows.map((a) => `${a.label}: ${a.value}`), ...(answerTo ? ["", `Reply to this email to write to ${answerTo} directly.`] : [])],
    foot: FOOT_TEAM,
  });
}

export type ContactAlertView = { title: string; workflow: string; name: string; email: string | null; company: string | null; link: string | null };

/** A workflow's alert to a teammate about someone who didn't come from a form (docs/b2b-workflows.md). */
export function contactAlert(v: ContactAlertView): MailParts {
  const mail = v.email && v.email !== v.name ? v.email : null;
  const replyTo = v.email ? first(v.name) || v.email : "";
  return systemMail({
    subject: `${v.title.replace(/\s+/g, " ")}: ${v.name}`,
    preheader: v.company ? `${v.name} at ${v.company}` : v.name,
    kicker: v.workflow,
    title: v.title,
    panel: "mint",
    visual: personCard({ name: v.name, line: [v.company, mail].filter(Boolean).join(", ") }),
    body: "",
    button: v.link ? { label: "Open contact", url: v.link } : null,
    after: replyTo ? note(`Reply to this email to write to ${esc(replyTo)} directly.`) : "",
    text: [v.company ? `${v.name} at ${v.company}` : v.name, ...(mail ? [mail] : [])],
    foot: `You're receiving this email because the workflow ${v.workflow} alerts you.`,
  });
}

export type ReplyView = { reply: Reply; lead: MergeValues; form: string; sender: string; look?: MailLook | null };

/** The auto-reply to the person who sent the form: the team's own words, on their letterhead. */
export function replyEmail(v: ReplyView): MailParts {
  const vals = { ...v.lead, form: v.form };
  const subject = merge(v.reply.subject, vals).slice(0, 200) || "Thanks";
  const paras = merge(v.reply.body, vals).split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return brandMail({
    look: v.look,
    subject,
    preheader: (paras[1] ?? paras[0])?.slice(0, 120) ?? subject,
    sender: v.sender,
    inner: brandText(paras, lookTokens(v.look)),
    text: [paras.join("\n\n"), "", v.sender],
  });
}

export type ResultsView = { form: string; sender: string; outcome?: { title: string; text?: string } | null; lines: Answer[]; look?: MailLook | null };

/** "Email my results": the outcome and the numbers the visitor saw, as the server saved them. */
export function resultsEmail(v: ResultsView): MailParts {
  const t = lookTokens(v.look);
  const [top, ...rest] = v.lines;
  const big = top
    ? table(`<tr><td bgcolor="${t.buttonBg}" style="background:${t.buttonBg};border-radius:14px;padding:24px 24px 26px"><div style="font-family:${FONT};font-size:14px;line-height:20px;font-weight:500;color:${t.buttonText}">${esc(top.label)}</div><div style="padding-top:4px;font-family:${FONT};font-size:44px;line-height:52px;font-weight:600;letter-spacing:-0.035em;color:${t.buttonText};overflow-wrap:anywhere;font-variant-numeric:tabular-nums">${esc(top.value)}</div></td></tr>`)
    : "";
  return brandMail({
    look: v.look,
    subject: `Your results: ${v.form}`.slice(0, 200),
    preheader: v.outcome?.title ?? (top ? `${top.label}: ${top.value}` : v.form),
    sender: v.sender,
    visual: big,
    title: v.outcome?.title ?? v.form,
    inner: (v.outcome?.text ? brandText([v.outcome.text], t) : "") + (rest.length ? `<div style="height:${v.outcome?.text ? 20 : 4}px;font-size:0;line-height:0">&nbsp;</div>${brandRows(rest, t)}` : ""),
    text: [...(v.outcome ? [v.outcome.title, v.outcome.text ?? "", ""] : []), ...v.lines.map((l) => `${l.label}: ${l.value}`), "", v.sender],
  });
}

/** "Save and finish later" (docs/form-kinds-plan.md step 3): the link that opens the form where they stopped. */
export function resumeEmail(v: { form: string; sender: string; link: string; look?: MailLook | null }): MailParts {
  const t = lookTokens(v.look);
  const lines = ["Everything you filled in is waiting, exactly as you left it. Open the link on any device and carry on from there."];
  const drawn = v.look?.form ? drawForm(v.look.form.body, v.form, t).draw : "";
  return brandMail({
    look: v.look,
    subject: `Your answers are saved: ${v.form}`.slice(0, 200),
    preheader: `Carry on with ${v.form} where you stopped.`,
    sender: v.sender,
    visual: drawn,
    title: "Your place is saved",
    inner: brandText(lines, t),
    button: { label: "Finish the form", url: v.link },
    after: "This link works for 30 days.",
    text: ["Your place is saved", "", ...lines, "", `Finish ${v.form}: ${v.link}`, "", "This link works for 30 days.", "", v.sender],
  });
}


/** The code that proves an email address is theirs: the code first, since they're waiting for it. */
export function codeEmail(v: { code: string; form: string; look?: MailLook | null }): MailParts {
  const form = v.form || "the form";
  const t = lookTokens(v.look);
  const lines = [`Type it into ${form} to confirm this address is yours. It works for 30 minutes.`];
  return brandMail({
    look: v.look,
    subject: `${v.code} is your code`,
    preheader: `For ${form}. It works for 30 minutes.`,
    sender: "",
    title: "Here's your code",
    visual: table(`<tr><td align="center" bgcolor="#f4f4ef" style="background:#f4f4ef;border-radius:14px;padding:26px 8px">${codeTiles(v.code)}</td></tr>`),
    inner: brandText(lines, t),
    after: "If you didn't ask for it, you can ignore this email.",
    text: [`Your code for ${form} is ${v.code}. It works for 30 minutes.`],
  });
}
