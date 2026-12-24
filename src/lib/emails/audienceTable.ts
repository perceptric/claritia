// Audiences as one table (docs/audiences-table-plan.md): every list and segment as a row, from audiences_overview
// (215), with the ready-made views as rows of their own. The tabs (All, Lists, Segments), the search and the
// sort pick the rows; the rows then sit at the top (in no folder), under their folder's line, or under Ready-made.
// Pure, so tests/audienceTable.test.ts can read it.

import { READY_LABEL, READY_VIEWS, type ReadyKey } from "./audienceWords.ts";

export type AudienceKind = "list" | "segment" | "ready";
/** One row: people are added to a list; a segment or a ready-made view holds whoever fits its rule. */
export type AudienceItem = { kind: AudienceKind; id: string; name: string; folder_id: string | null; people: number | null; ads: string[]; updated_at: string | null };
export type Folder = { id: string; name: string };
export type Overview = {
  everyone: number;
  folders: Folder[];
  lists: { id: string; name: string; folder_id: string | null; people: number; ads: string[]; updated_at: string }[];
  segments: { id: string; name: string; folder_id: string | null; people: number; updated_at: string }[];
};
export type AudienceTab = "all" | "lists" | "segments";
export type AudienceSort = "updated" | "name" | "people";
export type FolderGroup = { folder: Folder; items: AudienceItem[]; total: number };
export type Groups = { loose: AudienceItem[]; folders: FolderGroup[]; ready: AudienceItem[] };

export const TAB_LABEL: Record<AudienceTab, string> = { all: "All", lists: "Lists", segments: "Segments" };
/** What a row is, in the words the tabs use. The ready-made views say it once, on their line. */
export const KIND_LABEL: Record<AudienceKind, string> = { list: "List", segment: "Segment", ready: "" };

/** Every row: the lists, the saved segments, then the ready-made views (no folder, no ads). */
export function audienceItems(o: Overview, ready: Partial<Record<ReadyKey, number>> | null): AudienceItem[] {
  const lists = o.lists.map((l): AudienceItem => ({ kind: "list", id: l.id, name: l.name, folder_id: l.folder_id, people: l.people, ads: l.ads ?? [], updated_at: l.updated_at }));
  const segments = o.segments.map((s): AudienceItem => ({ kind: "segment", id: s.id, name: s.name, folder_id: s.folder_id, people: s.people, ads: [], updated_at: s.updated_at }));
  const made = READY_VIEWS.map((k): AudienceItem => ({ kind: "ready", id: k, name: READY_LABEL[k], folder_id: null, people: ready?.[k] ?? null, ads: [], updated_at: null }));
  return [...lists, ...segments, ...made];
}

/** How many rows each tab holds. */
export function tabCounts(items: AudienceItem[]): Record<AudienceTab, number> {
  return { all: items.length, lists: items.filter((i) => i.kind === "list").length, segments: items.filter((i) => i.kind !== "list").length };
}

const inTab = (i: AudienceItem, tab: AudienceTab) => tab === "all" || (tab === "lists" ? i.kind === "list" : i.kind !== "list");
const byName = (a: AudienceItem, b: AudienceItem) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });
const COMPARE: Record<AudienceSort, (a: AudienceItem, b: AudienceItem) => number> = {
  name: byName,
  people: (a, b) => (b.people ?? -1) - (a.people ?? -1) || byName(a, b),
  // Newest change first; rows that never changed (the ready-made views) last.
  updated: (a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? "") || byName(a, b),
};

/** The rows the tab and search keep, in the sort's order, or the other way around when `turned`. */
export function shownItems(items: AudienceItem[], tab: AudienceTab, q: string, sort: AudienceSort, turned = false): AudienceItem[] {
  const term = q.trim().toLowerCase();
  const kept = items.filter((i) => inTab(i, tab) && (!term || i.name.toLowerCase().includes(term))).sort(COMPARE[sort]);
  return turned ? kept.reverse() : kept;
}

/**
 * The shown rows in their places: at the top when in no folder (or a folder that's gone), under each folder in the
 * folders' order, and the ready-made views last. While searching or on a tab, a folder with no row shown is left out;
 * otherwise every folder shows, empty ones too, so a new folder can be seen.
 */
export function groupItems(shown: AudienceItem[], all: AudienceItem[], folders: Folder[], narrowed: boolean): Groups {
  const known = new Set(folders.map((f) => f.id));
  const home = (i: AudienceItem) => (i.folder_id && known.has(i.folder_id) ? i.folder_id : null);
  const groups = folders.map((f) => ({ folder: f, items: shown.filter((i) => i.kind !== "ready" && home(i) === f.id), total: all.filter((i) => home(i) === f.id).length }));
  return {
    loose: shown.filter((i) => i.kind !== "ready" && !home(i)),
    folders: narrowed ? groups.filter((g) => g.items.length) : groups,
    ready: shown.filter((i) => i.kind === "ready"),
  };
}
