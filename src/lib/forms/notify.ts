// What a form sends after a submission (docs/forms-plan.md Part 6): the email to the team and the thank-you to the
// person who sent it (from the routed rep or the team), which are steps of the form's own workflow (234,
// docs/forms-guided.md), and a Slack post in the Routing channel. Also how long the form keeps its submissions. Settings
// are cleaned here; the emails are built in mails.ts and sent by the worker (worker-intel/jobs/forms.ts). A form keeps the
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

export type MailParts = { subject: string; html: string; text: string };

/** Whether the auto-reply goes to this lead: a valid address, and a work address when the form says so. */
export function replyGoes(reply: Reply | undefined, email: string | null | undefined, emailClass: string | null | undefined): boolean {
  if (!reply?.on || !reply.body.trim() || !email || !EMAIL.test(email)) return false;
  return !reply.workOnly || (emailClass !== "free" && emailClass !== "disposable");
}
