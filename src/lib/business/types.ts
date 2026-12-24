// The business map's types (docs/tia-business-map-plan.md Part 2), the same for every workspace: what an item can be and how
// two items connect. Each workspace fills in its own. The database holds the same lists (235_business_map.sql), and
// tests/business.test.ts checks they agree.

export const ITEM_KINDS = ["offer", "audience", "problem", "proof", "competitor", "goal"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const KIND_WORD: Record<ItemKind, string> = { offer: "Offer", audience: "Audience", problem: "Problem", proof: "Proof", competitor: "Competitor", goal: "Goal" };
export const KIND_WORDS: Record<ItemKind, string> = { offer: "Offers", audience: "Audiences", problem: "Problems", proof: "Proof", competitor: "Competitors", goal: "Goals" };
export const isItemKind = (v: unknown): v is ItemKind => (ITEM_KINDS as readonly unknown[]).includes(v);

export type LinkKind = "is_for" | "solves" | "has" | "backs_up" | "competes_with";
/** Each link, from one kind of item to another, with the words Tia reads. */
export const LINKS: Record<LinkKind, { from: ItemKind; to: ItemKind; words: string }> = {
  is_for: { from: "offer", to: "audience", words: "is for" },
  solves: { from: "offer", to: "problem", words: "solves" },
  has: { from: "audience", to: "problem", words: "has the problem" },
  backs_up: { from: "proof", to: "offer", words: "backs up" },
  competes_with: { from: "competitor", to: "offer", words: "competes with" },
};
export const LINK_KINDS = Object.keys(LINKS) as LinkKind[];
export const isLinkKind = (v: unknown): v is LinkKind => (LINK_KINDS as unknown[]).includes(v);

export type Status = "suggested" | "confirmed" | "dismissed";
export type Source = "website" | "person" | "tia";
export type BusinessItem = { id: string; kind: ItemKind; name: string; summary: string; status: Status; source: Source; source_url: string | null; quote: string | null; rev: number };
export type BusinessLink = { from_item: string; to_item: string; kind: LinkKind; status: Status };
export const ITEM_COLS = "id, kind, name, summary, status, source, source_url, quote, rev";
export const LINK_COLS = "from_item, to_item, kind, status";

export const NAME_MAX = 120;
export const SUMMARY_MAX = 600;
export const ITEMS_MAX = 200;
export const LINKS_MAX = 600;

/** A found item, before it's saved. `url` and `quote` say where it came from. */
export type FoundItem = { kind: ItemKind; name: string; summary: string; url?: string; quote?: string };
/** A found link names its items; their kinds come from the link's own kind. */
export type FoundLink = { kind: LinkKind; from: string; to: string };
export type Found = { items: FoundItem[]; links: FoundLink[] };

/** The links as the database takes them (business_suggest), with each end's kind. */
export const linkRows = (links: FoundLink[]) => links.map((l) => ({ ...l, from_kind: LINKS[l.kind].from, to_kind: LINKS[l.kind].to }));

export type Joined = { kind: LinkKind; other: BusinessItem; status: Status };
/** What an item connects to, from either end, leaving out dismissed links and items. */
export function linksOf(item: Pick<BusinessItem, "id">, items: BusinessItem[], links: BusinessLink[]): Joined[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return links.flatMap((l) => {
    if (l.status === "dismissed" || (l.from_item !== item.id && l.to_item !== item.id)) return [];
    const other = byId.get(l.from_item === item.id ? l.to_item : l.from_item);
    return other && other.status !== "dismissed" ? [{ kind: l.kind, other, status: l.status }] : [];
  });
}

/** The kinds of link an item of this kind can have, with the kind of item at the other end. */
export const linkKindsFor = (kind: ItemKind): { kind: LinkKind; other: ItemKind }[] =>
  LINK_KINDS.flatMap((k) => (LINKS[k].from === kind ? [{ kind: k, other: LINKS[k].to }] : LINKS[k].to === kind ? [{ kind: k, other: LINKS[k].from }] : []));
