// Tia on a blog post (docs/blog-plan.md): the pure parts. She writes a post from notes in the brand's voice, and
// suggests changes as edits a person applies. Both calls share one system prompt (the rules, the brand's voice and the
// writing skills of every pass, src/lib/writing), so the prompt cache serves both.

import type { DocJson } from "../campaigns/shape.ts";
import { passText } from "../writing/passes.ts";
import type { WritingSkill } from "../writing/skillText.ts";
import { docText, slugify } from "./post.ts";
import type { Edit, Field } from "./edits.ts";

export { applyEdit, type Edit, type Field } from "./edits.ts";

export const NOTES_MAX = 8000;
export const ASK_MAX = 1000;
export const EDITS_MAX = 8;
const TAGS_MAX = 5;
const TITLE_MAX = 120;
const DESC_MAX = 300;
const BLOCKS_MAX = 80;

/** What Tia knows of the brand: its name, the voice line, the brief and the brand book's voice. */
export type Voice = {
  brand: string;
  line: string;
  brief: string;
  tone: string;
  words: string[];
  avoid: string[];
};

export function voiceText(v: Voice): string {
  const parts = [
    `Brand: ${v.brand || "the team"}`,
    v.line && `Voice: ${v.line}`,
    v.tone && `Tone: ${v.tone}`,
    v.words.length ? `Words and phrases they use: ${v.words.join("; ")}` : "",
    v.avoid.length ? `What they avoid: ${v.avoid.join("; ")}` : "",
    v.brief && `About them: ${v.brief}`,
  ];
  return parts.filter(Boolean).join("\n");
}

const RULES = `You are Tia, the writer in Claritia. You write blog posts for one company, in its voice, from the notes a person gives you.

Rules:
- Every claim comes from the notes or is common knowledge a reader would accept. Never invent numbers, customers, quotes, studies or results. Keep the notes' hedges ("usually", "most").
- Write like a person who knows the subject, for one reader. Plain words, sentences of mixed length, "you" for the reader.
- The notes' points become the post's sections, in their order unless another order reads better.
- No emoji, no hashtags, no headings in Title Case, no "In conclusion", no closing summary of the post.
- Apply the writing skills below as you write: they are how this team edits.`;

/** The system prompt both calls share. */
export function systemPrompt(
  v: Voice,
  set?: { off?: WritingSkill[]; on?: WritingSkill[] },
): string {
  return [
    RULES,
    `<voice>\n${voiceText(v)}\n</voice>`,
    `<skills>\n${passText("style", set)}\n\n${passText("claims", set)}\n\n${passText("polish", set)}\n</skills>`,
  ].join("\n\n");
}

// Writing a post ----------------------------------------------------------------------------------------------------

export const WRITE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "description", "tags", "blocks", "say"],
  properties: {
    title: {
      type: "string",
      description: "The post's title, sentence case, under 70 characters.",
    },
    description: {
      type: "string",
      description:
        "The meta description: 120 to 160 characters, what the reader gets.",
    },
    tags: {
      type: "array",
      items: { type: "string" },
      description: "Two or three short topic tags.",
    },
    blocks: {
      type: "array",
      description:
        "The post's body in order. h2 for each section, p for paragraphs, ul or ol with items for lists.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "text", "items"],
        properties: {
          type: {
            type: "string",
            enum: ["p", "h2", "h3", "ul", "ol", "quote"],
          },
          text: {
            type: "string",
            description: "The words, for p, h2, h3 and quote. Empty for lists.",
          },
          items: {
            type: "array",
            items: { type: "string" },
            description: "The list's items, for ul and ol. Empty otherwise.",
          },
        },
      },
    },
    say: {
      type: "string",
      description:
        "One or two sentences to the person: how the post is built and why. No praise.",
    },
  },
} as const;

export const writeMessage = (notes: string) =>
  `Write the post from these notes.\n\n<notes>\n${notes}\n</notes>`;

type Block = { type?: unknown; text?: unknown; items?: unknown };
const str = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const t = (s: string) => ({ type: "text", text: s });

/** The editor's JSON from Tia's blocks; empty blocks are left out. */
export function blocksToDoc(blocks: unknown): DocJson {
  const content: object[] = [];
  for (const b of (Array.isArray(blocks) ? blocks : []).slice(
    0,
    BLOCKS_MAX,
  ) as Block[]) {
    const text = str(b.text, 4000);
    const items = (Array.isArray(b.items) ? b.items : [])
      .map((i) => str(i, 1000))
      .filter(Boolean);
    if (b.type === "h2" || b.type === "h3") {
      if (text)
        content.push({
          type: "heading",
          attrs: { level: b.type === "h2" ? 2 : 3 },
          content: [t(text)],
        });
    } else if (b.type === "ul" || b.type === "ol") {
      if (items.length)
        content.push({
          type: b.type === "ul" ? "bulletList" : "orderedList",
          content: items.map((i) => ({
            type: "listItem",
            content: [{ type: "paragraph", content: [t(i)] }],
          })),
        });
    } else if (b.type === "quote") {
      if (text)
        content.push({
          type: "blockquote",
          content: [{ type: "paragraph", content: [t(text)] }],
        });
    } else if (text) content.push({ type: "paragraph", content: [t(text)] });
  }
  return { type: "doc", content };
}

export type Draft = {
  title: string;
  description: string;
  slug: string;
  tags: string[];
  body: DocJson;
  say: string;
};

/** Tia's post, checked: a title and at least one block, or null. */
export function readDraft(raw: unknown): Draft | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const title = str(o.title, TITLE_MAX);
  const body = blocksToDoc(o.blocks);
  if (!title || !body.content?.length) return null;
  const tags = [
    ...new Set(
      (Array.isArray(o.tags) ? o.tags : [])
        .map((x) => str(x, 40))
        .filter(Boolean),
    ),
  ].slice(0, TAGS_MAX);
  return {
    title,
    description: str(o.description, DESC_MAX),
    slug: slugify(title),
    tags,
    body,
    say: str(o.say, 600),
  };
}

// Changing a post ---------------------------------------------------------------------------------------------------

export const EDIT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["say", "edits"],
  properties: {
    say: {
      type: "string",
      description:
        "One or two sentences to the person: what you changed and why, or what you need.",
    },
    edits: {
      type: "array",
      description:
        "The changes, at most 8. Each find is copied exactly from the post and appears once in that field.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["field", "label", "find", "replace"],
        properties: {
          field: { type: "string", enum: ["title", "description", "body"] },
          label: {
            type: "string",
            description:
              "Two or three words: what part this is (Intro, Second section, Title).",
          },
          find: {
            type: "string",
            description:
              "The exact words to change, copied from the post, within one paragraph, heading or list item.",
          },
          replace: { type: "string", description: "The new words." },
        },
      },
    },
  },
} as const;

/** The post as Tia reads it: its fields, then its body a block a line. */
export function postText(p: {
  title: string;
  description: string;
  body: DocJson | null;
}): string {
  return `<title>${p.title}</title>\n<description>${p.description}</description>\n<body>\n${docText(p.body)}\n</body>`;
}

export const editMessage = (
  ask: string,
  p: { title: string; description: string; body: DocJson | null },
) => `${postText(p)}\n\nChange the post: ${ask}`;

/** Tia's edits, checked: each names a field, says what it is, and changes something. */
export function readEdits(raw: unknown): { say: string; edits: Edit[] } {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const edits = (Array.isArray(o.edits) ? o.edits : [])
    .map((e) =>
      e && typeof e === "object" ? (e as Record<string, unknown>) : {},
    )
    .map((e) => ({
      field: e.field as Field,
      label: str(e.label, 40),
      find: typeof e.find === "string" ? e.find : "",
      replace: typeof e.replace === "string" ? e.replace.trim() : "",
    }))
    .filter(
      (e) =>
        (e.field === "title" ||
          e.field === "description" ||
          e.field === "body") &&
        e.find.trim() &&
        e.find !== e.replace,
    )
    .slice(0, EDITS_MAX);
  return { say: str(o.say, 600), edits };
}
