// What an import adds (docs/transactional-newsletter-v4-plan.md K10, supabase/migrations/202): tags on every row (by
// default "Imported" and the day), and Blank cells clear fields: which of the picked columns a blank cell clears on the
// person (contacts_blank_clear). By default a blank cell leaves the field as it was.

import { fieldKey, type Field } from "./csv.ts";

export type BlankClear = { cols: string[]; custom: string[] };

/** Columns a blank cell can clear: built-in ones by name, custom ones by their field key. */
const COLS: Partial<Record<Field, string[]>> = {
  first_name: ["first_name"],
  last_name: ["last_name"],
  full_name: ["first_name", "last_name"],
  phone: ["phone"],
  title: ["title"],
  country: ["country"],
};

/** What blank cells clear for a file's picked columns. */
export function blankClear(head: string[], fields: Field[]): BlankClear {
  const cols = [...new Set(fields.flatMap((f) => COLS[f] ?? []))];
  const custom = [...new Set(fields.flatMap((f, i) => (f === "custom" ? [fieldKey(head[i] ?? "")] : [])))];
  return { cols, custom };
}

export const MAX_TAGS = 20;
const TAG_MAX = 60;

/** The tag every import gets unless it's taken off: "Imported Dec 15 2026". No comma: the box splits tags on them. */
export const importTag = (d = new Date()) => `Imported ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }).replace(",", "")}`;

/** Tag names cleaned: trimmed, cut to 60 characters, repeats (any case) left out, 20 at most. */
export function cleanTags(names: unknown): string[] {
  if (!Array.isArray(names)) return [];
  const seen = new Set<string>();
  return names
    .filter((n): n is string => typeof n === "string")
    .map((n) => n.trim().slice(0, TAG_MAX))
    .filter((n) => {
      const k = n.toLowerCase();
      if (!n || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, MAX_TAGS);
}
