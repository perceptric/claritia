// A post's body (the editor's Tiptap JSON) as the HTML a CMS takes (docs/blog-plan.md). Plain, semantic HTML: the
// team's site styles it. Every text is escaped, links keep only http, https and mailto addresses, and parts that only
// mean something inside Claritia (cards, task lists' boxes, mentions) become plain text.

type Mark = { type?: string; attrs?: { href?: unknown } };
type Node = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Mark[];
  content?: Node[];
};

const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ESC[c]!);

/** A link address that's safe to send: http(s) or mailto only. */
export function safeHref(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const h = v.trim();
  return /^(https?:\/\/|mailto:)[^\s<>"]+$/i.test(h) ? h : null;
}

const WRAP: Record<string, [string, string]> = {
  bold: ["<strong>", "</strong>"],
  italic: ["<em>", "</em>"],
  strike: ["<s>", "</s>"],
  code: ["<code>", "</code>"],
  underline: ["<u>", "</u>"],
};

function textOf(n: Node): string {
  let out = esc(n.text ?? "");
  for (const m of n.marks ?? []) {
    if (m.type === "link") {
      const href = safeHref(m.attrs?.href);
      if (href) out = `<a href="${esc(href)}">${out}</a>`;
    } else if (m.type && WRAP[m.type])
      out = `${WRAP[m.type]![0]}${out}${WRAP[m.type]![1]}`;
  }
  return out;
}

const inner = (n: Node): string => (n.content ?? []).map(node).join("");
const LEVELS = new Set([2, 3, 4]);

function node(n: Node): string {
  switch (n.type) {
    case "text":
      return textOf(n);
    case "hardBreak":
      return "<br>";
    case "mention":
      return esc(String(n.attrs?.label ?? n.attrs?.id ?? ""));
    case "paragraph": {
      const t = inner(n);
      return t ? `<p>${t}</p>` : "";
    }
    case "heading": {
      // The post's title is its one h1, so headings inside start at h2.
      const l = Number(n.attrs?.level);
      const level = LEVELS.has(l) ? l : l < 2 ? 2 : 4;
      return `<h${level}>${inner(n)}</h${level}>`;
    }
    case "bulletList":
    case "taskList":
      return `<ul>${inner(n)}</ul>`;
    case "orderedList":
      return `<ol>${inner(n)}</ol>`;
    case "listItem":
    case "taskItem":
      return `<li>${(n.content ?? []).map((c) => (c.type === "paragraph" ? inner(c) : node(c))).join("")}</li>`;
    case "blockquote":
      return `<blockquote>${inner(n)}</blockquote>`;
    case "codeBlock":
      return `<pre><code>${esc((n.content ?? []).map((c) => c.text ?? "").join(""))}</code></pre>`;
    case "horizontalRule":
      return "<hr>";
    case "image": {
      const src = safeHref(n.attrs?.src);
      return src && /^https:/i.test(src)
        ? `<img src="${esc(src)}" alt="${esc(String(n.attrs?.alt ?? ""))}">`
        : "";
    }
    default:
      // Cards and anything else that only lives in Claritia: its text, if it has any.
      return n.content ? inner(n) : "";
  }
}

/** The post's body as HTML, a block a line. */
export function docToHtml(doc: { content?: unknown[] } | null): string {
  return ((doc?.content ?? []) as Node[]).map(node).filter(Boolean).join("\n");
}
