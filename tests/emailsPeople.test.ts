// Pasted people for a list (src/lib/emails/people.ts): one a line with optional names, any of the usual separators,
// "Name <email>", cleaned the way forms clean addresses; bad, repeated and throwaway emails left out and counted;
// shared inboxes kept and counted.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanPeople, parsePeople, type FieldType } from "../src/lib/emails/people.ts";
import { isRoleAddress } from "../src/lib/emails/role.ts";

test("one person a line; names optional; bad and repeated lines counted", () => {
  const r = parsePeople("ana@acme.io, Ana, Diaz\nBen@Acme.io\tBen\n\nnot an email\nana@ACME.io\n\"Cy Park\" <cy@acme.io>\nd@x;Dee");
  assert.deepEqual(r.rows, [
    { email: "ana@acme.io", email_clean: "ana@acme.io", email_class: "work", first_name: "Ana", last_name: "Diaz" },
    { email: "Ben@Acme.io", email_clean: "ben@acme.io", email_class: "work", first_name: "Ben" },
    { email: "cy@acme.io", email_clean: "cy@acme.io", email_class: "work" },
  ]);
  assert.equal(r.skipped, 3, "the bad line, the repeat and d@x");
});

test("disposable addresses are left out; shared inboxes stay and are counted; forms' cleaning applies", () => {
  const r = parsePeople("ana@mailinator.com\ninfo@acme.io\nsales+eu@acme.io\nj.doe+news@gmail.com\njdoe@gmail.com\nben@gmail.com");
  assert.equal(r.disposable, 1);
  assert.equal(r.role, 2);
  assert.deepEqual(r.rows.map((x) => [x.email_clean, x.email_class]), [["info@acme.io", "role"], ["sales@acme.io", "role"], ["jdoe@gmail.com", "free"], ["ben@gmail.com", "free"]]);
  assert.equal(r.skipped, 1, "jdoe@gmail.com is the same person as j.doe+news@gmail.com");
  assert.ok(isRoleAddress("Info@acme.io") && isRoleAddress("sales+eu@acme.io") && !isRoleAddress("ana@acme.io"));
});

test("custom values land in their field's type; ones that don't fit are left out and counted", () => {
  const types = [
    { key: "day", type: "date", options: [] },
    { key: "seats", type: "number", options: [] },
    { key: "vip", type: "checkbox", options: [] },
    { key: "plan", type: "select", options: ["Pro", "Free"] },
    { key: "note", type: "text", options: [] },
  ] as FieldType[];
  const read = (key: string, values: string[]) => {
    const r = cleanPeople(values.map((v, i) => ({ email: `p${i}@acme.io`, fields: { [key]: v } })), types);
    return [r.rows.map((x) => x.fields?.[key]), r.unread];
  };
  assert.deepEqual(read("day", ["03/31/2028", "1/2/28", "2027-05-01", "soon"]), [["2028-03-31", "2028-01-02", "2027-05-01", undefined], 1]);
  assert.deepEqual(read("day", ["31/03/2028", "01/02/2028"]), [["2028-03-31", "2028-02-01"], 0], "one first number over 12: the column writes the day first");
  assert.deepEqual(read("day", ["31.12.2027", "02/30/2028"])[0], ["2027-12-31", undefined], "30 February isn't a day");
  assert.deepEqual(read("seats", ["1,200", "$1,200.50", "1.200,50", "1,5", "many"]), [[1200, 1200.5, 1200.5, 1.5, undefined], 1]);
  assert.deepEqual(read("vip", ["Yes", "no", "1", "maybe"]), [[true, false, true, undefined], 1]);
  assert.deepEqual(read("plan", ["pro", "Platinum"]), [["Pro", undefined], 1]);
  assert.deepEqual(read("note", ["1,200"]), [["1,200"], 0]);
  // What didn't fit keeps an import that clears blank cells from wiping it.
  assert.deepEqual(cleanPeople([{ email: "a@acme.io", fields: { seats: "many" } }], types).rows[0]!.unread, ["f.seats"]);
});
