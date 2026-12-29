// CSV read a piece at a time, for files too big to hold at once (docs/conversion-layout-plan.md Part 3). The same
// rules as parseCsv (src/lib/emails/csv.ts): the delimiter (comma, semicolon or tab) from the header line, quoted
// values with commas, quotes and line breaks inside, Excel's byte-order mark, and blank lines left out. A piece can end
// anywhere, inside a quoted value or between \r and \n; the reader carries the rest over to the next piece.

import { sniffEncoding } from "../contacts/csv.ts";
import { badQuote, fieldKey, strayQuote, type Field, type Person } from "./csv.ts";

/** How much text to wait for while looking for the end of the header line. */
const MAX_HEADER = 1_000_000;
/** No real cell is this long: one that is was opened by a stray quote. */
const MAX_CELL = 1_000_000;
const DELIMITERS = [",", ";", "\t"] as const;

// A line break, either kind. Matches "\n" in "a\nb" and "\r\n" in "a\r\nb"; rejects "a b".
// https://regex101.com/?flavor=javascript&regex=%5Cr%3F%5Cn&testString=a%0Ab
const LINE_BREAK = /\r?\n/;

// Excel's byte-order mark at the very start. Matches "﻿email"; rejects "email".
// https://regex101.com/?flavor=javascript&regex=%5E%5CuFEFF&testString=%EF%BB%BFemail
const BOM = /^﻿/;

// Runs of spaces between words of a full name. Matches " " in "Ana Lopez"; rejects "AnaLopez".
// https://regex101.com/?flavor=javascript&regex=%5Cs%2B&testString=Ana%20Lopez
const SPACES = /\s+/;

const firstLine = (text: string): string => text.split(LINE_BREAK)[0] ?? "";
const pickSep = (line: string): string => [...DELIMITERS].sort((a, b) => line.split(b).length - line.split(a).length)[0]!;

export class CsvStream {
  private sep = ",";
  private row: string[] = [];
  private cur = "";
  private quoted = false;
  /** A quote seen as the last character of a piece, inside a quoted value: an escaped quote or the end of the value. */
  private quoteAtEnd = false;
  /** A \r seen as the last character of a piece: a following \n belongs to the same line break. */
  private crAtEnd = false;
  private started = false;
  /** The row being read, the header as 1. */
  private line = 1;
  private pending = "";

  /** The rows completed by this piece. */
  push(piece: string): string[][] {
    if (this.started) return this.read(piece);
    const text = this.pending + piece;
    // The delimiter needs the whole header line: wait for its line break (or the end of the file).
    if (!LINE_BREAK.test(text) && text.length < MAX_HEADER) {
      this.pending = text;
      return [];
    }
    this.pending = "";
    return this.begin(text);
  }

  /** The last row, when the file doesn't end with a line break. */
  end(): string[][] {
    const rest = this.started ? [] : this.begin(this.pending);
    this.pending = "";
    if (this.quoteAtEnd) {
      this.quoted = false;
      this.quoteAtEnd = false;
    }
    if (this.quoted) throw badQuote(this.line);
    const last = [...this.row, this.cur.trim()];
    this.row = [];
    this.cur = "";
    return last.some((x) => x !== "") ? [...rest, last] : rest;
  }

  private begin(raw: string): string[][] {
    const text = raw.replace(BOM, "");
    this.sep = pickSep(firstLine(text));
    this.started = true;
    return this.read(text);
  }

  private endRow(rows: string[][]) {
    this.row.push(this.cur.trim());
    this.cur = "";
    if (this.row.some((x) => x !== "")) rows.push(this.row);
    this.row = [];
    this.line += 1;
  }

  private close(next: string | undefined) {
    if (strayQuote(this.cur, next, this.sep)) throw badQuote(this.line);
    this.quoted = false;
  }

  /** Reads one piece's characters; `skip` passes over the second character of a pair already handled. */
  private read(text: string): string[][] {
    const rows: string[][] = [];
    const chars = Array.from(text);
    let skip = false;
    if (this.crAtEnd) {
      this.crAtEnd = false;
      skip = chars[0] === "\n";
    }
    if (this.quoteAtEnd && !skip) {
      this.quoteAtEnd = false;
      if (chars[0] === '"') {
        this.cur += '"';
        skip = true;
      } else this.close(chars[0]);
    }
    chars.forEach((ch, i) => {
      if (skip) {
        skip = false;
        return;
      }
      const next = chars[i + 1];
      const last = i + 1 === chars.length;
      if (this.quoted) {
        if (ch !== '"') this.cur += ch;
        else if (last) this.quoteAtEnd = true;
        else if (next === '"') {
          this.cur += '"';
          skip = true;
        } else this.close(next);
      } else if (ch === '"' && this.cur.trim() === "") {
        this.quoted = true;
        this.cur = "";
      } else if (ch === this.sep) {
        this.row.push(this.cur.trim());
        this.cur = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && last) this.crAtEnd = true;
        skip = ch === "\r" && next === "\n";
        this.endRow(rows);
      } else this.cur += ch;
    });
    if (this.quoted && this.cur.length > MAX_CELL) throw badQuote(this.line);
    return rows;
  }
}

/** The first byte that isn't a plain letter, digit or sign. */
const ASCII_END = 0x80;
/** The most bytes one character takes in UTF-8. */
const MAX_CHAR = 4;

function joined(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

/** The bytes still waiting when the file ends: UTF-8 when they're whole characters of it. */
function lastWord(held: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(held);
  } catch {
    return new TextDecoder("windows-1252").decode(held);
  }
}

/** One row as a person, by the fields picked for the columns (the same rules as peopleFrom). */
export function personFrom(head: string[], fields: Field[], r: string[]): Person {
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
      const [a, ...b] = v.split(SPACES);
      p.first_name ??= a;
      if (b.length) p.last_name ??= b.join(" ");
    } else if (f === "custom") custom[fieldKey(head[i] ?? "")] = v;
  });
  if (Object.keys(custom).length) p.fields = custom;
  return p;
}

/**
 * Every row of a file read a piece at a time: `read` gives the next piece of bytes (null at the end), and `onRows`
 * takes each piece's finished rows before the next piece is read. The first piece tells the encoding (UTF-8, UTF-16
 * or Windows-1252, what Excel saves), and a character split between two pieces is kept whole. A file that was plain
 * letters so far reads as UTF-8 until its first accent, which may be Windows-1252 after all.
 */
export async function eachCsvRows(read: () => Promise<Uint8Array | null>, onRows: (rows: string[][]) => Promise<void>): Promise<void> {
  let dec: TextDecoder | null = null;
  let plain = true;
  let held = new Uint8Array();
  const csv = new CsvStream();
  const step = async (): Promise<void> => {
    const piece = await read();
    if (!piece) return onRows([...csv.push((dec?.decode() ?? "") + lastWord(held)), ...csv.end()]);
    let bytes = piece;
    if (plain) {
      bytes = joined(held, piece);
      const accent = bytes.findIndex((b) => b >= ASCII_END);
      // An accent cut by the end of the piece looks the same in both: it waits for the next one.
      const cut = accent >= 0 && accent > bytes.length - MAX_CHAR ? accent : bytes.length;
      held = bytes.slice(cut);
      bytes = bytes.slice(0, cut);
      plain = accent < 0 || cut === accent;
      dec = new TextDecoder(sniffEncoding(bytes));
    }
    await onRows(csv.push(dec!.decode(bytes, { stream: true })));
    return step();
  };
  return step();
}
