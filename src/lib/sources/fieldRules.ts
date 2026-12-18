// Field rules for the Salesforce sync (docs/salesforce-hygiene-plan.md H1, 221): one mode per Claritia field.
//   both             the newest change wins either way; Salesforce wins a tie
//   sf_unless_empty  Salesforce wins unless it has nothing, then Claritia fills it
//   sf               Salesforce always wins; Claritia never writes it on a record Salesforce has
//   claritia         Claritia always wins; Salesforce's value is never taken
//   off              neither side touches it
// The database checks the same modes per field (sync_rule_ok).

export type Mode = "both" | "sf_unless_empty" | "sf" | "claritia" | "off";
export type Side = "ours" | "theirs" | "skip";
export type RuleField = { key: string; label: string; mode: Mode; modes: Mode[]; locked?: boolean };

const ANY: Mode[] = ["both", "sf_unless_empty", "sf", "claritia", "off"];
const SALES: Mode[] = ["sf", "sf_unless_empty"];

/** The fields the sheet shows, in order, with their default mode and the modes each can take. */
export const RULE_FIELDS: RuleField[] = [
  { key: "email", label: "Email", mode: "both", modes: ["both"], locked: true },
  { key: "first_name", label: "First name", mode: "sf_unless_empty", modes: ANY },
  { key: "last_name", label: "Last name", mode: "sf_unless_empty", modes: ANY },
  { key: "title", label: "Job title", mode: "sf_unless_empty", modes: ANY },
  { key: "phone", label: "Phone", mode: "sf_unless_empty", modes: ANY },
  { key: "company", label: "Company", mode: "sf_unless_empty", modes: ANY },
  { key: "website", label: "Website", mode: "sf_unless_empty", modes: ANY },
  { key: "country", label: "Country", mode: "sf_unless_empty", modes: ANY },
  { key: "region", label: "State", mode: "sf_unless_empty", modes: ANY },
  { key: "owner_crm", label: "Owner", mode: "sf", modes: SALES },
  { key: "lead_status", label: "Lead status", mode: "sf", modes: SALES },
];

export const MODE_LABEL: Record<Mode, string> = {
  both: "Both ways",
  sf_unless_empty: "Salesforce unless empty",
  sf: "Salesforce always",
  claritia: "Claritia always",
  off: "Off",
};

const DEFAULTS = new Map(RULE_FIELDS.map((f) => [f.key, f.mode]));

/** A field's mode from the saved rules, else its default. Fields with no rule (score, custom fields) return null. */
export function ruleOf(rules: Record<string, Mode> | undefined, target: string): Mode | null {
  const key = target === "name" ? "first_name" : target;
  if (key === "email") return "both";
  const def = DEFAULTS.get(key);
  if (!def) return null;
  const saved = rules?.[key];
  const field = RULE_FIELDS.find((f) => f.key === key);
  return saved && field?.modes.includes(saved) ? saved : def;
}

const empty = (v: unknown) => v == null || (typeof v === "string" && v.trim() === "");

/**
 * Which value a field keeps when Salesforce sent a change. `ourAt` and `theirAt` are when each side last changed it
 * (ms, null when unknown); with no time on our side, Salesforce's change is the newer one.
 */
export function pick(mode: Mode, ours: unknown, theirs: unknown, ourAt: number | null, theirAt: number | null): Side {
  if (mode === "off") return "skip";
  if (mode === "claritia") return "ours";
  if (mode === "sf") return "theirs";
  if (mode === "sf_unless_empty") return empty(theirs) && !empty(ours) ? "ours" : "theirs";
  if (ourAt == null || theirAt == null) return "theirs";
  return ourAt > theirAt ? "ours" : "theirs";
}

/**
 * Whether a push writes this field. A new record gets every field that isn't off. A record Salesforce has gets
 * Claritia's value only where the mode lets Claritia win: both, Claritia always, or Salesforce unless empty when
 * Salesforce's copy (`theirs`, the value both sides last agreed on) is empty.
 */
export function goesOut(mode: Mode | null, existing: boolean, theirs: unknown): boolean {
  if (mode === null) return true;
  if (mode === "off") return false;
  if (!existing) return true;
  if (mode === "sf") return false;
  if (mode === "sf_unless_empty") return empty(theirs);
  return true;
}
