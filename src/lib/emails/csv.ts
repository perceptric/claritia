// CSV files for Audiences › Import (docs/email-studio-plan.md, the Brew comparison, step 2). Read in the browser: the
// delimiter (comma, semicolon or tab) from the header line, quoted values with commas, quotes and line breaks inside,
// and Excel's byte-order mark. Each column is matched to a field by its header, and a person can change the match.

import { UserError } from "../errors.ts";

export type Csv = { head: string[]; rows: string[][] };
export type Field = "email" | "first_name" | "last_name" | "full_name" | "phone" | "title" | "country" | "custom" | "skip";
export type Person = { email: string; first_name?: string; last_name?: string; phone?: string; title?: string; country?: string; fields?: Record<string, string> };

export const FIELD_LABEL: Record<Field, string> = { email: "Email", first_name: "First name", last_name: "Last name", full_name: "Full name", phone: "Phone", title: "Title", country: "Country", custom: "Custom field", skip: "Exclude" };
export const MAX_ROWS = 5000;
/** Custom fields one import may fill. */
export const MAX_CUSTOM = 50;

/** The file stops making sense at this row, counted from the header as 1: everything after it would go into one cell. */
export const badQuote = (row: number) => new UserError(`Row ${row.toLocaleString("en-US")} has a quotation mark that doesn't close. Fix that row, then import the file again.`);

/**
 * Whether a value that just closed was opened by a stray quote: it ran over a line break, and what follows isn't the
 * next cell. `"Acme\nben@acme.io,"` followed by `B` in `"Acme\nben@acme.io,"Beta"` is one; `"two\nlines",` isn't.
 */
export const strayQuote = (value: string, next: string | undefined, sep: string) => value.includes("\n") && next !== undefined && next !== sep && next.trim() !== "";

/** `cut`: only the start of a file, so a value left open at its end is just cut short. */
export function parseCsv(raw: string, cut = false): Csv {
  const text = raw.replace(/^﻿/, "");
  const first = text.slice(0, text.search(/\r?\n/) === -1 ? text.length : text.search(/\r?\n/));
  const count = (ch: string) => first.split(ch).length - 1;
  const sep = [",", ";", "\t"].sort((a, b) => count(b) - count(a))[0]!;
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let quoted = false;
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        if (strayQuote(cur, text[i + 1], sep)) throw badQuote(line);
        quoted = false;
      } else cur += ch;
    } else if (ch === '"' && cur.trim() === "") {
      quoted = true;
      cur = "";
    } else if (ch === sep) {
      row.push(cur.trim());
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur.trim());
      cur = "";
      if (row.some((x) => x !== "")) rows.push(row);
      row = [];
      line++;
    } else cur += ch;
  }
  if (quoted && !cut) throw badQuote(line);
  row.push(cur.trim());
  if (row.some((x) => x !== "")) rows.push(row);
  const head = (rows.shift() ?? []).map((h, i) => h || `Column ${i + 1}`);
  return { head, rows };
}

/** A field for each column from its header; a field already taken goes to the later column as a custom field.
 *  Columns past the most custom fields an import takes are left out. */
export function guessFields(head: string[]): Field[] {
  const one = (h: string): Field => {
    const s = h.toLowerCase().replace(/[^a-z]/g, "");
    if (/^(e?mail|emailaddress|mailaddress|workemail|primaryemail)$/.test(s) || (/email/.test(s) && !/opt|consent|status|type/.test(s))) return "email";
    if (/^(firstname|first|givenname|forename|fname)$/.test(s)) return "first_name";
    if (/^(lastname|last|surname|familyname|lname)$/.test(s)) return "last_name";
    if (/^(name|fullname|contactname|clientname)$/.test(s)) return "full_name";
    if (/phone|mobile|cell|tel/.test(s)) return "phone";
    if (/^(title|jobtitle|role|position)$/.test(s)) return "title";
    if (/^(country|countrycode)$/.test(s)) return "country";
    return "custom";
  };
  const seen = new Set<Field>();
  let custom = 0;
  return head.map((h) => {
    const f = one(h);
    if (f !== "custom" && !seen.has(f)) {
      seen.add(f);
      return f;
    }
    custom += 1;
    return custom > MAX_CUSTOM ? "skip" : "custom";
  });
}

/** The header with each custom column named by its field's key (import_fields gives them in order), so its values go there. */
export function keyedHead(head: string[], fields: Field[], keys: string[]): string[] {
  let at = 0;
  return head.map((h, i) => (fields[i] === "custom" ? (keys[at++] ?? h) : h));
}

// A field's key already (audience_field_save makes them). Matches "plan_2"; rejects "Plan".
// https://regex101.com/?flavor=javascript&regex=%5E%5Ba-z%5D%5Ba-z0-9_%5D%7B0%2C39%7D%24&testString=plan_2
const KEY = /^[a-z][a-z0-9_]{0,39}$/;
/** A header as a custom field's key: lower case, words joined by _. A key stays as it is. */
export const fieldKey = (h: string) => KEY.test(h) ? h : h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "field";

/** The people in the file, by the picked fields. Rows without an email column value come out with an empty email. */
export function peopleFrom(csv: Csv, fields: Field[]): Person[] {
  return csv.rows.slice(0, MAX_ROWS).map((r) => {
    const p: Person = { email: "" };
    const custom: Record<string, string> = {};
    fields.forEach((f, i) => {
      const v = (r[i] ?? "").trim();
      if (!v) return;
      if (f === "email") p.email = v;
      else if (f === "first_name") p.first_name = v;
      else if (f === "last_name") p.last_name = v;
      else if (f === "phone") p.phone = v;
      else if (f === "title") p.title = v;
      else if (f === "country") p.country = v;
      else if (f === "full_name") {
        const [a, ...b] = v.split(/\s+/);
        p.first_name ??= a;
        if (b.length) p.last_name ??= b.join(" ");
      } else if (f === "custom") custom[fieldKey(csv.head[i] ?? "")] = v;
    });
    if (Object.keys(custom).length) p.fields = custom;
    return p;
  });
}
