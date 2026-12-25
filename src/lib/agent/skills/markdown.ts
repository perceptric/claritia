// The small part of Markdown that skill files and Tia's replies use, read into blocks for the Skills page's Preview
// (docs/tia-skills-plan.md Part 5.4) and her chats (docs/tia-chat-box.md): headings, paragraphs, lists, quotes, code and
// rules, with **bold**, *italic*, `code` and [links](https://…) inside a line. Anything else shows as written. Pure, so
// it's tested without a browser. Drawn by src/components/app/Markdown.tsx.

import { ADDRESS, appHref, trimAddress, workOf } from "../made.ts";

export type Inline =
  | { kind: "text" | "bold" | "italic" | "code"; text: string }
  | { kind: "link"; text: string; href: string; bold?: boolean };
export type List = {
  kind: "list";
  ordered: boolean;
  /** The first item's number, so a list that carries on after other lines keeps counting. */
  start: number;
  items: Inline[][];
  /** The list under an item, by the item's place. */
  under: Record<number, List>;
};
export type Block =
  | { kind: "heading"; level: 1 | 2 | 3; text: Inline[] }
  | { kind: "para"; text: Inline[] }
  | List
  | { kind: "quote"; text: Inline[] }
  | { kind: "code"; text: string }
  | { kind: "rule" };

/** A link's address: the web, an email or a page of the app. Any other (javascript:, //elsewhere) stays text. */
const LINK = /^\[([^\]\n]+)\]\(((?:https?:\/\/|mailto:|\/(?![/\\]))[^\s()]*)\)$/;

/** The marks inside a line. */
const MARKS = /(\[[^\]\n]+\]\((?:https?:\/\/|mailto:|\/(?![/\\]))[^\s()]*\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|\b_[^_\s][^_]*_\b)/g;
const CHAT_MARKS = new RegExp(`${MARKS.source}|${ADDRESS.source}`, "g");

/** A bare address in a chat, as a link: a page of the app opens in the app, a form or email by what it is. */
function bare(url: string): Inline {
  const page = appHref(url);
  const work = page ? workOf(page) : null;
  return { kind: "link", text: work ? `Open ${work.kind}` : url, href: page ?? url };
}

/** **bold**, *italic* or _italic_, `code` and [links](https://…); the rest is text. `chat`: bare addresses are links too. */
export function inline(line: string, chat = false): Inline[] {
  const out: Inline[] = [];
  const re = chat ? CHAT_MARKS : MARKS;
  let at = 0;
  for (const m of line.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ kind: "text", text: line.slice(at, i) });
    const t = m[0];
    if (/^https?:/.test(t)) {
      const url = trimAddress(t);
      out.push(bare(url));
      at = i + url.length;
      continue;
    }
    const link = LINK.exec(t);
    if (link) out.push({ kind: "link", text: link[1]!.replace(/^\*\*(.+)\*\*$/, "$1"), href: (chat && appHref(link[2]!)) || link[2]!, ...(/^\*\*.+\*\*$/.test(link[1]!) ? { bold: true } : {}) });
    // A link or `code` in bold words is still one.
    else if (t.startsWith("**"))
      for (const x of inline(t.slice(2, -2), chat)) out.push(x.kind === "link" ? { ...x, bold: true } : x.kind === "text" ? { kind: "bold", text: x.text } : x);
    else if (t.startsWith("`"))
      out.push({ kind: "code", text: t.slice(1, -1) });
    else out.push({ kind: "italic", text: t.slice(1, -1) });
    at = i + t.length;
  }
  if (at < line.length) out.push({ kind: "text", text: line.slice(at) });
  return out;
}

/** The front matter of a skill file (between the first two "---" lines), left out of the preview. */
export function stripHeader(md: string): string {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(md);
  return m ? md.slice(m[0].length) : md;
}

/** A list item's line: how far in it is, its number (null for a bullet) and its words. */
function itemOf(line: string): { indent: number; n: number | null; text: string } | null {
  const m = /^(\s*)(?:[-*+]|(\d{1,9})[.)])\s+(.*)$/.exec(line);
  return m ? { indent: m[1]!.length, n: m[2] ? Number(m[2]) : null, text: m[3]! } : null;
}

/** The list that starts at `at`, and the line after it. */
function readList(lines: string[], at: number, chat: boolean): { list: List; next: number } {
  type Raw = { ordered: boolean; start: number; items: string[]; under: Record<number, Raw> };
  const raw = (n: number | null): Raw => ({ ordered: n !== null, start: n ?? 1, items: [], under: {} });
  const first = itemOf(lines[at]!)!;
  const top = raw(first.n);
  top.items.push(first.text);
  // The list the last item went into: an indented line carries that item on.
  let last = top;
  let i = at + 1;
  for (; i < lines.length; i++) {
    // Blank lines between items don't end the list.
    let k = i;
    while (k < lines.length && !lines[k]!.trim()) k++;
    if (k === lines.length) break;
    const line = lines[k]!;
    const it = itemOf(line);
    if (it && it.indent >= first.indent + 2) {
      last = top.under[top.items.length - 1] ??= raw(it.n);
      last.items.push(it.text);
    } else if (it && (it.n !== null) === top.ordered) {
      last = top;
      top.items.push(it.text);
    } else if (!it && /^\s{2,}\S/.test(line) && !line.trim().startsWith("```")) {
      last.items[last.items.length - 1] += ` ${line.trim()}`;
    } else break;
    i = k;
  }
  const done = (x: Raw): List => ({
    kind: "list",
    ordered: x.ordered,
    start: x.start,
    items: x.items.map((it) => inline(it, chat)),
    under: Object.fromEntries(Object.entries(x.under).map(([n, u]) => [n, done(u)])),
  });
  return { list: done(top), next: i };
}

/** `chat`: a reply, where a new line is a new line and a "---" at the top is a rule. */
export function blocks(md: string, chat = false): Block[] {
  const lines = (chat ? md : stripHeader(md)).replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "para", text: inline(para.join(chat ? "\n" : " "), chat) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const t = line.trim();
    if (!t) {
      flush();
      continue;
    }
    if (t.startsWith("```")) {
      flush();
      const code: string[] = [];
      while (++i < lines.length && !lines[i]!.trim().startsWith("```"))
        code.push(lines[i]!);
      out.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(t);
    if (h) {
      flush();
      out.push({
        kind: "heading",
        level: Math.min(3, h[1]!.length) as 1 | 2 | 3,
        text: inline(h[2]!.trim(), chat),
      });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      flush();
      out.push({ kind: "rule" });
      continue;
    }
    if (t.startsWith(">")) {
      flush();
      const q: string[] = [t.replace(/^>\s?/, "")];
      while (i + 1 < lines.length && lines[i + 1]!.trim().startsWith(">"))
        q.push(lines[++i]!.trim().replace(/^>\s?/, ""));
      out.push({ kind: "quote", text: inline(q.join(chat ? "\n" : " "), chat) });
      continue;
    }
    if (itemOf(line)) {
      flush();
      const { list, next } = readList(lines, i, chat);
      out.push(list);
      i = next - 1;
      continue;
    }
    para.push(t);
  }
  flush();
  return out;
}
