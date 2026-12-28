import { cleanEmail, isRejected } from "../email/address.ts";
import { typoFix } from "../email/check.ts";
import { countryCode } from "../contacts/fields.ts";
import { MAX_CUSTOM } from "./csv.ts";

// People for a list (src/app/api/emails/import), pasted one a line ("email, first name, last name", split by commas,
// tabs or semicolons; "Name <email>" works too) or from a CSV file matched in the browser (src/lib/emails/csv.ts).
// Addresses are cleaned the way forms clean them, so a person who filled a form and is imported later stays one
// person. Bad and repeated emails are counted and left out, and so are throwaway addresses (disposable domains,
// docs/email-studio-plan.md Part 10); shared inboxes (info@, sales@) are counted and kept, marked by their class.
// Custom fields keep up to 50 values a person, keys as csv.ts makes them. `unread` names what was given but couldn't be
// used, so an import that clears blank cells leaves those details alone (contacts_blank_clear, 257).

export type Pasted = { email: string; email_clean: string; email_class: string; first_name?: string; last_name?: string; phone?: string; title?: string; country?: string; fields?: Record<string, string>; unread?: string[] };
export type Given = { email?: unknown; first_name?: unknown; last_name?: unknown; phone?: unknown; title?: unknown; country?: unknown; fields?: unknown };
export type Cleaned = { rows: Pasted[]; skipped: number; disposable: number; role: number; fixed: number };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function cleanPeople(given: Given[]): Cleaned {
  const seen = new Set<string>();
  const rows: Pasted[] = [];
  let skipped = 0;
  let disposable = 0;
  let role = 0;
  let fixed = 0;
  for (const g of given) {
    const typed = str(g.email, 320);
    // A misspelled big provider (gmial.com) is fixed before anything else (docs/optimize-plan.md O2).
    const fix = typoFix(typed);
    if (fix) fixed++;
    const email = fix ?? typed;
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
    const custom =
      g.fields && typeof g.fields === "object" && !Array.isArray(g.fields)
        ? Object.entries(g.fields as Record<string, unknown>)
            .filter(([k, v]) => /^[a-z0-9_]{1,40}$/.test(k) && typeof v === "string" && v.trim())
            .map(([k, v]) => [k, (v as string).trim().slice(0, 500)] as const)
        : [];
    const fields = Object.fromEntries(custom.slice(0, MAX_CUSTOM));
    const unread = [...(cc && !country ? ["country"] : []), ...custom.slice(MAX_CUSTOM).map(([k]) => `f.${k}`)];
    rows.push({ email, email_clean: c.clean, email_class: c.class ?? "work", ...(first ? { first_name: first } : {}), ...(last ? { last_name: last } : {}), ...(phone ? { phone } : {}), ...(title ? { title } : {}), ...(country ? { country } : {}), ...(Object.keys(fields).length ? { fields } : {}), ...(unread.length ? { unread } : {}) });
  }
  return { rows, skipped, disposable, role, fixed };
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
