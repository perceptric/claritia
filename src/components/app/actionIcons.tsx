// One icon for each action word, so Rename, Move, Delete and the rest look the same on every button and in every
// menu. The shared Button and MoreMenu look an action up here by its label; a label that names no action gets none.

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Ban,
  Box,
  CalendarIcon,
  Check,
  ChevronDown,
  Clock,
  Code,
  Copy,
  Download,
  Eye,
  EyeOff,
  Funnel,
  FolderMove,
  FolderPlus,
  Gear,
  Globe,
  Link,
  LogOut,
  Mail,
  Minus,
  Pause,
  Pencil,
  Pin,
  Play,
  Plug,
  Plus,
  Refresh,
  Save,
  Search,
  Send,
  Shuffle,
  Share,
  Trash,
  Undo,
  Upload,
  UserPlus,
  Users,
  Wand,
  X,
} from "../Icons";
import { AiMark } from "./Ai";

type IconT = (p: { size?: number; className?: string }) => React.ReactNode;

/**
 * Each action's first words and its icon, the longer phrases first so "Send a test" wins over "Send". A label matches
 * when it is the phrase, or starts with it and a space.
 */
const ACTIONS: [string, IconT][] = [
  ["move to folder", FolderMove],
  ["new folder", FolderPlus],
  ["send a test", Send],
  ["send test", Send],
  ["cancel sending", Ban],
  ["clear filters", X],
  ["clear search", X],
  ["try again", Refresh],
  ["check again", Refresh],
  ["check now", Refresh],
  ["start blank", Plus],
  ["show more", ChevronDown],
  ["show less", ChevronDown],
  ["sign in", ArrowRight],
  ["pin", Pin],
  ["unpin", Pin],
  ["sign out", LogOut],
  ["log out", LogOut],
  ["set up", Gear],
  ["open in", ArrowUpRight],
  ["open full editor", ArrowUpRight],
  ["go to", ArrowRight],
  ["save as", Save],
  ["copy to", Copy],
  ["copy link", Link],
  ["remove from", Minus],
  ["add to", Plus],
  ["exclude", Minus],
  ["use this", Check],
  ["use all contacts", Users],
  ["choose another", Refresh],
  ["paste contacts", Pencil],
  ["describe", AiMark],
  ["write", AiMark],
  ["ask tia", AiMark],
  ["build", Wand],
  ["add", Plus],
  ["new", Plus],
  ["create", Plus],
  ["make", Plus],
  ["invite", UserPlus],
  ["open", ArrowUpRight],
  ["view", Eye],
  ["preview", Eye],
  ["show", Eye],
  ["hide", EyeOff],
  ["edit", Pencil],
  ["rename", Pencil],
  ["change", Pencil],
  ["duplicate", Copy],
  ["copy", Copy],
  ["move", FolderMove],
  ["delete", Trash],
  ["remove", Trash],
  ["discard", Trash],
  ["archive", Box],
  ["pause", Pause],
  ["resume", Play],
  ["start", Play],
  ["run", Play],
  ["test", Send],
  ["send", Send],
  ["resend", Send],
  ["email", Mail],
  ["schedule", Clock],
  ["book", CalendarIcon],
  ["publish", Globe],
  ["unpublish", EyeOff],
  ["share", Share],
  ["embed", Code],
  ["export", Download],
  ["download", Download],
  ["import", Upload],
  ["upload", Upload],
  ["save", Save],
  ["apply", Check],
  ["done", Check],
  ["confirm", Check],
  ["approve", Check],
  ["ok", Check],
  ["allow", Check],
  ["accept", Check],
  ["verify", Check],
  ["check", Check],
  ["cancel", X],
  ["close", X],
  ["clear", X],
  ["dismiss", X],
  ["reject", X],
  ["skip", ArrowRight],
  ["continue", ArrowRight],
  ["next", ArrowRight],
  ["back", ArrowLeft],
  ["previous", ArrowLeft],
  ["undo", Undo],
  ["restore", Undo],
  ["reset", Undo],
  ["retry", Refresh],
  ["fix", Wand],
  ["load more", ArrowDown],
  ["merge", Shuffle],
  ["switch", Shuffle],
  ["leave", ArrowRight],
  ["turn off", EyeOff],
  ["revoke", Ban],
  ["keep", Check],
  ["not a duplicate", X],
  ["reload", Refresh],
  ["refresh", Refresh],
  ["reconnect", Refresh],
  ["reopen", Undo],
  ["reimport", Refresh],
  ["replace", Refresh],
  ["rotate", Refresh],
  ["migrate", FolderMove],
  ["install", Plug],
  ["sync", Refresh],
  ["connect", Plug],
  ["disconnect", Plug],
  ["unlink", Link],
  ["link", Link],
  ["manage", Gear],
  ["settings", Gear],
  ["upgrade", ArrowUp],
  ["filter", Funnel],
  ["search", Search],
  ["select", Check],
  ["block", Ban],
  ["unblock", Check],
];

/** The icon for an action's label ("Send a test", "Saving…"), or null when it names none. */
export function actionIcon(label: string): IconT | null {
  const l = label.trim().toLowerCase();
  // "Saving…" and "Sending…" are Save and Send at work: try the word before "ing" with and without its final e.
  const stem = l.endsWith("ing…") || l.endsWith("ing") ? l.split(" ")[0]!.replace("…", "").slice(0, -"ing".length) : "";
  const forms = [l, stem, stem && `${stem}e`].filter(Boolean);
  const hit = ACTIONS.find(([phrase]) => forms.some((f) => f === phrase || f.startsWith(`${phrase} `)));
  return hit ? hit[1] : null;
}

/** The text of a label made only of words, or "" when it holds an element (an icon already, or a logo). */
export function plainText(children: React.ReactNode): string {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) {
    const parts = children.filter((c) => c !== null && c !== undefined && c !== false && c !== "");
    return parts.every((c) => typeof c === "string" || typeof c === "number") ? parts.join("") : "";
  }
  return "";
}

/** A menu row's action icon, or a blank of the same width so the labels line up. */
export function MenuIcon({ label, danger }: { label: string; danger?: boolean }) {
  return actionGlyph(label, MENU_ICON, danger ? "text-rose" : "text-muted") ?? <span className="w-3.5 shrink-0" />;
}

const MENU_ICON = 14;

/** The action icon for a label, drawn at a size, or null when the label isn't an action. */
export function actionGlyph(label: string, size: number, className?: string): React.ReactNode {
  const Icon = actionIcon(label);
  return Icon ? <Icon size={size} className={className} /> : null;
}
