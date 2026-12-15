// The writer's block menu (docs/transactional-newsletter-v4-plan.md K1): what `/` at the start of an empty line and
// the + button offer, and how the menu's search ranks them. The writer's own parts come first, then every widget in
// src/lib/design/email/widgets.ts (so a new block added there shows here with no change), then Snippet. Pure: the
// menu (src/components/app/emails/newsletter/BlockMenu.tsx) draws it and PostEditor runs the picked item.

import { WIDGETS } from "../design/email/widgets.ts";

export type MenuAction =
  | { kind: "format"; tag: "p" | "h2" | "h3" | "blockquote" }
  | { kind: "list"; ordered: boolean }
  | { kind: "insert"; what: "line" | "picture" | "button" | "video" | "html" }
  | { kind: "widget"; widget: string }
  | { kind: "snippet" };

export type MenuItem = {
  id: string;
  label: string;
  /** An icon's name in src/components/Icons.tsx. */
  icon: string;
  keywords: string[];
  group: "Write" | "Media" | "Newsletter";
  action: MenuAction;
  /** Only owners see it (it carries raw HTML). */
  ownerOnly?: boolean;
};

const BASIC: MenuItem[] = [
  { id: "text", label: "Text", icon: "AlignLeft", keywords: ["paragraph", "plain", "words"], group: "Write", action: { kind: "format", tag: "p" } },
  { id: "h2", label: "Heading", icon: "TypeIcon", keywords: ["title", "h2", "big"], group: "Write", action: { kind: "format", tag: "h2" } },
  { id: "h3", label: "Small heading", icon: "TypeIcon", keywords: ["subtitle", "h3"], group: "Write", action: { kind: "format", tag: "h3" } },
  { id: "quote", label: "Quote", icon: "QuoteIcon", keywords: ["blockquote", "cite", "pull quote"], group: "Write", action: { kind: "format", tag: "blockquote" } },
  { id: "ul", label: "Bulleted list", icon: "ListIcon", keywords: ["bullets", "unordered", "points"], group: "Write", action: { kind: "list", ordered: false } },
  { id: "ol", label: "Numbered list", icon: "Hash", keywords: ["ordered", "steps", "numbers"], group: "Write", action: { kind: "list", ordered: true } },
  { id: "line", label: "Line", icon: "Minus", keywords: ["divider", "separator", "rule", "hr"], group: "Write", action: { kind: "insert", what: "line" } },
  { id: "picture", label: "Picture", icon: "ImageIcon", keywords: ["image", "photo", "upload", "gif"], group: "Media", action: { kind: "insert", what: "picture" } },
  { id: "button", label: "Button", icon: "Cursor", keywords: ["link", "call to action", "cta"], group: "Media", action: { kind: "insert", what: "button" } },
  { id: "video", label: "Video", icon: "Video", keywords: ["youtube", "vimeo", "loom", "player", "watch"], group: "Media", action: { kind: "insert", what: "video" } },
  { id: "html", label: "HTML", icon: "Code", keywords: ["code", "embed", "raw"], group: "Media", action: { kind: "insert", what: "html" }, ownerOnly: true },
];

const SNIPPET: MenuItem = { id: "snippet", label: "Snippet", icon: "Copy", keywords: ["saved", "reuse", "sign-off", "linked", "first name", "personal"], group: "Newsletter", action: { kind: "snippet" } };

/** Every item in the menu, in the order it shows. The snippet widget is reached through Snippet. */
export function menuItems(): MenuItem[] {
  const widgets = Object.values(WIDGETS)
    .filter((w) => !w.hidden && w.kind !== "snippet")
    .map((w): MenuItem => ({ id: `w:${w.kind}`, label: w.label, icon: w.icon, keywords: w.keywords, group: "Newsletter", action: { kind: "widget", widget: w.kind }, ...(w.ownerOnly ? { ownerOnly: true } : {}) }));
  return [...BASIC, ...widgets, SNIPPET];
}

const LABEL_START = 0;
const WORD_START = 1;
const LABEL_HAS = 2;
const KEYWORD_START = 3;
const KEYWORD_HAS = 4;
const MISS = 5;

// The start of each word in a label: "Small heading" has "small" and "heading". https://regex101.com/?regex=%5B%5Cs%2F-%5D%2B&testString=Small%20heading
const WORD_SPLIT = /[\s/-]+/;

/** How well an item matches a query: lower is better; MISS when it doesn't. */
export function matchRank(item: MenuItem, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return LABEL_START;
  const label = item.label.toLowerCase();
  const keys = item.keywords.map((k) => k.toLowerCase());
  const checks: [boolean, number][] = [
    [label.startsWith(q), LABEL_START],
    [label.split(WORD_SPLIT).some((w) => w.startsWith(q)), WORD_START],
    [label.includes(q), LABEL_HAS],
    [keys.some((k) => k.startsWith(q) || k.split(WORD_SPLIT).some((w) => w.startsWith(q))), KEYWORD_START],
    [keys.some((k) => k.includes(q)), KEYWORD_HAS],
  ];
  return checks.find(([hit]) => hit)?.[1] ?? MISS;
}

/** The items a query finds, best first, keeping the menu's order among equals. Owner-only items need `owner`. */
export function menuSearch(items: MenuItem[], query: string, owner: boolean): MenuItem[] {
  return items
    .filter((i) => owner || !i.ownerOnly)
    .map((item, at) => ({ item, at, rank: matchRank(item, query) }))
    .filter((x) => x.rank < MISS)
    .sort((a, b) => a.rank - b.rank || a.at - b.at)
    .map((x) => x.item);
}
