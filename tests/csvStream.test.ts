import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCsv } from "../src/lib/emails/csv.ts";
import { CsvStream, eachCsvRows, personFrom } from "../src/lib/emails/csvStream.ts";

/** Many small pieces: how many, and how far apart the cuts are. */
const PIECES = 30;
const STRIDE = 3;
/** The first byte of "é" in UTF-8. */
const E_ACUTE_LEAD = 0xc3;

const SAMPLE = '﻿Email;First name;Notes\r\nana@acme.com;Ana;"likes ""cake""; and pie"\r\n\r\nben@acme.com;Ben;"two\nlines"\r\n"cy@acme.com";Cy;';

/** The rows the stream gives when the text is cut at these places. */
function streamed(text: string, cuts: number[]): string[][] {
  const csv = new CsvStream();
  const edges = [0, ...cuts, text.length];
  const pieces = edges.slice(1).map((end, i) => text.slice(edges[i], end));
  return [...pieces.flatMap((p) => csv.push(p)), ...csv.end()];
}

test("a file read in pieces gives the same rows as read whole, wherever the pieces are cut", () => {
  const whole = parseCsv(SAMPLE);
  const expected = [whole.head, ...whole.rows];
  // Every single cut, so a piece ends inside a quoted value, between \r and \n, and on an escaped quote.
  Array.from({ length: SAMPLE.length - 1 }, (_, i) => i + 1).map((cut) => assert.deepEqual(streamed(SAMPLE, [cut]), expected, `cut at ${cut}`));
  // Many small pieces.
  assert.deepEqual(streamed(SAMPLE, Array.from({ length: PIECES }, (_, i) => i * STRIDE + 1)), expected);
});

test("the delimiter comes from the header line, even when that line arrives in pieces", () => {
  assert.deepEqual(streamed("a\tb\n1\t2\n", [1, "a\t".length]), [["a", "b"], ["1", "2"]]);
  assert.deepEqual(streamed("email\nx@y.com", []), [["email"], ["x@y.com"]]);
});

test("a person from a row follows the selected fields", () => {
  const p = personFrom(["Email", "Name", "Plan"], ["email", "full_name", "custom"], ["ana@acme.com", "Ana Maria Lopez", "Pro"]);
  assert.deepEqual(p, { email: "ana@acme.com", first_name: "Ana", last_name: "Maria Lopez", fields: { plan: "Pro" } });
});

test("bytes split inside a character are decoded whole", async () => {
  const bytes = new TextEncoder().encode("email,name\nzoé@acme.com,Zoé\n");
  // Cut inside the two bytes of "é".
  const at = bytes.indexOf(E_ACUTE_LEAD) + 1;
  const pieces = [bytes.slice(0, at), bytes.slice(at)];
  const rows: string[][] = [];
  await eachCsvRows(async () => pieces.shift() ?? null, async (r) => void rows.push(...r));
  assert.deepEqual(rows, [["email", "name"], ["zoé@acme.com", "Zoé"]]);
});

test("a file saved by Excel as UTF-16 or Windows-1252 is read as it was written", async () => {
  const text = "email;name\nzoe@acme.com;Zoé Müller\n";
  const read = async (bytes: Uint8Array) => {
    const rows: string[][] = [];
    // Two pieces, cut inside a UTF-16 character.
    const cut = bytes.length - 5;
    const pieces = [bytes.slice(0, cut), bytes.slice(cut)];
    await eachCsvRows(async () => pieces.shift() ?? null, async (r) => void rows.push(...r));
    return rows;
  };
  const expected = [["email", "name"], ["zoe@acme.com", "Zoé Müller"]];
  assert.deepEqual(await read(new Uint8Array(Buffer.from(text, "latin1"))), expected);
  assert.deepEqual(await read(new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]))), expected);
});
