// Tia's skills (docs/tia-skills-plan.md): playbooks in the Agent Skills format, the same as Omniscient's and Claude's.
// A skill is a few text files led by SKILL.md, whose top holds name, description, speed, result and tools. This file
// reads and writes that format, ranks skills for the / menu, and writes the parts of Tia's prompt that carry them.
// It's plain code with no server or browser parts, so the app, the server and the tests share it.

export type Speed = "quick" | "deep";
export type Scope = "system" | "workspace" | "personal";
export type SkillGroup =
  | "leads"
  | "email"
  | "campaigns"
  | "writing"
  | "results"
  | "helpers";
export type SuiteNeed = "capybaroar" | "arrowsterr";

export const GROUPS: { key: SkillGroup; label: string }[] = [
  { key: "leads", label: "Get leads" },
  { key: "email", label: "Email" },
  { key: "campaigns", label: "Campaigns and social" },
  { key: "writing", label: "Blog and writing" },
  { key: "results", label: "Results" },
  { key: "helpers", label: "Helpers" },
];
export const groupLabel = (g: SkillGroup | "own") =>
  GROUPS.find((x) => x.key === g)?.label ?? "Yours";

/** A skill as the app and the server see it. */
export type Skill = {
  /** "system:<slug>" for Claritia's, the row's id for a team's own. */
  key: string;
  scope: Scope;
  slug: string;
  title: string;
  description: string;
  speed: Speed;
  result: string;
  tools: string[];
  group: SkillGroup | "own";
  /** False: shown with Soon, can't be picked. */
  ready: boolean;
  /** Off until this app is connected. */
  needs?: SuiteNeed;
  /** What a card puts in the box when it's clicked, ready to finish. */
  starter: string;
  /** "SKILL.md" first, then the files its steps name. */
  files: Record<string, string>;
};
/** A skill without its files: what lists and menus need. */
export type SkillMeta = Omit<Skill, "files"> & { fileNames: string[] };

export const MAX_FILES = 12;
export const MAX_FILE_CHARS = 40_000;
export const MAX_DESCRIPTION = 1000;
export const MAX_NAME = 64;
export const MAX_RESULT = 40;
/** The most skills the prompt lists for Tia to pick from. */
export const MAX_CATALOG = 40;
export const SKILL_FILE = "SKILL.md";

export type Header = {
  name: string;
  description: string;
  speed: Speed;
  result: string;
  tools: string[];
};
export type Parsed = Header & { title: string; body: string };

const one = (v: string) => v.replace(/\s+/g, " ").trim();
const slugOk = (s: string) =>
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length <= MAX_NAME;

/** The title a skill shows: its first "# " line, else its name with dashes as spaces. */
export function titleOf(body: string, name: string): string {
  const h = body.match(/^#\s+(.+)$/m);
  if (h) return one(h[1]!);
  const t = name.replace(/-/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Reads a SKILL.md. Throws a plain sentence naming what's wrong. */
export function parseSkill(md: string): Parsed {
  const m = md
    .replace(/\r\n/g, "\n")
    .match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m)
    throw new Error("Start SKILL.md with its header between two --- lines.");
  const fields = new Map<string, string>();
  for (const line of m[1]!.split("\n")) {
    const at = line.indexOf(":");
    if (at <= 0) continue;
    fields.set(
      line.slice(0, at).trim().toLowerCase(),
      line.slice(at + 1).trim(),
    );
  }
  const name = (fields.get("name") ?? "").toLowerCase();
  const description = one(fields.get("description") ?? "");
  if (!name) throw new Error("Give the skill a name in its header.");
  if (!slugOk(name))
    throw new Error(
      "A skill's name uses lowercase letters, numbers and dashes, up to 64.",
    );
  if (!description)
    throw new Error("Give the skill a description in its header.");
  if (description.length > MAX_DESCRIPTION)
    throw new Error(
      `Keep the description under ${MAX_DESCRIPTION} characters.`,
    );
  const speed: Speed = fields.get("speed") === "deep" ? "deep" : "quick";
  const result =
    one(fields.get("result") ?? "").slice(0, MAX_RESULT) || "Answer";
  const tools = (fields.get("tools") ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter((t) => /^[a-z_]{2,40}$/.test(t));
  const body = m[2]!.trim();
  return {
    name,
    description,
    speed,
    result,
    tools,
    title: titleOf(body, name),
    body,
  };
}

/** Writes a SKILL.md from its parts. `parseSkill(buildSkillMd(x))` gives x back. */
export function buildSkillMd(h: Header, body: string): string {
  return [
    "---",
    `name: ${h.name}`,
    `description: ${one(h.description)}`,
    `speed: ${h.speed}`,
    `result: ${one(h.result)}`,
    `tools: ${h.tools.join(", ")}`,
    "---",
    body.trim(),
    "",
  ].join("\n");
}

/** The checks a skill's files must pass before they're saved. Empty when they pass. */
export function checkFiles(files: Record<string, string>): string[] {
  const out: string[] = [];
  const names = Object.keys(files);
  if (!files[SKILL_FILE]) out.push("A skill needs its SKILL.md.");
  if (names.length > MAX_FILES)
    out.push(`A skill has at most ${MAX_FILES} files.`);
  for (const n of names) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/.test(n))
      out.push(`Rename ${n}: letters, numbers, dots and dashes only.`);
    if ((files[n] ?? "").length > MAX_FILE_CHARS)
      out.push(
        `${n} is over ${MAX_FILE_CHARS.toLocaleString("en")} characters.`,
      );
  }
  if (files[SKILL_FILE])
    try {
      parseSkill(files[SKILL_FILE]);
    } catch (e) {
      out.push((e as Error).message);
    }
  return out;
}

export const metaOf = (s: Skill): SkillMeta => {
  const { files, ...rest } = s;
  return { ...rest, fileNames: Object.keys(files) };
};

/** Whether a skill can be used now: ready, and its app connected when it needs one. */
export const usable = (
  s: Pick<Skill, "ready" | "needs">,
  connected: readonly string[],
) => s.ready && (!s.needs || connected.includes(s.needs));

const words = (q: string) =>
  q
    .toLowerCase()
    .split(/[\s/]+/)
    .filter(Boolean);

/**
 * The / menu's order for what's typed: the title starts with it, then a word in the title starts with it, then the
 * description has every word. Ties: a team's own skills first, then the groups' order. Nothing typed: all, in that order.
 */
export function matchSkills<
  T extends Pick<SkillMeta, "title" | "description" | "scope" | "group">,
>(skills: T[], q: string): T[] {
  const w = words(q);
  const own = (s: T) => (s.scope === "system" ? 1 : 0);
  const groupAt = (s: T) => {
    const i = GROUPS.findIndex((g) => g.key === s.group);
    return i < 0 ? -1 : i;
  };
  const rank = (s: T): number => {
    if (!w.length) return 0;
    const title = s.title.toLowerCase();
    const phrase = w.join(" ");
    if (title.startsWith(phrase)) return 0;
    const tw = title.split(/\s+/);
    if (w.every((x) => tw.some((t) => t.startsWith(x)))) return 1;
    const hay = `${title} ${s.description.toLowerCase()}`;
    if (w.every((x) => hay.includes(x))) return 2;
    return 9;
  };
  return skills
    .map((s, i) => ({ s, i, r: rank(s) }))
    .filter((x) => x.r < 9)
    .sort(
      (a, b) =>
        a.r - b.r ||
        own(a.s) - own(b.s) ||
        groupAt(a.s) - groupAt(b.s) ||
        a.i - b.i,
    )
    .map((x) => x.s);
}

/** The catalog in Tia's prompt: up to 40 usable skills, a team's own first, one line each. */
export function catalogText(
  skills: Pick<
    Skill,
    "key" | "title" | "description" | "scope" | "ready" | "needs" | "group"
  >[],
  connected: readonly string[],
): string {
  const list = skills.filter((s) => usable(s, connected));
  const ordered = [
    ...list.filter((s) => s.scope === "personal"),
    ...list.filter((s) => s.scope === "workspace"),
    ...list.filter((s) => s.scope === "system"),
  ].slice(0, MAX_CATALOG);
  if (!ordered.length) return "";
  return [
    "Your skills, as key | title | what it's for. Load one with use_skill when the question asks for the job it describes; don't load one for a quick lookup. At most one skill a question. If the person picked a skill, follow it and don't load another.",
    ...ordered.map(
      (s) => `${s.key} | ${s.title} | ${one(s.description).slice(0, 300)}`,
    ),
  ].join("\n");
}

/** The picked skill, last in Tia's prompt so the parts before it stay cached. */
export function skillPrompt(s: Pick<Skill, "title" | "files">): string {
  const extra = Object.keys(s.files).filter((n) => n !== SKILL_FILE);
  return [
    `The person picked the skill "${s.title}". Follow its steps and rules. Where a step needs a tool you don't have, say what you'd need and carry on with the rest.`,
    `<skill>\n${s.files[SKILL_FILE] ?? ""}\n</skill>`,
    extra.length
      ? `<skill_files>${extra.join(", ")} (read one with use_skill and file)</skill_files>`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** A short hash of a skill's text, so a changed skill never replays an answer made with the old one. */
export function skillHash(files: Record<string, string>): string {
  let h = 2166136261;
  for (const [n, t] of Object.entries(files).sort(([a], [b]) =>
    a.localeCompare(b),
  ))
    for (const c of `${n}\n${t}\n`) {
      h ^= c.charCodeAt(0);
      h = Math.imul(h, 16777619);
    }
  return (h >>> 0).toString(36);
}

/** A Deep skill moves Haiku up to Sonnet for its turn. It never moves a question down. */
export const DEEP_FLOOR = "claude-sonnet-5-5";
export function modelFor(picked: string, speed: Speed | null): string {
  if (speed === "deep" && picked.includes("haiku")) return DEEP_FLOOR;
  return picked;
}
