// Snippets (docs/transactional-newsletter-v4-plan.md K2, docs/v4-kb.md). A block snippet is a list of blocks, put in a
// post as a linked Snippet block; an inline snippet is a short text put in a sentence as {{snippet:<id>}}, written in
// a small language:
//
//   {{first_name | "there"}}  {{email}}  {{subscriber.favorite_color}}
//   {% if subscriber.plan == "paid" %}…{% else %}…{% endif %}   {% unless subscriber.tags contains "vip" %}…{% endunless %}
//
// Nothing else is allowed (no loops, no filters past the fallback), so a snippet can't break a send. Both kinds are
// filled in when a post is built for sending (buildForSend): block snippets become their blocks, inline snippets
// become condition markers (applyConditions) and value markers (fillValues) the send fills per reader. The send stores
// the built HTML, so a sent post keeps a snippet as it was. Runs in the browser and on the server.

import { condMarked } from "../design/email/compile.ts";
import { condHolds, isReaderField, negateCond, newEmailId, readBlock, type Block, type CondField, type EmailCond, type EmailDoc } from "../design/email/doc.ts";
import { escapeText } from "../design/email/html.ts";

export type SnippetNode = { t: "text"; s: string } | { t: "val"; field: string; fallback: string } | { t: "if"; cond: EmailCond; then: SnippetNode[]; else: SnippetNode[] };
export type Parsed = { ok: true; nodes: SnippetNode[] } | { ok: false; error: string };
export type SnippetRow = { id: string; name: string; kind: "block" | "inline"; doc: unknown; text: string | null };

export const SNIPPET_MAX = 5000;
const MAX_DEPTH = 5;
const MAX_KEY = 40;

/** Every error the language gives, word for word (tests/snippets.test.ts checks each). */
export const SNIPPET_ERRORS = {
  long: "Snippets must be under 5,000 characters.",
  openVal: "A {{ has no closing }}.",
  openTag: "A {% has no closing %}.",
  strayClose: "A }} or %} has no opening.",
  emptyVal: "{{ }} is empty. Put a field in it, such as {{first_name}}.",
  badName: (name: string) => `"${name}" isn't a field. Use letters, numbers and _ only.`,
  filter: 'Only a fallback can follow |, such as {{first_name | "there"}}.',
  unknownTag: (tag: string) => `{% ${tag} %} isn't allowed. Use if, unless, else, endif and endunless.`,
  andOr: "Use one test in each if. and and or aren't allowed.",
  quotes: 'Put the value in quotes, such as "paid".',
  badTest: "Compare with ==, != or contains.",
  elseAlone: "{% else %} needs an {% if %} before it.",
  twoElse: "An if can have one {% else %}.",
  endAlone: "{% endif %} needs an {% if %} before it.",
  endMismatch: "Close an if with {% endif %} and an unless with {% endunless %}.",
  notClosed: "An {% if %} has no {% endif %}.",
  deep: "Conditions can sit 5 deep at most.",
  noTest: 'An {% if %} needs a test, such as subscriber.plan == "paid".',
} as const;

// One {{ value }} or {% tag %}, the inside in group 1 or 2: "{{ a }}" and "{% if a %}" match; "{ a }" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7B(%5B%5Cs%5CS%5D*%3F)%5C%7D%5C%7D%7C%5C%7B%25(%5B%5Cs%5CS%5D*%3F)%25%5C%7D&testString=Hi%20%7B%7B%20a%20%7D%7D%20%7B%25%20if%20a%20%25%7D
const TOKEN = /\{\{([\s\S]*?)\}\}|\{%([\s\S]*?)%\}/g;
// A field name, maybe after subscriber.: "subscriber.first_name" and "plan" match; "first name" doesn't.
// https://regex101.com/?regex=%5E(%3F%3Asubscriber%5C.)%3F(%5Ba-z0-9_%5D%2B)%24&testString=subscriber.first_name
const NAME = /^(?:subscriber\.)?([a-z0-9_]+)$/;
// A quoted value, the words in group 1 or 2: '"there"' and "'there'" match; "there" doesn't.
// https://regex101.com/?regex=%5E%22(%5B%5E%22%5D*)%22%24%7C%5E%27(%5B%5E%27%5D*)%27%24&testString=%22there%22
const QUOTED = /^"([^"]*)"$|^'([^']*)'$/;
// A tag's first word and the rest: "if subscriber.plan == \"paid\"" gives "if" and the test.
// https://regex101.com/?regex=%5E(%5Ba-z%5D%2B)%5Cs*(%5B%5Cs%5CS%5D*)%24&testString=if%20subscriber.plan%20%3D%3D%20%22paid%22
const TAG = /^([a-z]+)\s*([\s\S]*)$/;
// A test: a field, then ==, != or contains and a value: 'plan == "paid"' matches; "plan" alone is the bare form.
// https://regex101.com/?regex=%5E(%5Cs*%5B%5E%5Cs%3D!%5D%2B)%5Cs*(%3D%3D%7C!%3D%7Ccontains)%5Cs*(%5B%5Cs%5CS%5D%2B)%24&testString=plan%20%3D%3D%20%22paid%22
const TEST = /^([^\s=!]+)\s*(==|!=|contains)\s*([\s\S]+)$/;
// The words and and or between two tests: "a and b" matches; "brand" doesn't. https://regex101.com/?regex=%5Cs(and%7Cor)%5Cs&testString=a%20and%20b
const AND_OR = /\s(and|or)\s/;
// Something that compares but isn't ==, != or contains: "a = b" and "a > b" match; "a == b" doesn't.
// https://regex101.com/?regex=%5E%5B%5E%5Cs%5D%2B%5Cs*(%3D(%3F!%3D)%7C%3C%7C%3E%7C%5Cs%5B%5E%5Cs%5D)&testString=a%20%3D%20b
const OTHER_TEST = /^[^\s]+\s*(=(?!=)|<|>|\s[^\s])/;
// An opening or closing brace pair left in the text: "{{" and "%}" match; "{" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7B%7C%5C%7B%25%7C%5C%7D%5C%7D%7C%25%5C%7D&testString=a%20%7B%7B%20b
const LEFT_OPEN = /\{\{|\{%/;
// https://regex101.com/?regex=%5C%7D%5C%7D%7C%25%5C%7D&testString=a%20%7D%7D — a stray "}}" or "%}" matches; "}" doesn't.
const LEFT_CLOSE = /\}\}|%\}/;

const BUILT_IN = new Set(["first_name", "last_name", "company", "title", "email", "tags", "plan"]);
const fieldFor = (name: string) => (BUILT_IN.has(name) ? name : `field.${name}`);
const OPS: Record<string, EmailCond["op"]> = { "==": "is", "!=": "is_not", contains: "contains" };

class SnippetError extends Error {}
const fail = (message: string): never => {
  throw new SnippetError(message);
};

function readName(raw: string): string {
  const name = raw.trim();
  if (!name) fail(SNIPPET_ERRORS.emptyVal);
  const m = NAME.exec(name);
  if (!m || m[1]!.length > MAX_KEY) fail(SNIPPET_ERRORS.badName(name));
  return fieldFor(m![1]!);
}

function readQuoted(raw: string): string {
  const m = QUOTED.exec(raw.trim());
  if (!m) fail(SNIPPET_ERRORS.quotes);
  return m![1] ?? m![2] ?? "";
}

function readVal(inner: string): SnippetNode {
  const [name = "", ...rest] = inner.split("|");
  if (rest.length > 1) fail(SNIPPET_ERRORS.filter);
  const field = readName(name);
  if (!rest.length) return { t: "val", field, fallback: "" };
  if (!QUOTED.test(rest[0]!.trim())) fail(SNIPPET_ERRORS.filter);
  return { t: "val", field, fallback: readQuoted(rest[0]!) };
}

function readTest(raw: string): EmailCond {
  const test = raw.trim();
  if (!test) fail(SNIPPET_ERRORS.noTest);
  if (AND_OR.test(` ${test} `)) fail(SNIPPET_ERRORS.andOr);
  const m = TEST.exec(test);
  if (m) {
    const field = readName(m[1]!) as CondField;
    const value = readQuoted(m[3]!);
    return { field, op: OPS[m[2]!]!, value };
  }
  if (OTHER_TEST.test(test)) fail(SNIPPET_ERRORS.badTest);
  return { field: readName(test) as CondField, op: "is_set" };
}

type Frame = { tag: "if" | "unless"; cond: EmailCond; then: SnippetNode[]; else: SnippetNode[]; inElse: boolean };
type State = { root: SnippetNode[]; stack: Frame[] };
const target = (st: State) => {
  const top = st.stack[st.stack.length - 1];
  if (!top) return st.root;
  return top.inElse ? top.else : top.then;
};

const TAGS: Record<string, (st: State, rest: string, tag: string) => void> = {
  if: (st, rest) => open(st, "if", readTest(rest)),
  unless: (st, rest) => open(st, "unless", negateCond(readTest(rest))),
  else: (st) => {
    const top = st.stack[st.stack.length - 1];
    if (!top) fail(SNIPPET_ERRORS.elseAlone);
    if (top!.inElse) fail(SNIPPET_ERRORS.twoElse);
    top!.inElse = true;
  },
  endif: (st, _rest, tag) => close(st, tag),
  endunless: (st, _rest, tag) => close(st, tag),
};

function open(st: State, tag: "if" | "unless", cond: EmailCond) {
  if (st.stack.length >= MAX_DEPTH) fail(SNIPPET_ERRORS.deep);
  st.stack.push({ tag, cond, then: [], else: [], inElse: false });
}

function close(st: State, tag: string) {
  const top = st.stack.pop();
  if (!top) fail(SNIPPET_ERRORS.endAlone);
  if (`end${top!.tag}` !== tag) fail(SNIPPET_ERRORS.endMismatch);
  target(st).push({ t: "if", cond: top!.cond, then: top!.then, else: top!.else });
}

function readTag(st: State, inner: string) {
  const m = TAG.exec(inner.trim());
  const word = m?.[1] ?? inner.trim();
  const run = TAGS[word];
  if (!run || !m) return fail(SNIPPET_ERRORS.unknownTag(inner.trim().split(" ")[0] ?? ""));
  run(st, m[2] ?? "", word);
}

function addText(st: State, s: string) {
  if (!s) return;
  if (LEFT_OPEN.test(s)) fail(s.includes("{%") ? SNIPPET_ERRORS.openTag : SNIPPET_ERRORS.openVal);
  if (LEFT_CLOSE.test(s)) fail(SNIPPET_ERRORS.strayClose);
  target(st).push({ t: "text", s });
}

/** An inline snippet's text read into its parts, or the first thing wrong with it. */
export function parseSnippet(text: string): Parsed {
  if (text.length > SNIPPET_MAX) return { ok: false, error: SNIPPET_ERRORS.long };
  const st: State = { root: [], stack: [] };
  try {
    const end = [...text.matchAll(TOKEN)].reduce((at, m) => {
      addText(st, text.slice(at, m.index));
      if (m[1] !== undefined) target(st).push(readVal(m[1]));
      else readTag(st, m[2] ?? "");
      return m.index + m[0].length;
    }, 0);
    addText(st, text.slice(end));
    if (st.stack.length) fail(SNIPPET_ERRORS.notClosed);
    return { ok: true, nodes: st.root };
  } catch (e) {
    if (e instanceof SnippetError) return { ok: false, error: e.message };
    throw e;
  }
}

// Markers --------------------------------------------------------------------------------------------------------------

// A value marker, its encoded field and fallback in group 1: "<!--clr-v:%7B%7D-->" matches; "<!--clr-if:x-->" doesn't.
// https://regex101.com/?regex=%3C!--clr-v%3A(%5BA-Za-z0-9%25_.!~*%27()%5D*)--%3E&testString=%3C!--clr-v%3A%257B%257D--%3E
const VALUE_MARK = /<!--clr-v:([A-Za-z0-9%_.!~*'()]*)-->/g;
// The dash encodeURIComponent keeps: "a-b" matches; "ab" doesn't. https://regex101.com/?regex=-&testString=a-b
const DASH = /-/g;
const valueMark = (field: string, fallback: string) => `<!--clr-v:${encodeURIComponent(JSON.stringify({ f: field, d: fallback })).replace(DASH, "%2D")}-->`;

const MARKERS: { [K in SnippetNode["t"]]: (n: Extract<SnippetNode, { t: K }>, html: boolean) => string } = {
  text: (n, html) => (html ? escapeText(n.s) : n.s),
  val: (n) => valueMark(n.field, n.fallback),
  if: (n, html) => condMarked(n.cond, marked(n.then, html)) + (n.else.length ? condMarked(negateCond(n.cond), marked(n.else, html)) : ""),
};

/** The snippet as markers the send fills per reader: conditions (applyConditions) and values (fillValues). */
export function marked(nodes: SnippetNode[], html: boolean): string {
  return nodes.map((n) => (MARKERS[n.t] as (x: SnippetNode, h: boolean) => string)(n, html)).join("");
}

const value = (vars: Record<string, string | null | undefined>, field: string, fallback: string) => (vars[field] ?? "").trim() || fallback;

/** Each value marker as this reader's value (escaped in HTML), or its fallback. */
export function fillValues(body: string, vars: Record<string, string | null | undefined>, html: boolean): string {
  if (!body.includes("<!--clr-v:")) return body;
  return body.replace(VALUE_MARK, (_, enc: string) => {
    try {
      const { f, d } = JSON.parse(decodeURIComponent(enc)) as { f: string; d: string };
      const v = value(vars, String(f), String(d ?? ""));
      return html ? escapeText(v) : v;
    } catch {
      return "";
    }
  });
}

const RENDER: { [K in SnippetNode["t"]]: (n: Extract<SnippetNode, { t: K }>, vars: Record<string, string>) => string } = {
  text: (n) => n.s,
  val: (n, vars) => value(vars, n.field, n.fallback),
  if: (n, vars) => renderSnippet(condHolds(n.cond, vars) ? n.then : n.else, vars),
};

/** The snippet as one reader would read it (the Snippets page's preview). */
export function renderSnippet(nodes: SnippetNode[], vars: Record<string, string>): string {
  return nodes.map((n) => (RENDER[n.t] as (x: SnippetNode, v: Record<string, string>) => string)(n, vars)).join("");
}

// Filling a post in -----------------------------------------------------------------------------------------------------

// An inline snippet in a post's words, its id in group 1: "{{snippet:6f0c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f}}" matches;
// "{{first_name}}" doesn't. https://regex101.com/?regex=%5C%7B%5C%7Bsnippet%3A(%5B0-9a-f-%5D%7B36%7D)%5C%7D%5C%7D&testString=%7B%7Bsnippet%3A6f0c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f%7D%7D
export const SNIPPET_TOKEN = /\{\{snippet:([0-9a-f-]{36})\}\}/g;
// A snippet block's saved id: "snippetId":"6f0c…" in the doc's JSON.
// https://regex101.com/?regex=%22snippetId%22%3A%22(%5B0-9a-f-%5D%7B36%7D)%22&testString=%22snippetId%22%3A%226f0c2d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f%22
const SNIPPET_BLOCK = /"snippetId":"([0-9a-f-]{36})"/g;

/** The snippet token for an inline snippet. */
export const snippetToken = (id: string) => `{{snippet:${id}}}`;

/** Every snippet a doc uses, block and inline. */
export function snippetIds(doc: EmailDoc): string[] {
  const json = JSON.stringify(doc);
  return [...new Set([...[...json.matchAll(SNIPPET_TOKEN)].map((m) => m[1]!), ...[...json.matchAll(SNIPPET_BLOCK)].map((m) => m[1]!)])];
}

type Snippets = Map<string, SnippetRow>;
const gone = (name: string) => `The snippet ${name ? `"${name}" ` : ""}was deleted or archived. Remove or restore it.`;

/** A block snippet's blocks with new ids, made safe; snippets inside snippets are left out. */
export function snippetBlocks(row: SnippetRow): Block[] {
  const raw = row.doc && typeof row.doc === "object" ? (row.doc as { blocks?: unknown }).blocks : [];
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : [])
    .map((b) => readBlock({ ...(b && typeof b === "object" ? b : {}), id: newEmailId() }, seen, false))
    .filter((b): b is Block => !!b && !(b.type === "widget" && b.kind === "snippet"));
}

/** The doc with each Snippet block replaced by its snippet's blocks, or what stops it. */
export function expandBlockSnippets(doc: EmailDoc, rows: Snippets): { doc: EmailDoc } | { error: string } {
  const blocks = doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks));
  const uses = blocks.filter((b): b is Extract<Block, { type: "widget" }> => b.type === "widget" && b.kind === "snippet");
  const empty = uses.find((b) => !b.props.snippetId);
  if (empty) return { error: "A Snippet block has no snippet selected." };
  const missing = uses.find((b) => rows.get(String(b.props.snippetId))?.kind !== "block");
  if (missing) return { error: gone(String(missing.props.name ?? "")) };
  if (!uses.length) return { doc };
  const fill = (b: Block): Block[] => (b.type === "widget" && b.kind === "snippet" ? snippetBlocks(rows.get(String(b.props.snippetId))!) : [b]);
  return { doc: { ...doc, sections: doc.sections.map((s) => ({ ...s, columns: s.columns.map((c) => ({ ...c, blocks: c.blocks.flatMap(fill) })) })) } };
}

/** The built HTML or text with each inline snippet's markers in place of its token, or what stops it. */
export function fillInlineSnippets(body: string, rows: Snippets, html: boolean): { body: string } | { error: string } {
  const ids = [...new Set([...body.matchAll(SNIPPET_TOKEN)].map((m) => m[1]!))];
  const parseRow = (row: SnippetRow | undefined) => (row?.kind === "inline" ? { row, p: parseSnippet(row.text ?? "") } : null);
  const parsed = new Map(ids.map((id) => [id, parseRow(rows.get(id))] as const));
  const missing = ids.find((id) => !parsed.get(id));
  if (missing) return { error: gone("") };
  const broken = ids.map((id) => parsed.get(id)!).find((x) => !x.p.ok);
  if (broken && !broken.p.ok) return { error: `The snippet "${broken.row.name}": ${broken.p.error}` };
  return { body: body.replace(SNIPPET_TOKEN, (_, id: string) => {
    const p = parsed.get(id)!.p;
    return p.ok ? marked(p.nodes, html) : "";
  }) };
}

// Reader values ------------------------------------------------------------------------------------------------------------

// A condition marker, encoded in group 1: "<!--clr-if:%7B%7D-->" matches; "<!--clr-end-->" doesn't.
// https://regex101.com/?regex=%3C!--clr-if%3A(%5B%5E%3E%5D*%3F)--%3E&testString=%3C!--clr-if%3A%257B%257D--%3E
const IF_MARK = /<!--clr-if:([^>]*?)-->/g;
/** The mark that asks the send for each reader's tags, plan, email and custom fields (200, emails.vars_needed). */
export const VARS_MARK = "<!--clr-vars-->";

const condField = (enc: string) => {
  try {
    return String((JSON.parse(decodeURIComponent(enc)) as EmailCond).field ?? "");
  } catch {
    return "";
  }
};

/** Whether built HTML tests or shows a reader's tags, plan, email or custom fields. */
export function needsReaderVars(html: string): boolean {
  if (html.includes("<!--clr-v:")) return true;
  return [...html.matchAll(IF_MARK)].some((m) => isReaderField(condField(m[1]!)));
}

/** The HTML with the mark the send reads, when it needs a reader's values. */
export function markReaderVars(html: string): string {
  if (!needsReaderVars(html) || html.includes(VARS_MARK)) return html;
  return html.includes("</head>") ? html.replace("</head>", `${VARS_MARK}</head>`) : `${VARS_MARK}${html}`;
}
