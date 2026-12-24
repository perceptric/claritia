/** Tia's chats in one list (docs/tia-everywhere.md): where the box shows, and how the sidebar groups chats. */

/** Ask Tia's box floats at the foot of every page but the ones with Tia already on them, and full-page editors. */
export function dockHere(route: string, id: string): boolean {
  if (route === "chat" || route === "campaigns" || route === "social")
    return false;
  if (route === "blog" || route === "forms" || route === "pages")
    return !/^[0-9a-f-]{36}/.test(id);
  if (route === "emails") return !id.startsWith("campaigns/");
  return true;
}

/** What a chat is about. Tia picks one when she names it (chatName.ts); "other" goes under Recents. */
export const TOPICS = ["campaigns", "emails", "forms", "social", "blog", "audiences", "other"] as const;
export type Topic = (typeof TOPICS)[number];
export const isTopic = (v: unknown): v is Topic => (TOPICS as readonly unknown[]).includes(v);

type GroupKey = "pinned" | Exclude<Topic, "other"> | "recents";
export const GROUP_LABEL: Record<GroupKey, string> = {
  pinned: "Pinned",
  campaigns: "Campaign planning",
  emails: "Email writing",
  forms: "Form building",
  social: "Social posts",
  blog: "Blog writing",
  audiences: "Audience lists",
  recents: "Recents",
};

type Groupable = { title: string; updatedAt: string; topic?: Topic | null; pinnedAt?: string | null; place?: { route?: string; title?: string } | null };

/** The topic Tia gave the chat or, until she names it, the page it started on. */
function topicOf(c: Groupable): Exclude<GroupKey, "pinned"> {
  if (c.topic) return c.topic === "other" ? "recents" : c.topic;
  const route = c.place?.route;
  return isTopic(route) && route !== "other" ? route : "recents";
}

/**
 * Chats in groups, the way Arrowsterr lists them: Pinned (last pinned first), then a group for each topic with the one
 * used last on top, then Recents. Newest first inside each. A search keeps the chats whose name or page has every word.
 */
export function groupChats<T extends Groupable>(chats: T[], q = ""): { key: GroupKey; label: string; rows: T[] }[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = chats
    .filter((c) => {
      const hay = `${c.title} ${c.place?.title ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const pinned = shown.filter((c) => c.pinnedAt).sort((a, b) => b.pinnedAt!.localeCompare(a.pinnedAt!));
  // A Map keeps the order groups were first met in: the newest chat's group comes first.
  const groups = new Map<GroupKey, T[]>();
  for (const c of shown) {
    if (c.pinnedAt) continue;
    const key = topicOf(c);
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const recents = groups.get("recents") ?? [];
  groups.delete("recents");
  return [["pinned", pinned] as const, ...groups, ["recents", recents] as const].filter(([, rows]) => rows.length).map(([key, rows]) => ({ key, label: GROUP_LABEL[key], rows }));
}
