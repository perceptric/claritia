/** Tia's chats in one list (docs/tia-everywhere.md): where the box shows, and how the Chat page groups chats. */

/** Ask Tia's box floats at the foot of every page but the ones with Tia already on them, and full-page editors. */
export function dockHere(route: string, id: string): boolean {
  if (route === "chat" || route === "campaigns" || route === "social")
    return false;
  if (route === "blog" || route === "forms" || route === "pages")
    return !/^[0-9a-f-]{36}/.test(id);
  if (route === "emails") return !id.startsWith("campaigns/");
  return true;
}

const DAY = 86_400_000;
export const CHAT_GROUPS = [
  "Today",
  "Yesterday",
  "Previous 7 days",
  "Older",
] as const;
export type ChatGroup = (typeof CHAT_GROUPS)[number];

/** The group a chat sits under, by when it last changed. */
export function groupOf(iso: string, now: Date): ChatGroup {
  const start = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const t = new Date(iso).getTime();
  if (t >= start) return "Today";
  if (t >= start - DAY) return "Yesterday";
  if (t >= start - 7 * DAY) return "Previous 7 days";
  return "Older";
}

/** Chats under their groups, newest first, kept to those whose title or place has every searched word. */
export function groupChats<
  T extends {
    title: string;
    updatedAt: string;
    place?: { title?: string } | null;
  },
>(chats: T[], q: string, now: Date): { g: ChatGroup; rows: T[] }[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = chats
    .filter((c) => {
      const hay = `${c.title} ${c.place?.title ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return CHAT_GROUPS.map((g) => ({
    g,
    rows: shown.filter((c) => groupOf(c.updatedAt, now) === g),
  })).filter((x) => x.rows.length);
}
