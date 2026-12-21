// The small part of Markdown skill files use, read into blocks for the Skills page's Preview (docs/tia-skills-plan.md
// Part 5.4): headings, paragraphs, lists, quotes, code and rules, with **bold**, *italic* and `code` inside a line.
// Anything else shows as written. Pure, so it's tested without a browser.

export type Inline = {
  kind: "text" | "bold" | "italic" | "code";
  text: string;
};
export type Block =
  | { kind: "heading"; level: 1 | 2 | 3; text: Inline[] }
  | { kind: "para"; text: Inline[] }
  | { kind: "list"; ordered: boolean; items: Inline[][] }
  | { kind: "quote"; text: Inline[] }
  | { kind: "code"; text: string }
  | { kind: "rule" };

/** **bold**, *italic* or _italic_, and `code`; the rest is text. */
export function inline(line: string): Inline[] {
  const out: Inline[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|\b_[^_\s][^_]*_\b)/g;
  let at = 0;
  for (const m of line.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ kind: "text", text: line.slice(at, i) });
    const t = m[0];
    if (t.startsWith("**")) out.push({ kind: "bold", text: t.slice(2, -2) });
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

const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;

export function blocks(md: string): Block[] {
  const lines = stripHeader(md).replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "para", text: inline(para.join(" ")) });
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
        text: inline(h[2]!.trim()),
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
      out.push({ kind: "quote", text: inline(q.join(" ")) });
      continue;
    }
    const b = BULLET.exec(line) ?? NUMBER.exec(line);
    if (b) {
      flush();
      const ordered = !BULLET.test(line);
      const items: string[] = [b[1]!];
      // Following items of the same kind, and indented lines that carry on the item before.
      while (i + 1 < lines.length) {
        const next = lines[i + 1]!;
        const m = (ordered ? NUMBER : BULLET).exec(next);
        if (m) {
          items.push(m[1]!);
          i++;
        } else if (
          /^\s{2,}\S/.test(next) &&
          !BULLET.test(next) &&
          !NUMBER.test(next)
        ) {
          items[items.length - 1] += ` ${next.trim()}`;
          i++;
        } else if (/^\s{2,}\S/.test(next)) {
          // A nested item reads as its own item.
          items.push((BULLET.exec(next) ?? NUMBER.exec(next))![1]!);
          i++;
        } else break;
      }
      out.push({ kind: "list", ordered, items: items.map(inline) });
      continue;
    }
    para.push(t);
  }
  flush();
  return out;
}
