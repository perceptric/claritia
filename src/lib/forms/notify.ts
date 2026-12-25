// What a form sends after a submission (docs/forms-plan.md Part 6): the email to the team and the thank-you to the
// person who sent it (from the routed rep or the team), which are steps of the form's own workflow (234,
// docs/forms-guided.md), and a Slack post in the Routing channel. Also how long the form keeps its submissions. Settings
// are cleaned here; the emails are built here and sent by the worker (worker-intel/jobs/forms.ts). A form keeps the
// `notify` and `reply` it had before 234: only its Slack post is still read. Runs in the browser and on the server.

export type Notify = { on: boolean; to: string[]; subject: string; answers: boolean; slack: boolean };
export type Reply = { on: boolean; from: "owner" | "team"; subject: string; body: string; workOnly: boolean };
/** days: null keeps them forever. Contacts a submission made always stay. */
export type Keep = { days: number | null };

export const KEEP_DAYS = [30, 365, 1095] as const;
export const MERGE_TAGS = ["first_name", "name", "email", "company", "form"] as const;

export const DEFAULT_NOTIFY: Notify = { on: false, to: [], subject: "New submission: {{form}} from {{name}}", answers: true, slack: false };
export const DEFAULT_REPLY: Reply = {
  on: false,
  from: "owner",
  subject: "Thanks, {{first_name|there}}",
  body: "Hi {{first_name|there}},\n\nThanks for reaching out. We'll get back to you within one working day.",
  workOnly: true,
};
/** A new thank-you email's words; the ones a new form's workflow starts with are the same (form_flow_body, 234). */
export const THANKS: Omit<Reply, "on"> = {
  from: "team",
  subject: "Thank you for contacting us",
  body: "Hi {{first_name|there}},\n\nThank you for writing to us. We read every answer and will get back to you soon.",
  workOnly: false,
};
export const DEFAULT_KEEP: Keep = { days: null };

const EMAIL = /^[^\s@<>()",;:]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : "");

/** Up to 10 addresses, lower case, each once. */
export const cleanTo = (raw: unknown): string[] => [...new Set((Array.isArray(raw) ? raw : []).map((x) => str(x, 320).toLowerCase()).filter((x) => EMAIL.test(x)))].slice(0, 10);

export function cleanNotify(raw: unknown): Notify | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  return { on: r.on === true, to: cleanTo(r.to), subject: str(r.subject, 200) || DEFAULT_NOTIFY.subject, answers: r.answers !== false, slack: r.slack === true };
}

export function cleanReply(raw: unknown): Reply | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  return {
    on: r.on === true,
    from: r.from === "team" ? "team" : "owner",
    subject: str(r.subject, 200) || DEFAULT_REPLY.subject,
    body: str(r.body, 5000),
    workOnly: r.workOnly !== false,
  };
}

export function cleanKeep(raw: unknown): Keep | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const days = (KEEP_DAYS as readonly number[]).includes(Number(r.days)) ? Number(r.days) : null;
  return { days };
}

/** Sites a form takes submissions from, as bare host names ("acme.com"); subdomains count. */
export function cleanSites(raw: unknown): string[] {
  const out = new Set<string>();
  for (const x of Array.isArray(raw) ? raw : []) {
    const s = str(x, 200)
      .toLowerCase()
      .replace(/^[a-z]+:\/\//, "")
      .replace(/[/?#].*$/, "")
      .replace(/:\d+$/, "")
      .replace(/^www\./, "");
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) || s === "localhost") out.add(s);
  }
  return [...out].slice(0, 20);
}

/** Whether a page's address is on one of the sites (or there's no list). A missing origin counts as off the list. */
export function siteAllowed(sites: string[] | undefined, origin: string | null | undefined): boolean {
  if (!sites?.length) return true;
  let host = "";
  try {
    host = new URL(origin ?? "").hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  return sites.some((s) => host === s || host.endsWith(`.${s}`));
}

export type MergeValues = { first_name?: string | null; name?: string | null; email?: string | null; company?: string | null; form?: string | null };

/** Fills {{tag}} and {{tag|fallback}}; an unknown tag is left out. */
export function merge(text: string, v: MergeValues): string {
  return text.replace(/\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/g, (_, tag: string, fallback?: string) => {
    const val = (v as Record<string, string | null | undefined>)[tag];
    return val && String(val).trim() ? String(val).trim() : (fallback ?? "").trim();
  });
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const FONT = "font-family:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif";

export function page(inner: string, preheader: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;${FONT}"><span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e7e7e9;border-radius:10px"><tr><td style="padding:28px 28px 24px;color:#0a0a0a;font-size:15px;line-height:1.55">${inner}</td></tr></table></td></tr></table></body></html>`;
}

export type AlertView = { form: string; lead: MergeValues; answers: { label: string; value: string }[]; showAnswers: boolean; subject: string; link: string; owner?: string | null };
export type MailParts = { subject: string; html: string; text: string };

/** The team's email for one submission. */
export function alertEmail(v: AlertView): MailParts {
  const subject = merge(v.subject, { ...v.lead, form: v.form }).slice(0, 200) || `New submission: ${v.form}`;
  const who = v.lead.name || v.lead.email || "Someone";
  const rows = v.showAnswers ? v.answers.filter((a) => a.value) : [];
  const table = rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0 20px;border-top:1px solid #e7e7e9">${rows.map((a) => `<tr><td style="padding:10px 0;border-bottom:1px solid #e7e7e9;color:#71717a;font-size:13px;width:40%;vertical-align:top">${esc(a.label)}</td><td style="padding:10px 0 10px 12px;border-bottom:1px solid #e7e7e9;font-size:14px;vertical-align:top">${esc(a.value).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>`
    : "";
  const html = page(
    `<p style="margin:0 0 4px;font-family:'Geist Mono',ui-monospace,monospace;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#71717a">${esc(v.form)}</p><h1 style="margin:0;font-size:22px;line-height:1.2;letter-spacing:-.02em">${esc(who)}</h1>${v.owner ? `<p style="margin:4px 0 0;color:#71717a;font-size:14px">Routed to ${esc(v.owner)}</p>` : ""}${table}<a href="${esc(v.link)}" style="display:inline-block;margin-top:${rows.length ? 0 : 20}px;background:#0a0a0a;color:#ffffff;text-decoration:none;font-weight:500;font-size:14px;padding:11px 20px;border-radius:999px">Open submission</a>`,
    `${who} submitted ${v.form}`,
  );
  const text = [`${who} submitted ${v.form}.`, v.owner ? `Routed to ${v.owner}.` : "", "", ...rows.map((a) => `${a.label}: ${a.value}`), "", `Open: ${v.link}`].filter((l, i, a) => l || a[i - 1]).join("\n");
  return { subject, html, text };
}

export type ContactAlertView = { title: string; workflow: string; name: string; email: string | null; company: string | null; link: string | null };

/** A workflow's alert to a teammate about someone who didn't come from a form (docs/b2b-workflows.md). */
export function contactAlert(v: ContactAlertView): MailParts {
  const who = v.company ? `${v.name} at ${v.company}` : v.name;
  const html = page(
    `<p style="margin:0 0 4px;font-family:'Geist Mono',ui-monospace,monospace;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#71717a">${esc(v.workflow)}</p><h1 style="margin:0;font-size:22px;line-height:1.2;letter-spacing:-.02em">${esc(v.title)}</h1><p style="margin:12px 0 0;font-size:15px">${esc(who)}</p>${v.email && v.email !== v.name ? `<p style="margin:2px 0 0;color:#71717a;font-size:14px">${esc(v.email)}</p>` : ""}${v.link ? `<a href="${esc(v.link)}" style="display:inline-block;margin-top:20px;background:#0a0a0a;color:#ffffff;text-decoration:none;font-weight:500;font-size:14px;padding:11px 20px;border-radius:999px">Open contact</a>` : ""}`,
    who,
  );
  const text = [v.title, "", who, ...(v.email && v.email !== v.name ? [v.email] : []), ...(v.link ? ["", `Open: ${v.link}`] : [])].join("\n");
  return { subject: `${v.title.replace(/\s+/g, " ")}: ${v.name}`.slice(0, 200), html, text };
}

export type ReplyView = { reply: Reply; lead: MergeValues; form: string; sender: string };

/** The auto-reply to the person who sent the form. */
export function replyEmail(v: ReplyView): MailParts {
  const vals = { ...v.lead, form: v.form };
  const subject = merge(v.reply.subject, vals).slice(0, 200) || "Thanks";
  const body = merge(v.reply.body, vals);
  const paras = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const html = page(
    `${paras.map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}<p style="margin:8px 0 0;color:#71717a">${esc(v.sender)}</p>`,
    paras[0]?.slice(0, 120) ?? subject,
  );
  const text = [...paras, "", v.sender].join("\n\n").replace(/\n{3,}/g, "\n\n");
  return { subject, html, text };
}

/** Whether the auto-reply goes to this lead: a valid address, and a work address when the form says so. */
export function replyGoes(reply: Reply | undefined, email: string | null | undefined, emailClass: string | null | undefined): boolean {
  if (!reply?.on || !reply.body.trim() || !email || !EMAIL.test(email)) return false;
  return !reply.workOnly || (emailClass !== "free" && emailClass !== "disposable");
}

export type ResultsView = { form: string; sender: string; outcome?: { title: string; text?: string } | null; lines: { label: string; value: string }[] };

/** "Email my results": the outcome and the numbers the visitor saw, as the server saved them. */
export function resultsEmail(v: ResultsView): MailParts {
  const subject = `Your results: ${v.form}`.slice(0, 200);
  const rows = v.lines.map((l) => `<tr><td style="padding:8px 0;color:#52525b">${esc(l.label)}</td><td style="padding:8px 0;text-align:right;font-weight:600">${esc(l.value)}</td></tr>`).join("");
  const html = page(
    `${v.outcome ? `<p style="margin:0 0 6px;font-size:18px;font-weight:600">${esc(v.outcome.title)}</p>${v.outcome.text ? `<p style="margin:0 0 14px">${esc(v.outcome.text)}</p>` : ""}` : ""}${rows ? `<table style="width:100%;border-collapse:collapse;margin:0 0 14px">${rows}</table>` : ""}<p style="margin:8px 0 0;color:#71717a">${esc(v.sender)}</p>`,
    v.outcome?.title ?? subject,
  );
  const text = [...(v.outcome ? [v.outcome.title, v.outcome.text ?? ""] : []), ...v.lines.map((l) => `${l.label}: ${l.value}`), "", v.sender].filter((x, i, a) => x || a[i - 1]).join("\n");
  return { subject, html, text };
}

/** "Save and finish later" (docs/form-kinds-plan.md step 3): the link that opens the form where they stopped. */
export function resumeEmail(v: { form: string; sender: string; link: string }): MailParts {
  const subject = `Finish ${v.form}`.slice(0, 200);
  const html = page(
    `<p style="margin:0 0 6px;font-size:18px;font-weight:600">Select up where you left off</p><p style="margin:0 0 18px">Your answers to ${esc(v.form)} are saved for 30 days.</p><p style="margin:0 0 18px"><a href="${esc(v.link)}" style="display:inline-block;background:#0a0a0a;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:99px;font-weight:600">Finish the form</a></p><p style="margin:8px 0 0;color:#71717a">${esc(v.sender)}</p>`,
    "Your answers have been saved",
  );
  const text = `Your answers to ${v.form} are saved for 30 days. Finish the form: ${v.link} ${v.sender}`;
  return { subject, html, text };
}
