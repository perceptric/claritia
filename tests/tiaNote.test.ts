import assert from "node:assert/strict";
import { test } from "node:test";
import { noteParts } from "../src/lib/campaigns/note.ts";

test("Tia's note reads as one line and what to check, with no marks and no list of what she made", () => {
  assert.deepEqual(noteParts("wrote the invite as a draft.\nCheck: the price, $490\nCheck: where the button opens\nMade: Email Invite"), { summary: "Wrote the invite as a draft.", checks: ["The price, $490", "Where the button opens"], more: [] });
});
test("a note from before reads the same way", () => {
  const old = "I wrote three emails.\n\n**Email 1 (Tue 29 Dec):** the offer\n- **Email 2:** the week\n\nTo check:\n- The link for \"Order the audit\"\n- [The form](https://a.b/c)\nMade: Email Email 1: The offer";
  assert.deepEqual(noteParts(old), { summary: "I wrote three emails.", checks: ["The link for \"Order the audit\"", "The form"], more: ["Email 1 (Tue 29 Dec): the offer", "Email 2: the week"] });
  assert.deepEqual(noteParts(""), { summary: "", checks: [], more: [] });
});
