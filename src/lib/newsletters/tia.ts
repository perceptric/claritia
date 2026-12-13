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
