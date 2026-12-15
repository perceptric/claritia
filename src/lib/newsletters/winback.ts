// Win them back (docs/transactional-newsletter-v4-plan.md K7): a ready-made workflow for a newsletter's cold readers.
// It starts when a reader joins the newsletter's win-back list (newsletter_winback_start, 201), sends one email, waits
// up to 7 days for a click (a click ends it), then sends a second. Tia writes both emails in the newsletter's voice
// (Sonnet, through the step cache, /api/newsletters/winback); with no answer, plain ones are used. Readers who still
// don't open are unsubscribed by the daily check 21 days after they started.

import { emptyEmail, newStepId, type Body, type EmailBody } from "../workflows/types.ts";
import type { AiInput } from "./tia.ts";

export const WINBACK_MODEL = "claude-sonnet-5-5";
export const WINBACK_WAIT_DAYS = 7;
const REENTRY_DAYS = 90;
const SUBJECT_MAX = 120;
const PREHEADER_MAX = 160;
const PARAGRAPH_MAX = 600;
const PARAGRAPHS_MAX = 5;
const CTA_MAX = 40;
const POSTS_SHOWN = 5;
const EMAILS = 2;

export type WinbackEmail = { subject: string; preheader: string; paragraphs: string[]; cta_label: string };

export const WINBACK_SYSTEM = `You write two short emails for a newsletter's readers who haven't opened it in months.
Write in the newsletter's own voice, from its name, description and recent post titles. Plain words, warm, no guilt,
no pressure. Email 1 reminds them what they signed up for and points to one recent post. Email 2, a week later, asks
if they still want it and says that a click on the button keeps them subscribed. Never invent facts or numbers.
Answer with JSON only: {"emails":[{"subject":"...","preheader":"...","paragraphs":["..."],"cta_label":"..."},{...}]}.
Each email has 2 to 4 short paragraphs. Start the first paragraph with "Hi {{first_name|there}},".`;

/** What Tia reads: the name, the description and the last few post titles, in a fixed order for the cache key. */
export function winbackInput(x: AiInput): string {
  const posts = x.posts.slice(0, POSTS_SHOWN).map((p) => `- ${p.title}`);
  return [`Newsletter: ${x.name}`, x.description ? `About: ${x.description}` : "", posts.length ? "Recent posts:" : "", ...posts].filter(Boolean).join("\n");
}

// Runs of white space, so "a \n\t b" becomes "a b"; leaves "a b" as it is.
// https://regex101.com/?flavor=javascript&regex=%5Cs%2B&flags=g&testString=a%20%0A%09%20b
const SPACES = /\s+/g;
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(SPACES, " ").trim().slice(0, max) : "");

/** Plain emails, used when Tia gives no answer. */
export function plainWinback(name: string): WinbackEmail[] {
  return [
    {
      subject: `Still want ${name}?`,
      preheader: "Here's what you've missed.",
      paragraphs: ["Hi {{first_name|there}},", `It's been a while since you opened ${name}. We've kept writing, and we'd love to have you back.`, "Here's where to catch up."],
      cta_label: "Read the latest",
    },
    {
      subject: `Should we keep sending ${name}?`,
      preheader: "One click keeps you on the list.",
      paragraphs: ["Hi {{first_name|there}},", "We don't want to fill your inbox with email you don't read.", "If you'd like to keep getting it, click below. If not, we'll stop sending it soon."],
      cta_label: "Keep me subscribed",
    },
  ];
}

const readEmail = (e: Record<string, unknown>): WinbackEmail => ({
  subject: clean(e.subject, SUBJECT_MAX),
  preheader: clean(e.preheader, PREHEADER_MAX),
  paragraphs: (Array.isArray(e.paragraphs) ? e.paragraphs : []).map((p) => clean(p, PARAGRAPH_MAX)).filter(Boolean).slice(0, PARAGRAPHS_MAX),
  cta_label: clean(e.cta_label, CTA_MAX),
});

/** The two emails in a model answer, or null when it isn't the JSON asked for. */
export function readWinback(answer: string): WinbackEmail[] | null {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(answer.slice(start, end + 1)) as { emails?: unknown };
    if (!Array.isArray(parsed.emails) || parsed.emails.length < EMAILS) return null;
    const emails = parsed.emails.slice(0, EMAILS).map((e) => readEmail((e ?? {}) as Record<string, unknown>));
    return emails.every((e) => e.subject && e.paragraphs.length) ? emails : null;
  } catch {
    return null;
  }
}

const body = (e: WinbackEmail, url: string): EmailBody => ({ ...emptyEmail(), subject: e.subject, preheader: e.preheader, paragraphs: e.paragraphs, cta_label: e.cta_label || "Read it", cta_url: url });

/** The workflow: on the win-back list, email 1; a click within 7 days ends it, else email 2. */
export function winbackBody(listId: string, emails: WinbackEmail[], url: string): Body {
  const [first, second] = emails;
  const mail = (e: WinbackEmail) => ({ id: newStepId(), kind: "email" as const, from: "team" as const, approved: false, email: body(e, url) });
  return {
    trigger: { kind: "list", lists: [listId] },
    goals: [],
    entry: { mode: "repeat", gapDays: REENTRY_DAYS },
    steps: [
      mail(first!),
      { id: newStepId(), kind: "wait_until", event: "email.clicked", days: WINBACK_WAIT_DAYS, yes: [{ id: newStepId(), kind: "exit" }], no: [mail(second!)] },
    ],
  };
}
