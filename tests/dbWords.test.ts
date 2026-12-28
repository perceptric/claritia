import assert from "node:assert/strict";
import { test } from "node:test";
import { dbWords } from "../src/lib/dbWords.ts";
import { readdirSync, readFileSync } from "node:fs";
import { domainNote } from "../src/lib/email/domainWords.ts";
import { knownSendError } from "../src/lib/emails/sendErrors.ts";
import { userMessage } from "../src/lib/errors.ts";
import { planRefusal } from "../src/lib/planGate.ts";
import { lockLine } from "../src/lib/plans.ts";

// The database's messages reach the screen in the app's product language (docs/brand.md).

test("the database's messages read in product language", () => {
  const cases: [string, string][] = [
    ["Pick a teammate", "Select a team member"],
    ["Owner: pick a teammate", "Owner: select a team member"],
    ["Name the workflow", "Enter a name for the workflow"],
    ["Name the list, under 80 characters", "Enter a name for the list, under 80 characters"],
    ["Keep the SEO title under 120 characters", "SEO title must be under 120 characters"],
    ["Keep each tag under 80 characters", "Each tag must be under 80 characters"],
    ["Keep replies under 4,000 characters", "Replies must be under 4,000 characters"],
    ["That comment is gone", "This comment no longer exists"],
    ["That web address is taken", "This web address is already in use"],
    ["That domain is already added to a workspace", "This domain is already added to a workspace"],
    ["Another page has that address", "Another page already uses this address"],
    ["Make the workflow live first", "Publish it first"],
    ["Only owners can retry", "Only workspace owners can retry"],
    ["Tag up to 5,000 people at a time", "Tag up to 5,000 contacts at a time"],
    ["Nobody is in that audience", "This audience has no contacts"],
    ["Topic is too long", "Topic is too long"],
  ];
  for (const [a, b] of cases) assert.equal(dbWords(a), b);
});

test("a database message a person sees goes through it; our own errors don't change", () => {
  assert.equal(userMessage({ code: "P0001", message: "Pick a list" }), "Select a list");
});

test("code that acts on a message still knows it in the database's own words", () => {
  assert.equal(knownSendError("Pick who gets it"), "Select recipients.");
  assert.equal(knownSendError("Nobody is in that audience"), "This audience has no contacts.");
  assert.equal(knownSendError("Add a physical address in Settings › Sender"), "Add a physical address in Settings › Sender.");
  assert.equal(knownSendError("The filter uses a deleted list. Edit the filter"), "The filter uses a deleted list. Edit the filter.");
  assert.equal(planRefusal("Routing by answer is on Pro and up."), lockLine("routing"));
  // The checker's note is worded on the screen, so it stays as the checker writes it.
  const note = /"(Resend couldn't reach[^"]*)"/.exec(readFileSync("worker-intel/jobs/email.ts", "utf8"))![1]!;
  assert.match(domainNote(note), /DNS couldn't be reached/);
  // An edit made in two places: the editors look for the words the database raises.
  const sql = readdirSync("supabase/migrations").map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
  for (const [file, words] of [
    ["src/components/app/emails/campaign/CampaignPage.tsx", "Changed elsewhere"],
    ["src/components/app/emails/canvas/useCanvasEditor.ts", "Changed elsewhere"],
    ["src/app/api/design/save/route.ts", "Changed elsewhere"],
    ["src/components/app/workflows/Editor.tsx", "Someone else"],
  ] as const) {
    assert.ok(readFileSync(file, "utf8").includes(words), `${file} looks for "${words}"`);
    assert.ok(sql.includes(`raise exception '${words}`), `the database raises "${words}"`);
  }
});
