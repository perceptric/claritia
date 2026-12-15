// Tia on landing pages (docs/conversion-layout-plan.md Part 5): New page writes a first version from one line about
// what the page is for, and the Ask Tia bar under the page changes it from plain words. Both are one Claude Sonnet call
// with structured output (src/app/api/pages/tia/route.ts, through the step cache). This file holds the prompt, the
// answer's shape, and readAnswer, which turns Tia's answer into a clean page: ids, pictures, forms and meetings that
// Tia didn't change are kept, and a form or meeting Tia names must be one of the team's own.

import { CHAT_MODEL } from "../ai/chatModel.ts";
import { ABOUT_MAX, ASK_MAX, BLOCK_KINDS, readDoc, type Block, type BlockType, type PageDoc } from "./blocks.ts";

export { ABOUT_MAX, ASK_MAX };
export const PAGE_MODEL = CHAT_MODEL;
/** Forms and meetings Tia may pick from. */
const PICK_MAX = 50;
const NAME_MAX = 80;
const PAGE_NAME_MAX = 120;
const SAY_MAX = 300;

export type Choice = { id: string; name: string };
export type TiaContext = { team: string; forms: Choice[]; meetings: Choice[] };

const text = { type: "string" };
const blockSchema = (type: BlockType, props: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: ["id", "type", ...Object.keys(props)],
  properties: {
    id: { type: "string", description: "The block's id when it's already on the page; empty for a new block." },
    type: { type: "string", enum: [type] },
    ...props,
  },
});

const BLOCK_SCHEMAS = [
  blockSchema("hero", { heading: text, line: text, button: { type: "string", description: "The button's words." }, link: text }),
  blockSchema("text", { heading: text, body: text }),
  blockSchema("picture", { alt: { type: "string", description: "What the picture shows." }, caption: text }),
  blockSchema("points", {
    heading: text,
    points: {
      type: "array",
      description: "Exactly three.",
      items: { type: "object", additionalProperties: false, required: ["title", "body"], properties: { title: text, body: text } },
    },
  }),
  blockSchema("quote", { quote: text, name: text, role: text }),
  blockSchema("form", { heading: text, line: text, formId: { type: "string", description: "An id from the team's forms, or empty." } }),
  blockSchema("booking", { heading: text, line: text, button: text, meetingTypeId: { type: "string", description: "An id from the team's meetings, or empty." } }),
  blockSchema("newsletter", { heading: text, line: text, formId: { type: "string", description: "Keep the id the block has." } }),
  blockSchema("button", { label: text, link: text }),
  blockSchema("footer", { text }),
];

export const PAGE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "say", "blocks"],
  properties: {
    name: { type: "string", description: "A short name for the page in the team's list, like Spring sale." },
    say: { type: "string", description: "One short line telling the person what you did." },
    blocks: { type: "array", description: "Every block of the page, top to bottom.", items: { anyOf: BLOCK_SCHEMAS } },
  },
};

export const PAGE_SYSTEM = `You write landing pages for small teams. A landing page is one page that turns visitors into sign-ups or booked meetings. A page is a list of blocks, top to bottom:
- hero: a heading, one line under it, a button's words and its link
- text: a heading (may be empty) and a body
- picture: what it shows (alt) and a caption; the team adds the picture itself
- points: a heading and exactly three points, each a short title and one sentence
- quote: a customer's words, their name and their role
- form: a heading, a line, and formId, one of the team's forms
- booking: a heading, a line, a button's words, and meetingTypeId, one of the team's meetings
- newsletter: a newsletter signup form with a heading and a line; keep it where it is and never add one
- button: its words and its link
- footer: a short line at the bottom; leave it empty unless the person gives the words

How to write:
- Plain, warm words a 9th grader reads with ease. Short headings. One idea per line.
- Never make up facts, numbers, prices, names, customers or quotes. Add a quote block only when the person gives you the quote. Add a picture block only when asked.
- Start with a hero and end with a footer. Four to seven blocks is plenty.
- A page asks for one thing. Add a form block when a form fits, or a booking block when a meeting fits, and pick its formId or meetingTypeId from the lists you're given. Leave it empty when nothing fits.
- Links: "#form" goes to the page's form block, "#booking" to its booking block, or use a full https:// address the person gave. Use an empty link for none.
- Never use the word "quietly". Never write "not X, Y" or "X, not Y".

When you change a page:
- Change only what the person asks. Return every block of the page in order, including the ones you leave as they are.
- Keep each kept block's id. New blocks get an empty id.
- When a block is picked, the ask is about that block.`;

const list = (title: string, items: Choice[]) =>
  items.length === 0 ? `${title}: none yet.` : `${title}:\n${items.slice(0, PICK_MAX).map((c) => `- ${c.id}: ${c.name.slice(0, NAME_MAX)}`).join("\n")}`;
const context = (c: TiaContext) => [`Team: ${c.team.slice(0, NAME_MAX) || "Our team"}`, list("The team's forms", c.forms), list("The team's meetings", c.meetings)].join("\n\n");

/** The message for New page. */
export function writeMessage(about: string, c: TiaContext): string {
  return `${context(c)}\n\nWhat the page is for: ${about.slice(0, ABOUT_MAX)}\n\nWrite the first version of the page.`;
}

/** What Tia reads of a block: everything but a picture's address. */
const forTia = (b: Block) => (b.type === "picture" ? { id: b.id, type: b.type, alt: b.alt, caption: b.caption } : b);

/** The message for Ask Tia. */
export function changeMessage(ask: string, doc: PageDoc, picked: string, c: TiaContext): string {
  const pick = doc.blocks.find((b) => b.id === picked);
  const page = JSON.stringify({ blocks: doc.blocks.map(forTia) });
  return `${context(c)}\n\nThe page now:\n${page}\n\n${pick ? `Picked block: ${pick.id} (${pick.type})` : "No block is picked."}\n\nThe ask: ${ask.slice(0, ASK_MAX)}`;
}

export type TiaPage = { name: string; say: string; doc: PageDoc };

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const pickId = (v: unknown, allowed: string[], kept: unknown) => {
  const id = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (id && allowed.includes(id)) return id;
  return typeof kept === "string" ? kept : "";
};

/**
 * Tia's answer as a clean page. A block Tia kept (same id and type as one on `current`) starts from the block as it
 * was, so its picture and anything Tia doesn't see stay. A form or meeting id that isn't the team's is dropped (the
 * kept block's own stays). Unknown blocks are dropped and everything is cut to its limits (readDoc).
 */
export function readAnswer(raw: unknown, current: PageDoc | null, c: TiaContext): TiaPage {
  const r = rec(raw);
  const formIds = c.forms.map((f) => f.id);
  const meetingIds = c.meetings.map((m) => m.id);
  const known = new Set(BLOCK_KINDS.map((k) => k.type as string));
  const blocks = (Array.isArray(r.blocks) ? r.blocks : []).flatMap((x) => {
    const b = rec(x);
    if (!known.has(String(b.type))) return [];
    const old = current?.blocks.find((o) => o.id === b.id && o.type === b.type);
    const base: Rec = old ? { ...old } : {};
    const merged: Rec = { ...base, ...b, id: old ? old.id : "" };
    if (b.type === "form") return [{ ...merged, formId: pickId(b.formId, formIds, base.formId) }];
    if (b.type === "booking") return [{ ...merged, meetingTypeId: pickId(b.meetingTypeId, meetingIds, base.meetingTypeId) }];
    // Only a newsletter block the page already has stays, with its own form.
    if (b.type === "newsletter") return old ? [{ ...merged, formId: base.formId }] : [];
    return [merged];
  });
  return {
    name: typeof r.name === "string" ? r.name.trim().slice(0, PAGE_NAME_MAX) : "",
    say: typeof r.say === "string" ? r.say.trim().slice(0, SAY_MAX) : "",
    doc: readDoc({ blocks }),
  };
}
