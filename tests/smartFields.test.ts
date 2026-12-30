// Current tools and Describe your need (docs/smart-form-fields.md): how the page keeps them, what visitors never see,
// and that only a listed option comes back from the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { allFields, checkForm, publicForm, type Form } from "../src/lib/forms/schema.ts";
import { keepListed, maskText, sortText, type SortField } from "../src/lib/forms/sort.ts";
import { checkAnswers } from "../src/lib/forms/values.ts";
import { questionHtml, STARTER_TOOLS } from "../src/lib/studio/builder.ts";
import { formToPage } from "../src/lib/studio/fromForm.ts";
import { cleanPage, pageForm } from "../src/lib/studio/page.ts";

const need = questionHtml("need", "need").replace("data-cl-sort", 'data-cl-sort="urgency team"');
const made = (html: string): Form => {
  const r = checkForm(pageForm({ html: `<form>${questionHtml("email", "email", { save: "email" })}${html}</form>`, css: "", brand: "", after: { kind: "thanks" } }).form);
  if ("errors" in r) throw new Error(r.errors.join(" "));
  return r.form;
};
const FIELDS: SortField[] = [{ key: "urgency", label: "Urgency", options: [{ value: "now", label: "Now" }, { value: "later", label: "Later" }] }];

test("Current tools is a pick-many with Other and None of these, and stays one when the form becomes a page again", () => {
  const form = made(questionHtml("tools", "tools"));
  const f = allFields(form).find((x) => x.type === "multi")!;
  assert.equal(f.ui, "tiles");
  assert.equal(f.other, true);
  assert.deepEqual(f.options!.map((o) => o.value), [...STARTER_TOOLS, "None of these"]);
  assert.equal(f.options!.at(-1)!.none, true);
  const ask = (v: string[]) => checkAnswers(form, { [allFields(form)[0]!.id]: "a@acme.com", [f.id]: v });
  assert.deepEqual(ask(["HubSpot", "Other: Basecamp"]).values[f.key], ["HubSpot", "Other: Basecamp"]);
  assert.deepEqual(ask(["None of these", "HubSpot"]).values[f.key], ["HubSpot"]);
  assert.ok(ask(["Not a tool"]).errors[f.id]);
  const again = cleanPage(formToPage({ ...form, page: undefined }).html).questions.find((q) => q.block?.tiles)!;
  assert.deepEqual(again.block!.options!.map((o) => o.value), STARTER_TOOLS);
});

test("a list of 100 tools keeps room for None of these", () => {
  const f = allFields(made(questionHtml("tools", "tools", { options: Array.from({ length: 120 }, (_, i) => `Tool ${i}`) }))).find((x) => x.type === "multi")!;
  assert.equal(f.options!.length, 100);
  assert.equal(f.options!.at(-1)!.value, "None of these");
});

test("Describe your need keeps up to three contact fields, and visitors never see them", () => {
  const form = made(need);
  assert.deepEqual(allFields(form).find((f) => f.type === "textarea")!.sort, ["urgency", "team"]);
  assert.match(form.page!.html, /data-cl-sort="urgency team"/);
  assert.doesNotMatch(JSON.stringify(publicForm(form)), /data-cl-sort|urgency/);
  assert.match(form.page!.html, /data-cl-sort="urgency team"/, "the saved form is untouched");
  const many = made(need.replace("urgency team", "a b a c d BAD! constructor"));
  assert.deepEqual(allFields(many).find((f) => f.type === "textarea")!.sort, ["a", "b", "c"]);
  assert.equal(allFields(made(questionHtml("need", "need"))).find((f) => f.type === "textarea")!.sort, undefined);
});

test("emails and phone numbers are hidden from the model, other numbers aren't", () => {
  assert.equal(maskText("Mail ana@acme.com or call +1 (415) 555-0100, 40 seats by 2027"), "Mail [email] or call [phone], 40 seats by 2027");
});

test("only a listed option comes back", () => {
  assert.deepEqual(keepListed({ urgency: "now", other: "x" }, FIELDS), { urgency: "now" });
  for (const v of ["urgent", "__unsure", "", 3, null, ["now"]]) assert.deepEqual(keepListed({ urgency: v }, FIELDS), {});
});

test("an answer that's cut short or refused fills nothing and isn't kept", async () => {
  const kept: unknown[] = [];
  const rpc = async (fn: string, a: Record<string, unknown>) => (fn === "ai_cache_store" && kept.push(a.p_keep), { data: null, error: null });
  const reply = (stop_reason: string, text: string) => async () => ({ stop_reason, content: [{ type: "text", text }], usage: { input_tokens: 1, output_tokens: 1 } }) as never;
  assert.deepEqual(await sortText(rpc, "ws", reply("max_tokens", '{"urgency":"no'), "help", FIELDS), {});
  assert.deepEqual(await sortText(rpc, "ws", reply("refusal", ""), "help", FIELDS), {});
  assert.deepEqual(await sortText(rpc, "ws", reply("end_turn", '{"urgency":"now"}'), "help", FIELDS), { urgency: "now" });
  assert.deepEqual(kept, [false, false, true]);
});
