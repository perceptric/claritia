import { cleanEmail, isRejected } from "../email/address.ts";
import { typoFix } from "../email/check.ts";
import { countryCode } from "../contacts/fields.ts";
import { customValue, type CustomField } from "../records/fields.ts";
import { MAX_CUSTOM } from "./csv.ts";

// People for a list (src/app/api/emails/import), pasted one a line ("email, first name, last name", split by commas,
// tabs or semicolons; "Name <email>" works too) or from a CSV file matched in the browser (src/lib/emails/csv.ts).
// Addresses are cleaned the way forms clean them, so a person who filled a form and is imported later stays one
// person. Bad and repeated emails are counted and left out, and so are throwaway addresses (disposable domains,
// docs/email-studio-plan.md Part 10); shared inboxes (info@, sales@) are counted and kept, marked by their class.
// Custom fields keep up to 50 values a person, keys as csv.ts makes them. `unread` names what was given but couldn't be
// used, so an import that clears blank cells leaves those details alone (contacts_blank_clear, 257). A field with a type
// takes its values in that type ("03/31/2028" is 2028-03-31, "1,200" is 1200, "Yes" is true), so filters compare them;
// one that can't be read is left out and counted.

export type Pasted = { email: string; email_clean: string; email_class: string; first_name?: string; last_name?: string; phone?: string; title?: string; country?: string; fields?: Record<string, unknown>; unread?: string[] };
export type Given = { email?: unknown; first_name?: unknown; last_name?: unknown; phone?: unknown; title?: unknown; country?: unknown; fields?: unknown };
export type Cleaned = { rows: Pasted[]; skipped: number; disposable: number; role: number; fixed: number; /** Values that couldn't be read. */ unread: number };
/** A custom field's type, as the import needs it. */
export type FieldType = Pick<CustomField, "key" | "type" | "options">;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// A day as people type it: "03/31/2028", "31.3.2028" or "31-3-28". https://regex101.com/?flavor=javascript&regex=%5E(%5Cd%7B1%2C2%7D)(%5B%2F.-%5D)(%5Cd%7B1%2C2%7D)%5C2(%5Cd%7B4%7D%7C%5Cd%7B2%7D)%5Cb&testString=03%2F31%2F2028
const TYPED_DAY = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})\b/;
// "1.200,50" and "1,5": a comma before the decimals. https://regex101.com/?flavor=javascript&regex=%2C%5Cd%7B1%2C2%7D%24&testString=1.200%2C50
const DECIMAL_COMMA = /,\d{1,2}$/;
const NUMBERS = new Set<string>(["number", "currency", "percent"]);
const MONTHS = 12;

/** Whether this column writes the day first: with dots, or once a first number is too big for a month. */
const dayFirst = (values: unknown[]) =>
  values.some((v) => {
    const m = TYPED_DAY.exec(String(v ?? "").trim());
    return !!m && (m[2] === "." || Number(m[1]) > MONTHS);
  });

function isoDay(raw: string, days: boolean): string {
  const m = TYPED_DAY.exec(raw);
  if (!m) return raw;
  const [month, day] = days ? [m[3]!, m[1]!] : [m[1]!, m[3]!];
  const year = m[4]!.length === 2 ? `20${m[4]}` : m[4]!;
  const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const at = new Date(`${iso}T00:00:00Z`);
  // A day that isn't in the calendar, such as 02/30, can't be read.
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(iso) ? iso : "";
}

/** One cell in its field's type; undefined when it can't be read. */
function typed(f: FieldType, raw: string, days: boolean): unknown {
  if (f.type === "date") return customValue(f, isoDay(raw, days));
  if (NUMBERS.has(f.type) && DECIMAL_COMMA.test(raw)) return customValue(f, raw.replaceAll(".", "").replace(",", "."));
  return customValue(f, raw);
}

export function cleanPeople(given: Given[], types: FieldType[] = []): Cleaned {
  const seen = new Set<string>();
  const rows: Pasted[] = [];
  let skipped = 0;
  let disposable = 0;
  let role = 0;
  let fixed = 0;
  let unreadable = 0;
  const cellsOf = (g: Given) => (g.fields && typeof g.fields === "object" && !Array.isArray(g.fields) ? (g.fields as Record<string, unknown>) : {});
  const typeOf = new Map(types.filter((f) => f.type !== "text").map((f) => [f.key, f]));
  const days = new Map(types.filter((f) => f.type === "date").map((f) => [f.key, dayFirst(given.map((g) => cellsOf(g)[f.key]))]));
  for (const g of given) {
    const address = str(g.email, 320);
    // A misspelled big provider (gmial.com) is fixed before anything else (docs/optimize-plan.md O2).
    const fix = typoFix(address);
    if (fix) fixed++;
    const email = fix ?? address;
    const c = cleanEmail(email);
    if (isRejected(c)) {
      if (c.rejected === "disposable") disposable++;
      else skipped++;
      continue;
    }
    if (!/\.[a-z]{2,}$/i.test(c.clean) || seen.has(c.clean)) {
      skipped++;
      continue;
    }
    seen.add(c.clean);
    if (c.class === "role") role++;
    const first = str(g.first_name, 100);
    const last = str(g.last_name, 100);
    const phone = str(g.phone, 50);
    const title = str(g.title, 120);
    // A two-letter country code, from a code or an English name; other words are left out (contacts keep codes, 033_contacts.sql).
    const cc = str(g.country, 100);
    const country = countryCode(cc) ?? (/^[A-Za-z]{2}$/.test(cc) ? cc.toUpperCase() : "");
    const custom = Object.entries(cellsOf(g))
      .filter(([k, v]) => /^[a-z0-9_]{1,40}$/.test(k) && typeof v === "string" && v.trim())
      .map(([k, v]) => {
        const text = (v as string).trim().slice(0, 500);
        const f = typeOf.get(k);
        return [k, f ? typed(f, text, days.get(k) ?? false) : text] as const;
      });
    const taken = custom.slice(0, MAX_CUSTOM);
    const fields = Object.fromEntries(taken.filter(([, v]) => v !== undefined));
    const lost = taken.filter(([, v]) => v === undefined);
    unreadable += lost.length;
    const unread = [...(cc && !country ? ["country"] : []), ...[...lost, ...custom.slice(MAX_CUSTOM)].map(([k]) => `f.${k}`)];
    rows.push({ email: c.raw, email_clean: c.clean, email_class: c.class ?? "work", ...(first ? { first_name: first } : {}), ...(last ? { last_name: last } : {}), ...(phone ? { phone } : {}), ...(title ? { title } : {}), ...(country ? { country } : {}), ...(Object.keys(fields).length ? { fields } : {}), ...(unread.length ? { unread } : {}) });
  }
  return { rows, skipped, disposable, role, fixed, unread: unreadable };
}

export function parsePeople(text: string): Cleaned {
  const given: Given[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [raw = "", first = "", last = ""] = line.split(/[,\t;]/).map((x) => x.trim().replace(/^"|"$/g, ""));
    given.push({ email: raw.replace(/^.*<([^>]+)>.*$/, "$1").trim(), first_name: first, last_name: last });
  }
  return cleanPeople(given);
}
