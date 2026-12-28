// CSV files for Audiences › Import (src/lib/emails/csv.ts), and the people they make (src/lib/emails/people.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { guessFields, keyedHead, MAX_CUSTOM, parseCsv, peopleFrom } from "../src/lib/emails/csv.ts";
import { cleanPeople } from "../src/lib/emails/people.ts";

test("quotes, commas, quotes in quotes and line breaks inside a value; Excel's mark; semicolons and tabs", () => {
  const c = parseCsv('﻿Email Address,Name,Notes\r\nana@acme.io,"Diaz, Ana","Said ""hi""\nthen left"\r\n\r\nben@acme.io,Ben Okafor,\n');
  assert.deepEqual(c.head, ["Email Address", "Name", "Notes"]);
  assert.deepEqual(c.rows, [["ana@acme.io", "Diaz, Ana", 'Said "hi"\nthen left'], ["ben@acme.io", "Ben Okafor", ""]]);
  assert.deepEqual(parseCsv("email;first name\ncy@acme.io;Cy").rows, [["cy@acme.io", "Cy"]]);
  assert.deepEqual(parseCsv("email\tfirst name\ndee@acme.io\tDee").rows, [["dee@acme.io", "Dee"]]);
});

test("columns match their fields by header; a second email column becomes a custom field", () => {
  assert.deepEqual(guessFields(["E-mail", "First Name", "Surname", "Mobile", "Membership", "Work email", "Email opt-in"]), ["email", "first_name", "last_name", "phone", "custom", "custom", "custom"]);
  assert.deepEqual(guessFields(["Full name", "email"]), ["full_name", "email"]);
});

test("people from the selected fields: full names split, custom fields keyed, then cleaned like any import", () => {
  const c = parseCsv("Name,Email,Membership Type,Phone\nAna Maria Diaz,ana@gmail.com,Unlimited,512-555-0101\n,info@acme.io,,\nJo,jo@mailinator.com,Drop-in,\nAna,a.na@gmail.com,,\nNo email,,,");
  const people = peopleFrom(c, guessFields(c.head));
  assert.deepEqual(people[0], { email: "ana@gmail.com", first_name: "Ana", last_name: "Maria Diaz", phone: "512-555-0101", fields: { membership_type: "Unlimited" } });
  const r = cleanPeople(people);
  assert.deepEqual(r.rows.map((x) => x.email_clean), ["ana@gmail.com", "info@acme.io"]);
  assert.deepEqual([r.disposable, r.role, r.skipped], [1, 1, 2], "a.na@gmail.com is ana@gmail.com; the last row has no email");
  assert.deepEqual(cleanPeople([{ email: "x@acme.io", fields: { ok: "1", "Bad Key": "2", n: 3 } }]).rows[0]!.fields, { ok: "1" });
});

test("custom columns go to the fields the database gave, so two headers never share one", () => {
  const c = parseCsv("Email,Город,Компания,Notes,Notes\na@acme.io,Москва,ООО,one,two");
  const fields = guessFields(c.head);
  const head = keyedHead(c.head, fields, ["f", "f_2", "notes", "notes_2"]);
  assert.deepEqual(head, ["Email", "f", "f_2", "notes", "notes_2"]);
  assert.deepEqual(peopleFrom({ ...c, head }, fields)[0]!.fields, { f: "Москва", f_2: "ООО", notes: "one", notes_2: "two" });
  const wide = guessFields(["Email", ...Array.from({ length: MAX_CUSTOM + 2 }, (_, i) => `Extra ${i}`)]);
  assert.equal(wide.filter((f) => f === "custom").length, MAX_CUSTOM);
  assert.deepEqual(wide.slice(-2), ["skip", "skip"]);
});

test("a country's name becomes its code; what can't be used is named, never taken for a blank", () => {
  const country = (v: string) => cleanPeople([{ email: "a@acme.io", country: v }]).rows[0]!;
  assert.deepEqual([country("Germany").country, country("us").country, country("UK").country], ["DE", "US", "GB"]);
  assert.deepEqual([country("Narnia").country, country("Narnia").unread], [undefined, ["country"]]);
  assert.equal(country("").unread, undefined);
  const many = Object.fromEntries(Array.from({ length: MAX_CUSTOM + 1 }, (_, i) => [`k${i}`, "v"]));
  const row = cleanPeople([{ email: "a@acme.io", fields: many }]).rows[0]!;
  assert.equal(Object.keys(row.fields!).length, MAX_CUSTOM);
  assert.deepEqual(row.unread, [`f.k${MAX_CUSTOM}`]);
});
