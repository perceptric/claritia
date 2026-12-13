// The confirm email for double opt-in (docs/newsletter-v2-plan.md W2.2): one button, no tracking. The owner can change
// its subject and words in Settings › Signup; blank lines start new paragraphs. Safe for screens: Settings shows it.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MAX_SUBJECT = 200;
const LOGO = 40;

export const confirmSubjectDefault = (name: string) => `Confirm your subscription to ${name}`;
export const confirmTextDefault = (name: string) => `Click below to get ${name} by email.\n\nIf you didn't sign up, ignore this email.`;

export type ConfirmWords = { subject?: string | null; text?: string | null; logo_url?: string | null; button?: string };

/** The email, with {{name}} in the owner's words filled with the newsletter's name. */
export function confirmEmail(name: string, url: string, words: ConfirmWords = {}): { subject: string; html: string; text: string } {
  const fill = (s: string) => s.split("{{name}}").join(name);
  const button = words.button ?? "Confirm";
  const subject = fill(words.subject?.trim() || confirmSubjectDefault(name)).slice(0, MAX_SUBJECT);
  const body = fill(words.text?.trim() || confirmTextDefault(name));
  const paragraphs = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const logo = words.logo_url ? `<img src="${esc(words.logo_url)}" alt="" width="${LOGO}" height="${LOGO}" style="display:block;width:${LOGO}px;height:${LOGO}px;border-radius:8px;margin:0 0 20px">` : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f7f7f5"><div style="max-width:520px;margin:0 auto;padding:40px 20px;font:15px/1.55 -apple-system,Segoe UI,Arial,sans-serif;color:#0a0a0a">${logo}<p style="margin:0 0 12px;font-size:20px;font-weight:600">${esc(name)}</p>${paragraphs.map((p) => `<p style="margin:0 0 16px;color:#4b4b4b">${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}<a href="${esc(url)}" style="display:inline-block;margin-top:8px;background:#0a0a0a;color:#ffffff;text-decoration:none;font-weight:500;padding:12px 22px;border-radius:999px">${esc(button)}</a></div></body></html>`;
  const text = `${paragraphs.join("\n\n")}\n\n${button}: ${url}`;
  return { subject, html, text };
}

/** The one-time sign-in link a reader asks for on a newsletter's pages (docs/newsletter-v3-plan.md). */
export const signinEmail = (name: string, url: string, logo_url: string | null) =>
  confirmEmail(name, url, { subject: `Sign in to ${name}`, text: "Click below to sign in. The link works once, for 15 minutes.\n\nIf you didn't ask for it, ignore this email.", logo_url, button: "Sign in" });
