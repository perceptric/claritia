// Tia for newsletters (docs/newsletter-v3-plan.md, Running cost): post ideas on Home (Haiku, once a day per
// newsletter), rewrite in the writer (Sonnet), a LinkedIn post on the live page (Haiku) and a note on Stats (Haiku).
// Every call goes through the step cache; these are the prompts and the readers of what comes back.

export const IDEAS_MODEL = "claude-haiku-5-5";
export const REWRITE_MODEL = "claude-sonnet-5-5";
export const LINKEDIN_MODEL = "claude-haiku-5-5";
export const NOTE_MODEL = "claude-haiku-5-5";

export type AiPost = { title: string; subtitle: string; at: string | null; sent: number; opened: number; views: number; likes: number; joined: number };
export type AiInput = { name: string; description: string | null; posts: AiPost[] };
export type Idea = { title: string; why: string };

const IDEA_COUNT = 3;
const TITLE_MAX = 120;
const WHY_MAX = 200;
const PERCENT = 100;

export const IDEAS_SYSTEM = `You suggest what a newsletter writer could write next. Answer with JSON only:
{"ideas":[{"title":"...","why":"..."}]} with exactly ${IDEA_COUNT} ideas. Each title is a post title in the writer's own
style, under 80 characters. Each "why" is one short sentence, plain words, saying what in the past posts points to it
(a post many opened, liked or that brought new readers). With no past posts, base ideas on the newsletter's name and
description. Never invent numbers.`;

/** The facts the model reads, short and in a fixed order so the same week's facts give the same cache key. */
export function ideasInput(x: AiInput): string {
  const posts = x.posts.map((p) => {
    const opened = p.sent ? `${Math.round((p.opened / p.sent) * PERCENT)}% opened` : "web only";
    return `- "${p.title}"${p.subtitle ? ` (${p.subtitle})` : ""}: ${opened}, ${p.views} views, ${p.likes} likes, ${p.joined} new readers`;
  });
  return [`Newsletter: ${x.name}`, x.description ? `About: ${x.description}` : "", ...posts].filter(Boolean).join("\n");
}

// Runs of white space, so "a \n\t b" becomes "a b"; leaves "a b" as it is.
const SPACES = /\s+/g;
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(SPACES, " ").trim().slice(0, max) : "");

/** The ideas in a model answer, or none when it isn't the JSON asked for. */
export function readIdeas(answer: string): Idea[] {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  try {
    const parsed = JSON.parse(answer.slice(start, end + 1)) as { ideas?: unknown };
    if (!Array.isArray(parsed.ideas)) return [];
    return parsed.ideas
      .map((i: { title?: unknown; why?: unknown }) => ({ title: clean(i?.title, TITLE_MAX), why: clean(i?.why, WHY_MAX) }))
      .filter((i) => i.title)
      .slice(0, IDEA_COUNT);
  } catch {
    return [];
  }
}

// Rewrite in the writer ------------------------------------------------------------------------------------------------

export type RewriteHow = "shorter" | "clearer" | "friendlier" | "fix" | "ask";
export const REWRITE_ASK: Record<Exclude<RewriteHow, "ask">, string> = {
  shorter: "Make it shorter. Keep every fact.",
  clearer: "Make it clearer and easier to read.",
  friendlier: "Make it warmer and more personal.",
  fix: "Fix spelling, grammar and punctuation only. Change nothing else.",
};
export const REWRITE_MAX = 4000;
export const NOTE_MAX = 300;

export const REWRITE_SYSTEM = `You edit one passage of a newsletter post for its writer. Keep the writer's voice, their
facts and their language. Answer with the new passage only: no quotes around it, no notes, no Markdown. Keep line
breaks between paragraphs as blank lines.`;

// A code fence or quotes the model wrapped its answer in: "```text" at the start matches; "Hello" doesn't.
// https://regex101.com/?regex=%5E%60%60%60%5Cw*%5Cn%3F%7C%5Cn%3F%60%60%60%24&testString=%60%60%60text%0AHi%0A%60%60%60
const FENCE = /^```\w*\n?|\n?```$/g;
// Straight or curly quotes around the whole answer: "\"Hi\"" matches; "Hi" doesn't.
// https://regex101.com/?regex=%5E%5B%22%E2%80%9C%5D(%5B%5Cs%5CS%5D*)%5B%22%E2%80%9D%5D%24&testString=%22Hi%22
const QUOTED = /^["“]([\s\S]*)["”]$/;

/** The passage in a model answer: fences and wrapping quotes off, trimmed, no longer than the limit. */
export function readRewrite(answer: string): string {
  const bare = answer.trim().replace(FENCE, "").trim();
  const m = QUOTED.exec(bare);
  return (m ? m[1]! : bare).trim().slice(0, REWRITE_MAX);
}

export const rewriteAsk = (how: RewriteHow, note: string) => (how === "ask" ? note.trim().slice(0, NOTE_MAX) : REWRITE_ASK[how]);

// A LinkedIn post on the live page ---------------------------------------------------------------------------------------

export const LINKEDIN_MAX = 3000;
const POST_TEXT_MAX = 6000;

export const LINKEDIN_SYSTEM = `You write a LinkedIn post that shares a newsletter post, in the writer's own voice.
Open with one line that makes people stop, give two or three short paragraphs with the post's best idea, and end with
the link on its own line. Plain text only: no Markdown, no hashtags unless the post uses them, at most one emoji.
Under 1,200 characters. Answer with the LinkedIn post only.`;

/** What the model reads: the post's title, subtitle, words and link, the words cut to a fixed length. */
export function linkedinInput(p: { title: string; subtitle: string; text: string; url: string }): string {
  const head = [`Title: ${p.title}`, p.subtitle ? `Subtitle: ${p.subtitle}` : "", `Link: ${p.url}`].filter(Boolean).join("\n");
  return `${head}\n\n${p.text.trim().slice(0, POST_TEXT_MAX)}`;
}

/** The LinkedIn post in a model answer, with the link added when the model left it out. */
export function readLinkedin(answer: string, url: string): string {
  const post = readRewrite(answer).slice(0, LINKEDIN_MAX);
  if (!post) return "";
  return post.includes(url) ? post : `${post}\n\n${url}`;
}

// The note on Stats ----------------------------------------------------------------------------------------------------

export type StatsFacts = {
  days: number;
  subscribers: number;
  joined: number;
  joined_prev: number;
  left: number;
  views: number;
  views_prev: number;
  sent: number;
  opened: number;
  sent_prev: number;
  opened_prev: number;
  posts: { subject: string; views: number; sent: number; opened: number; likes: number; joined: number }[];
  sources: { source: string; n: number }[];
};
const NOTE_POSTS = 10;
export const STATS_NOTE_MAX = 400;

export const NOTE_SYSTEM = `You read a newsletter's numbers for its writer and say what matters, in two short sentences:
the one change worth knowing and one thing to try next. Plain words, no Markdown, no greeting, no numbers that aren't
in the facts. If there's too little to say, answer with an empty line.`;

/** What the model reads: the period's numbers, the one before, the posts and where people came from, as JSON. */
export function statsNoteInput(s: StatsFacts): string {
  const posts = s.posts.slice(0, NOTE_POSTS).map((p) => ({ title: p.subject, views: p.views, sent: p.sent, opened: p.opened, likes: p.likes, new_subscribers: p.joined }));
  return JSON.stringify({
    period_days: s.days,
    subscribers: s.subscribers,
    new_subscribers: s.joined,
    new_subscribers_before: s.joined_prev,
    unsubscribed: s.left,
    post_views: s.views,
    post_views_before: s.views_prev,
    emails_sent: s.sent,
    emails_opened: s.opened,
    emails_sent_before: s.sent_prev,
    emails_opened_before: s.opened_prev,
    posts,
    sources: s.sources,
  });
}

/** The note in a model answer: plain text, cut to a fixed length; "" when the model had nothing to say. */
export const readStatsNote = (answer: string) => readRewrite(answer).replace(/\s+/g, " ").trim().slice(0, STATS_NOTE_MAX);
