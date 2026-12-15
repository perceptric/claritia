// Subject ideas in the writer (docs/transactional-newsletter-v4-plan.md K1): the sparkle beside a post's title asks
// Claude Haiku, through the step cache, for 5 titles from the post's words. Picking one fills the title; "Make A/B
// test" hands 2 to 5 of them to the post's A/B test row (K4) through `onAbTest` on the writer. The prompt and the
// reader of the answer live here; the route is src/app/api/newsletters/subjects.

export const SUBJECTS_MODEL = "claude-haiku-5-5";
export const SUBJECT_COUNT = 5;
export const AB_MIN = 2;
export const AB_MAX = 5;

const TITLE_MAX = 120;
const INPUT_MAX = 6000;

export const SUBJECTS_SYSTEM = `You write email subject lines for a newsletter post. Answer with JSON only:
{"titles":["...","..."]} with exactly ${SUBJECT_COUNT} titles. Each is under 70 characters, in the writer's own voice,
true to the post, and different from the others in angle (a question, a number, a plain promise, a curious line, a
short one). No emoji, no clickbait, no ALL CAPS, no quotes around them.`;

// Runs of white space: "a \n\t b" matches the middle; "ab" has none. https://regex101.com/?regex=%5Cs%2B&testString=a%20%0A%09%20b
const SPACES = /\s+/g;
// Quote marks around a title: '"Hi"' matches both ends; "Hi" doesn't. https://regex101.com/?regex=%5E%5B%22%E2%80%9C%27%5D%7C%5B%22%E2%80%9D%27%5D%24&testString=%22Hi%22
const QUOTES = /^["“']|["”']$/g;

/** What the model reads: the newsletter's name, the current title and the post's words, short. */
export function subjectsInput(x: { newsletter: string; title: string; words: string }): string {
  const words = x.words.replace(SPACES, " ").trim().slice(0, INPUT_MAX);
  return [`Newsletter: ${x.newsletter}`, x.title ? `Current title: ${x.title}` : "", `Post: ${words}`].filter(Boolean).join("\n");
}

const clean = (v: unknown) => (typeof v === "string" ? v.replace(SPACES, " ").replace(QUOTES, "").trim().slice(0, TITLE_MAX) : "");

/** The titles in a model answer (no blanks, no repeats, at most 5), or none when it isn't the JSON asked for. */
export function readSubjects(answer: string): string[] {
  const start = answer.indexOf("{");
  const end = answer.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  try {
    const parsed = JSON.parse(answer.slice(start, end + 1)) as { titles?: unknown };
    const titles = (Array.isArray(parsed.titles) ? parsed.titles : []).map(clean).filter(Boolean);
    return [...new Set(titles)].slice(0, SUBJECT_COUNT);
  } catch {
    return [];
  }
}

/** The picked titles an A/B test can take: 2 to 5 distinct ones, or null. */
export function abTitles(picked: string[]): string[] | null {
  const list = [...new Set(picked.map(clean).filter(Boolean))];
  return list.length >= AB_MIN && list.length <= AB_MAX ? list : null;
}
