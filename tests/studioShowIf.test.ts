// Reading show-ifs (src/lib/studio/showIf.ts): the form script, the Studio and the form check read the same rule the
// same way, and every rule a template writes works.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TEMPLATES } from "../src/lib/forms/gallery/catalog.ts";
import { templateForm } from "../src/lib/forms/gallery/convert.ts";
import { withPages } from "../src/lib/forms/gallery/pages.ts";
import { checkForm } from "../src/lib/forms/schema.ts";
import { showIfRefs } from "../src/lib/studio/check.ts";
import { formToPage } from "../src/lib/studio/fromForm.ts";
import { bothIf } from "../src/lib/studio/one.ts";
import { holds } from "../src/lib/studio/runtime.ts";
import { clausesOf, splitIf } from "../src/lib/studio/showIf.ts";

test("an answer with and / or in it: the rule reads it whole, everywhere rules are read", () => {
  const e = "news == 'Weekly email and text alerts'";
  assert.equal(holds(e, { news: "Daily email" }), false);
  assert.equal(holds(e, { news: "" }), false);
  assert.equal(holds(e, { news: "Weekly email and text alerts" }), true);
  const two = `kind == "Storm or hail damage" and size in ('Big and tall', 'Small') or vip == 'yes'`;
  assert.deepEqual(splitIf(two, "or"), [`kind == "Storm or hail damage" and size in ('Big and tall', 'Small')`, "vip == 'yes'"]);
  assert.deepEqual(clausesOf(two), [`kind == "Storm or hail damage"`, "size in ('Big and tall', 'Small')", "vip == 'yes'"]);
  assert.equal(holds(two, { kind: "Storm or hail damage", size: "Big and tall", vip: "" }), true);
  assert.equal(holds(two, { kind: "Storm or hail damage", size: "Medium", vip: "" }), false);
  assert.equal(holds("a == yes AND b filled", { a: "yes", b: "" }), false, "words with no quotes still join");
  assert.deepEqual(showIfRefs(e), [{ name: "news", values: ["Weekly email and text alerts"] }]);
  assert.equal(bothIf(e, "x filled or y == 'a or b'"), `${e} and x filled or ${e} and y == 'a or b'`);
});

test("every rule a template writes waits for its answer", () => {
  const un = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  let n = 0;
  for (const t of TEMPLATES) {
    const c = checkForm(templateForm(withPages(t, "one")));
    assert.ok("form" in c, t.id);
    for (const [, x] of formToPage(c.form).html.matchAll(/data-cl-show-if="([^"]*)"/g)) {
      const one = /^([\w-]+) == (?:"([^"]*)"|'([^']*)')$/.exec(un(x!));
      if (!one) continue;
      n++;
      assert.equal(holds(un(x!), {}), false, `${t.id}: ${x}`);
      assert.equal(holds(un(x!), { [one[1]!]: one[2] ?? one[3]! }), true, `${t.id}: ${x}`);
    }
  }
  assert.ok(n > 200, String(n));
});
