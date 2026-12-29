// Blog posts (docs/blog-plan.md): the pure parts. A post's body is the editor's JSON (Tiptap), the same shape as a
// campaign doc, so the Notion-like editor writes it and these read it: words, read time, the slug, the meta
// description's length and the post's state.

import type { DocJson } from "@/lib/campaigns/shape";

export type PostStatus = "draft" | "scheduled" | "published";
export type CmsKind = "wordpress" | "shopify" | "webflow" | "hubspot" | "ghost";
export const CMS_KINDS: CmsKind[] = [
  "wordpress",
  "webflow",
  "shopify",
  "hubspot",
  "ghost",
];
export const CMS_NAME: Record<CmsKind, string> = {
  wordpress: "WordPress",
  shopify: "Shopify",
  webflow: "Webflow",
  hubspot: "HubSpot",
  ghost: "Ghost",
};

/** A CMS the team connected once: its kind and its site's address (no keys ever reach the browser). */
export type CmsSite = { kind: CmsKind; site: string; username: string | null };

export type Post = {
  id: string;
  title: string;
  /** The line under the title; it is also the meta description. */
  description: string;
  slug: string;
  tags: string[];
  /** Teammates' user ids. */
  authors: string[];
  /** The publish date, yyyy-mm-dd, or null for none picked. */
  date: string | null;
  /** The editor's JSON; null in the list, which loads without bodies. */
  body: DocJson | null;
  words: number;
  /** Bumped by every save: a save names the rev it started from, so two people never overwrite each other. */
  rev: number;
  /**
   * Set once the post is in a CMS: which one, its address there, whether it's live or a draft
   * there, and when it goes live if that was set for later. */
  published: {
    cms: CmsKind;
    url: string;
    live: boolean;
    at: string | null;
  } | null;
  updated: string;
};

/** A post's reading words a minute, for the read time. */
export const WORDS_A_MINUTE = 230;
export const SLUG_MAX = 80;
/** Search engines show about this many characters of a meta description. */
export const META_MIN = 120;
export const META_MAX = 160;

type Node = { type?: string; text?: string; content?: Node[] };

/** Every text in the doc, a block a line. */
export function docText(doc: DocJson | null): string {
  const lines: string[] = [];
  const walk = (n: Node, line: string[]): void => {
    if (typeof n.text === "string") line.push(n.text);
    for (const c of n.content ?? []) {
      if (c.content || c.type === "paragraph" || c.type === "heading") {
        const inner: string[] = [];
        walk(c, inner);
        if (inner.length) lines.push(inner.join(""));
      } else walk(c, line);
    }
  };
  for (const n of (doc?.content ?? []) as Node[]) {
    const line: string[] = [];
    walk(n, line);
    if (line.length) lines.push(line.join(""));
  }
  return lines.join("\n");
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

export const docWords = (doc: DocJson | null) => wordCount(docText(doc));

/** Minutes to read, at least 1. */
export const readMinutes = (words: number) =>
  Math.max(1, Math.round(words / WORDS_A_MINUTE));

/** "The 3-question audit!" → "the-3-question-audit". Accents lose their marks; at most SLUG_MAX characters. */
export function slugify(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");
}

/** How the meta description reads against the length search shows: ok, short or long. */
export function metaFit(description: string): "ok" | "short" | "long" {
  const n = description.trim().length;
  if (n > META_MAX) return "long";
  if (n < META_MIN) return "short";
  return "ok";
}

/** The state a post shows: Scheduled while its CMS waits for the day, Published once live there, else Draft. */
export function statusOf(
  p: Pick<Post, "published">,
  now = Date.now(),
): PostStatus {
  if (!p.published?.live) return "draft";
  const { at } = p.published;
  return at && Date.parse(at) > now ? "scheduled" : "published";
}

/** The post's address on the team's site: the CMS site, its blog path and the slug. */
export const postUrl = (site: string, slug: string) =>
  `${site.replace(/\/+$/, "")}/blog/${slug}`;
