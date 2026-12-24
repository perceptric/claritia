// One icon for each kind of field, so a Domain, an Email or a Name looks the same on every page. The shared Field and
// FieldName look a heading up here by its words, as buttons do in actionIcons.tsx.

import {
  AlignLeft,
  AtSign,
  Bell,
  Bolt,
  BookOpen,
  Box,
  Branch,
  Building,
  CalendarIcon,
  Card,
  CheckCircle,
  CheckSquare,
  CircleDot,
  Clock,
  Code,
  Columns,
  Contact,
  CornerDownLeft,
  Cursor,
  Eye,
  FileText,
  Flag,
  Folder,
  FormIcon,
  Funnel,
  Gauge,
  Gear,
  Globe,
  Grid,
  Hash,
  History,
  Hourglass,
  ImageIcon,
  Info,
  Key,
  Layers,
  Link,
  ListIcon,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  Message,
  Moon,
  Palette,
  Pencil,
  Percent,
  Phone,
  Plug,
  Radar,
  Send,
  Signpost,
  Star,
  Store,
  Tag,
  Target,
  TypeIcon,
  User,
  Users,
  Video,
} from "../Icons";

type IconT = (p: { size?: number; className?: string }) => React.ReactNode;

/** The words of a field's heading and its icon, in order: the first one found in the heading wins, so "from address"
 * comes before "address" and "ad account" before "account". */
const FIELDS: [string, IconT][] = [
  // Who
  ["team name", Users],
  ["from name", User],
  ["first name", User],
  ["last name", User],
  ["username", User],
  ["read-only user", User],
  ["user", User],
  ["role", User],
  ["company", Building],
  ["workspace", Building],
  ["job title", Contact],
  ["people", Users],
  ["enrollment", Users],
  ["recipients", Users],
  ["visibility", Eye],
  ["contacts", Users],
  // Ways in
  ["password", Lock],
  ["permissions", Lock],
  ["private key", Key],
  ["key", Key],
  ["token", Key],
  ["secret", Key],
  // Email
  ["marketing emails per contact", Gauge],
  ["preview text", Eye],
  ["email subject", AlignLeft],
  ["subject", AlignLeft],
  ["from address", AtSign],
  ["reply-to", CornerDownLeft],
  ["replies", CornerDownLeft],
  ["answer", CornerDownLeft],
  ["physical address", MapPin],
  ["send to", Send],
  ["destination", Send],
  ["publish to", Send],
  ["post in", Hash],
  ["quiet hours", Moon],
  ["time zone", Clock],
  ["developer email", Mail],
  // Places
  ["blog collection", BookOpen],
  ["store", Store],
  ["domain", Globe],
  ["website", Globe],
  ["site", Globe],
  ["sites", Globe],
  ["embedded on", Globe],
  ["host", Globe],
  ["dns", Globe],
  ["record", Globe],
  ["country", Flag],
  ["region", MapPin],
  ["location", MapPin],
  ["address", Link],
  ["url", Link],
  ["link", Link],
  ["links", Link],
  // Things
  ["ad account", Megaphone],
  ["accounts", Users],
  ["account", Building],
  ["environment", Layers],
  ["bucket", Folder],
  ["mode", Gear],
  ["medium", Radar],
  ["campaign", Megaphone],
  ["source", Signpost],
  ["test with", Percent],
  ["share on a", Percent],
  ["metric", Star],
  ["expires", Hourglass],
  ["wait", Hourglass],
  ["until", Hourglass],
  ["between", Hourglass],
  ["days", CalendarIcon],
  ["date", CalendarIcon],
  ["ends", CalendarIcon],
  ["hours", Clock],
  ["time", Clock],
  ["at", Clock],
  ["phone number", Phone],
  ["phone", Phone],
  ["whatsapp sender", Phone],
  ["port", Plug],
  ["database", Layers],
  ["warehouse", Layers],
  ["project", Folder],
  ["folder", Folder],
  ["notes", Pencil],
  ["note", Pencil],
  ["closed message", Message],
  ["message", Message],
  ["use case", Message],
  ["category", Layers],
  ["industry", Building],
  ["checkbox", CheckSquare],
  ["choices", CheckSquare],
  ["ready", CheckCircle],
  ["lists", ListIcon],
  ["list", ListIcon],
  ["tags", Tag],
  ["tag", Tag],
  ["topic", Hash],
  ["channel", Hash],
  ["image", ImageIcon],
  ["pictures", ImageIcon],
  ["status", CircleDot],
  ["created by", User],
  ["thread", Message],
  ["logo", ImageIcon],
  ["video", Video],
  ["color", Palette],
  ["columns", Columns],
  ["size", Columns],
  ["width", Columns],
  ["price", Card],
  ["currency", Card],
  ["amount", Card],
  ["qr code", Grid],
  ["type", Grid],
  ["style", Palette],
  ["appearance", Palette],
  ["design", Palette],
  ["pages", FileText],
  ["data", Code],
  ["paste where", Code],
  ["code", Code],
  ["trigger", Bolt],
  ["event", Bell],
  ["events", Bell],
  ["result", Branch],
  ["only when", Funnel],
  ["then on", Target],
  ["activity", History],
  ["button", Cursor],
  ["preview", Eye],
  ["opens", Clock],
  ["display condition", Eye],
  ["tool", Box],
  ["forms", FormIcon],
  ["form", FormIcon],
  ["page", FileText],
  ["template", FileText],
  ["details to include", Pencil],
  ["component", Box],
  ["class", Code],
  ["segment", Funnel],
  ["group", Folder],
  ["chat", Message],
  ["view", Eye],
  ["details", ListIcon],
  ["field", Columns],
  ["emails", Mail],
  ["email", Mail],
  ["from", User],
  ["to", Send],
  ["id", Hash],
  ["sid", Hash],
  ["number", Hash],
  // The business map
  ["offers", Box],
  ["audiences", Users],
  ["problems", Flag],
  ["proof", CheckCircle],
  ["competitors", Building],
  ["goals", Target],
  // Words
  ["headline", TypeIcon],
  ["heading", TypeIcon],
  ["title", TypeIcon],
  ["name", TypeIcon],
  ["text", AlignLeft],
  ["description", AlignLeft],
  ["about", Info],
  ["use cases", Star],
  ["as", Eye],
];

// Everything that isn't a letter, a digit or a hyphen, so words match whole. Matches "(" in "Region (us or eu)"; not
// the hyphen in "Reply-to". https://regex101.com/?regex=%5B%5Ea-z0-9-%5D%2B&testString=region%20(us%20or%20eu)
const BETWEEN = /[^a-z0-9-]+/g;

/** The icon for a field's heading, or null when no word in it is known. */
export function fieldIcon(label: string): IconT | null {
  const words = ` ${label.toLowerCase().replace(BETWEEN, " ").trim()} `;
  return FIELDS.find(([w]) => words.includes(` ${w} `))?.[1] ?? null;
}

const SIZE = 14;

/** The icon drawn, or `fallback` for a heading with no word we know. */
const fieldGlyph = (label: string, fallback: IconT, size: number, className: string) => (fieldIcon(label) ?? fallback)({ size, className });

/** A field's heading: its icon, then its words. A heading with no word we know gets lines of text. */
export function FieldName({ children, className = "" }: { children: string; className?: string }) {
  return (
    <span className={`flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-body ${className}`}>
      {fieldGlyph(children, AlignLeft, SIZE, "text-muted")}
      <span className="min-w-0 break-words">{children}</span>
    </span>
  );
}

const IN_BOX = 16;

/** An icon inside a box named by the page's title, so it has no heading of its own. The box makes room for it
 * with `pl-10`. `tall`: a box of several lines, with the icon beside the first. */
export function BoxIcon({ label, tall = false, children }: { /** What's asked, for its icon. */ label: string; tall?: boolean; children: React.ReactNode }) {
  return (
    <span className={`relative flex w-full min-w-0 ${tall ? "" : "items-center"}`}>
      {children}
      {fieldGlyph(label, Pencil, IN_BOX, `pointer-events-none absolute left-3.5 text-faint ${tall ? "top-3.5" : ""}`)}
    </span>
  );
}
