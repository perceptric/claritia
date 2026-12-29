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

// "Row 3 has a quotation mark" matches; "Row 30 has" doesn't. https://regex101.com/?flavor=javascript&regex=%5ERow%203%20&testString=Row%203%20has%20a%20quotation%20mark
const ROW_3 = /^Row 3 /;

test("a quote that never closes, or closes at another row's quote, names its row instead of swallowing the rest", () => {
  const open = 'Email,Company\na@x.io,Acme\nb@x.io,"Acme Inc\nc@x.io,Bolt\nd@x.io,Crane';
  const crossed = 'Email,Company\na@x.io,Acme\nb@x.io,"Acme Inc\nc@x.io,"Bolt, Inc"\nd@x.io,Crane';
  [open, crossed].map((text) => {
    assert.throws(() => parseCsv(text), { message: ROW_3 });
    // Wherever the file is cut.
    Array.from({ length: text.length - 1 }, (_, i) => i + 1).map((cut) => assert.throws(() => streamed(text, [cut]), { message: ROW_3 }, `cut at ${cut}`));
  });
  // The start of a big file, shown while picking its columns, may end inside a value.
  assert.equal(parseCsv(open, true).rows.length, 2);
  // Text after a closed quote on one line is still read as before.
  assert.deepEqual(parseCsv('a,b\n"x" y,z').rows, [["x y", "z"]]);
});

/** The rows of these bytes, read in pieces cut here. */
async function rowsOf(bytes: Uint8Array, cuts: number[]): Promise<string[][]> {
  const edges = [0, ...cuts, bytes.length];
  const pieces = edges.slice(1).map((end, i) => bytes.slice(edges[i], end));
  const rows: string[][] = [];
  await eachCsvRows(async () => pieces.shift() ?? null, async (r) => void rows.push(...r));
  return rows;
}

test("an accent that first shows up late is read in the file's own encoding", async () => {
  const text = "Email,City\na@x.io,Paris\nb@x.io,Orl\u00e9ans\nc@x.io,Besan\u00e7on\n";
  const expected = [["Email", "City"], ["a@x.io", "Paris"], ["b@x.io", "Orl\u00e9ans"], ["c@x.io", "Besan\u00e7on"]];
  const excel = Uint8Array.from(text, (ch) => ch.charCodeAt(0));
  const utf8 = new TextEncoder().encode(text);
  const cutsOf = (b: Uint8Array) => Array.from({ length: b.length - 1 }, (_, i) => i + 1);
  await Promise.all([excel, utf8].flatMap((b) => cutsOf(b).map(async (cut) => assert.deepEqual(await rowsOf(b, [cut]), expected, `cut at ${cut} of ${b.length}`))));
});
