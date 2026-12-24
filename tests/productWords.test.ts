// The app speaks in standard product language (docs/brand.md, Product language): settings are nouns ("Availability"),
// buttons are plain verbs ("Select"), and nothing is slang or a label in question form ("Who gets it"). This reads
// every string the screens can show and fails on the words the app has left behind.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import ts from "typescript";

const files = (p: string): string[] => (statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => files(join(p, f))) : /\.tsx?$/.test(p) ? [p] : []);

/** What a screen shows: JSX text, words in quotes and templates (an inserted value reads as "{}"). Not comments, types, imports or keys. */
function shown(name: string, src: string): string[] {
  const out: string[] = [];
  const hidden = new Set(["className", "id", "key", "type", "href", "src", "name", "role", "kind", "keywords"]);
  const sf = ts.createSourceFile(name, src, ts.ScriptTarget.Latest, true, name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const read = (n: ts.Node) => {
    if (ts.isImportDeclaration(n) || ts.isTypeNode(n) || ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n)) return;
    if ((ts.isJsxAttribute(n) || ts.isPropertyAssignment(n)) && hidden.has(n.name.getText())) return;
    // Words the code looks for in a message ("Someone else", as the database raises it) aren't shown.
    if (ts.isCallExpression(n) && /\.(includes|startsWith)$/.test(n.expression.getText())) return read(n.expression);
    if (ts.isJsxText(n) || ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push(n.text.replace(/\s+/g, " ").trim());
    else if (ts.isTemplateExpression(n)) out.push((n.head.text + n.templateSpans.map((x) => `{}${x.literal.text}`).join("")).replace(/\s+/g, " ").trim());
    ts.forEachChild(n, read);
  };
  read(sf);
  // The form builder draws its screen from HTML in templates: its text and its labels count too. Matches the "Design"
  // of `<b>Design</b>` and of `aria-label="Design"`. https://regex101.com/?regex=%3E(%5B%5E%3C%3E%7B%7D%5D%2B)%3C%7C(%3F%3Aaria-label%7Cplaceholder%7Cdata-tip%7Ctitle)%3D%22(%5B%5E%22%5D%2B)%22&testString=%3Cb%3EDesign%3C%2Fb%3E
  for (const html of out.filter((t) => t.includes("</"))) for (const m of html.matchAll(/[>}]([^<>{}]+)<|(?:aria-label|placeholder|data-tip|title)="([^"]+)"/g)) out.push((m[1] ?? m[2])!.trim());
  return out.filter((t) => /^[A-Z]/.test(t) && !t.includes("=>"));
}

// Words and names the app has replaced, each with what it says now.
const LEFT: [RegExp, string][] = [
  [/^Open and close$/i, "Availability"],
  [/^Your tools$/i, "Integrations"],
  [/^Look$/, "Design, Appearance"],
  [/^Person$/, "Contact, Member"],
  [/^Not yet$/, "Unassigned, None"],
  [/^Alerts$/, "Notifications"],
  [/\bteammates?\b/i, "team member"],
  [/\b(some|no)body\b/i, "a team member, no one"],
  [/^Someone\b/, "a team member, a contact"],
  [/\b(throwaway|made-up|junk)\b/i, "disposable, invalid, spam"],
  [/^Picks?\b/, "Select"],
  [/\b(is|are|was|that's) gone\b/i, "no longer exists"],
  [/\bstuff\b/i, "name it"],
  [/^Go live\b|^Make (it )?live\b/i, "Publish"],
  [/\b(oops|yay|hooray|wtf|gonna|wanna)\b/i, "say what happened"],
];
// A label that reads as a question: a capital, up to five words, no full stop.
const ASKING = /^(Who|Whose|What|What's|Where|Which|Why|How) [^.:]*$/;
const MAX_LABEL_WORDS = 5;
/** A question word on its own as a label: "Why" is "Reason". "When" is left out: a rule's sentence starts with it. */
const ONE_WORD = /^(Who|What|Where|Which|Why|How)$/;

/** Words that aren't Claritia's: what a person asks Tia, and the questions of the forms they build. */
const THEIRS = new Set(["How we can help", "How likely are you to recommend us?", "How satisfied are you?"]);

const casual = (t: string) => LEFT.find(([re]) => re.test(t))?.[1] ?? (ONE_WORD.test(t) || (ASKING.test(t) && t.split(" ").length <= MAX_LABEL_WORDS) ? "a noun" : null);

test("every screen speaks in product language", () => {
  const found = files("src/components/app")
    .filter((p) => !/chat\.ts$/.test(p))
    .flatMap((p) => shown(p, readFileSync(p, "utf8")).filter((t) => !THEIRS.has(t)).flatMap((t) => (casual(t) ? [`${p}: "${t.slice(0, 80)}" (use ${casual(t)})`] : [])));
  assert.deepEqual(found, [], "docs/brand.md, Product language");
});

test("the check sees a label however it's written, and lets the new words through", () => {
  const bad = shown("a.tsx", '<><Field label="Who gets it" /><h2>Open and close</h2>{`Pick a ${x}`}</>');
  assert.deepEqual(bad.map(casual), ["a noun", "Availability", "Select"]);
  assert.deepEqual(shown("b.tsx", '<><Field label="Recipients" /><h2>Availability</h2>{"When a form is submitted"}</>').map(casual), [null, null, null]);
  assert.deepEqual(shown("s.ts", 'const h = `<div><button aria-label="Pick a list">${x}Look</button></div>`;').map(casual), ["Select", "Design, Appearance"]);
  assert.deepEqual(shown("c.ts", '// "Pick a list"\ntype A = "Pick one";\nconst a = { key: "Who gets it" };'), []);
});
