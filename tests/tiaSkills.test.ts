// Tia's skills (docs/tia-skills-plan.md): the SKILL.md format and its limits, Claritia's 24 skills checked line by
// line, the / menu's order, the catalog Tia picks from, the preview's Markdown, and what a picked skill does to a turn:
// it goes last in the prompt, it keys the step cache, and a Deep one moves Haiku up to Sonnet but never moves Opus down.
import assert from "node:assert/strict";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { agentTurn, type AgentDeps } from "../src/lib/agent/agent.ts";
import type { Model } from "../src/lib/ai/chatModel.ts";
import {
  buildSkillMd,
  catalogText,
  checkFiles,
  DEEP_FLOOR,
  MAX_CATALOG,
  MAX_FILE_CHARS,
  MAX_FILES,
  matchSkills,
  metaOf,
  modelFor,
  parseSkill,
  SKILL_FILE,
  skillHash,
  usable,
  type Skill,
} from "../src/lib/agent/skills/format.ts";
import {
  blocks,
  inline,
  stripHeader,
} from "../src/lib/agent/skills/markdown.ts";
import {
  TOOLS_NOW,
  TOOLS_PLANNED,
} from "../src/lib/agent/skills/defs/shared.ts";
import { SYSTEM_SKILLS, systemSkill } from "../src/lib/agent/skills/system.ts";

const header = {
  name: "write-a-thing",
  description: "Writes a thing.",
  speed: "quick" as const,
  result: "Draft",
  tools: ["list_emails", "use_skill"],
};

test("SKILL.md: what's built reads back the same", () => {
  const md = buildSkillMd(header, "# Write a thing\n\n## Steps\n1. Write it.");
  const p = parseSkill(md);
  assert.equal(p.name, header.name);
  assert.equal(p.description, header.description);
  assert.equal(p.speed, "quick");
  assert.equal(p.result, "Draft");
  assert.deepEqual(p.tools, header.tools);
  assert.equal(p.title, "Write a thing");
  assert.ok(p.body.includes("1. Write it."));
});

test("SKILL.md: a broken header says what to fix, in a sentence", () => {
  assert.throws(() => parseSkill("# No header"), /header/);
  assert.throws(() => parseSkill("---\ndescription: x\n---\nbody"), /name/);
  assert.throws(
    () => parseSkill("---\nname: Bad Name!\ndescription: x\n---\nbody"),
    /lowercase/,
  );
});

test("a skill's files stay inside the limits", () => {
  const ok = { [SKILL_FILE]: buildSkillMd(header, "Body") };
  assert.deepEqual(checkFiles(ok), []);
  assert.ok(
    checkFiles({ "notes.md": "x" }).some((e) => e.includes("SKILL.md")),
  );
  const many: Record<string, string> = { ...ok };
  for (let i = 0; i < MAX_FILES; i++) many[`f${i}.md`] = "x";
  assert.ok(checkFiles(many).some((e) => e.includes(`${MAX_FILES} files`)));
  assert.ok(
    checkFiles({ ...ok, "big.md": "x".repeat(MAX_FILE_CHARS + 1) }).some((e) =>
      e.includes("big.md"),
    ),
  );
  assert.ok(
    checkFiles({ ...ok, "../evil.md": "x" }).some((e) => e.includes("Rename")),
  );
});

test("Claritia's skills: unique slugs, every file valid, every section there", () => {
  assert.equal(SYSTEM_SKILLS.length, 24);
  assert.equal(
    new Set(SYSTEM_SKILLS.map((s) => s.slug)).size,
    SYSTEM_SKILLS.length,
  );
  for (const s of SYSTEM_SKILLS) {
    assert.equal(s.key, `system:${s.slug}`);
    assert.deepEqual(checkFiles(s.files), [], s.slug);
    const md = s.files[SKILL_FILE]!;
    assert.equal(parseSkill(md).name, s.slug);
    for (const h of [
      "## When to use",
      "## When not to use",
      "## What you have",
      "## Steps",
      "## Output",
      "## Always",
    ])
      assert.ok(md.includes(h), `${s.slug} has ${h}`);
    assert.ok(
      s.description.length > 40 && s.description.length <= 1000,
      s.slug,
    );
    assert.ok(s.starter.trim(), `${s.slug} has words for its card`);
    // Facts first and edits last in Always.
    const always = md.slice(md.indexOf("## Always"));
    assert.match(
      always.split("\n").find((l) => l.startsWith("- "))!,
      /Use only what/,
    );
  }
});

test("a ready skill names only tools Tia has; a Soon one only those planned", () => {
  const now = new Set(TOOLS_NOW);
  const planned = new Set([...TOOLS_NOW, ...TOOLS_PLANNED]);
  for (const s of SYSTEM_SKILLS)
    for (const t of s.tools)
      assert.ok((s.ready ? now : planned).has(t), `${s.slug}: ${t}`);
  assert.ok(SYSTEM_SKILLS.filter((s) => s.ready).length >= 12);
});

test("a file a skill's steps name is one of its files", () => {
  for (const s of SYSTEM_SKILLS) {
    const named = new Set(
      [...s.files[SKILL_FILE]!.matchAll(/\b([a-z0-9-]+\.md)\b/g)].map(
        (m) => m[1]!,
      ),
    );
    named.delete("SKILL.md");
    for (const n of named)
      assert.ok(s.files[n] !== undefined, `${s.slug} names ${n}`);
  }
});

test("a skill that can send or publish says a card comes first", () => {
  const sends = [
    "send_test",
    "schedule_campaign",
    "publish_form",
    "publish_workflow",
    "launch_campaign",
  ];
  for (const s of SYSTEM_SKILLS)
    if (s.tools.some((t) => sends.includes(t)))
      assert.match(s.files[SKILL_FILE]!, /card/i, s.slug);
});

test("old skill names find their skills, and the app's list carries no file text", () => {
  assert.equal(systemSkill("plan_campaign")?.slug, "plan-a-campaign");
  assert.equal(systemSkill("system:write-an-email")?.slug, "write-an-email");
  assert.equal(systemSkill("write-an-email")?.slug, "write-an-email");
  assert.equal(systemSkill("nope"), null);
  const meta = metaOf(SYSTEM_SKILLS[0]!);
  assert.ok(!("files" in meta));
  assert.ok(meta.fileNames.includes(SKILL_FILE));
});

test("a skill needing an app is usable only once it's connected; Soon is never usable", () => {
  const social = SYSTEM_SKILLS.find((s) => s.needs === "capybaroar")!;
  assert.equal(usable(social, []), false);
  assert.equal(usable(social, ["capybaroar"]), true);
  const soon = SYSTEM_SKILLS.find((s) => !s.ready)!;
  assert.equal(usable(soon, ["capybaroar", "arrowsterr"]), false);
});

test("the / menu: title starts first, then a word in the title, then the description; own skills before Claritia's", () => {
  const mk = (
    title: string,
    description: string,
    scope: Skill["scope"] = "system",
  ) => ({ title, description, scope, group: "email" as const });
  const list = [
    mk("Fix low opens", "Subject lines that get read."),
    mk("Write an email", "A new email."),
    mk("Plan a campaign", "Writes an email plan."),
    mk("Write a memo", "Ours.", "personal"),
  ];
  assert.deepEqual(
    matchSkills(list, "write").map((s) => s.title),
    ["Write a memo", "Write an email", "Plan a campaign"],
  );
  assert.deepEqual(
    matchSkills(list, "email")
      .map((s) => s.title)
      .slice(0, 1),
    ["Write an email"],
  );
  assert.deepEqual(matchSkills(list, "zzz"), []);
});

test("the catalog lists only usable skills, at most 40", () => {
  const text = catalogText(SYSTEM_SKILLS, []);
  for (const s of SYSTEM_SKILLS)
    assert.equal(text.includes(`${s.key} |`), usable(s, []), s.slug);
  const many: Skill[] = Array.from({ length: 60 }, (_, i) => ({
    ...SYSTEM_SKILLS[0]!,
    key: `system:k${i}`,
    slug: `k${i}`,
  }));
  assert.equal(catalogText(many, []).split("\n").length - 1, MAX_CATALOG);
  assert.equal(catalogText([], []), "");
});

test("a changed skill gets a new hash", () => {
  const a = { [SKILL_FILE]: "one" };
  assert.equal(skillHash(a), skillHash({ [SKILL_FILE]: "one" }));
  assert.notEqual(skillHash(a), skillHash({ [SKILL_FILE]: "two" }));
});

test("Deep moves Haiku up to Sonnet; it never moves a question down", () => {
  assert.equal(modelFor("claude-haiku-5-5", "deep"), DEEP_FLOOR);
  assert.equal(modelFor("claude-haiku-5-5", "quick"), "claude-haiku-5-5");
  assert.equal(modelFor("claude-opus-5-5", "deep"), "claude-opus-5-5");
  assert.equal(modelFor("claude-sonnet-5-5", "deep"), "claude-sonnet-5-5");
});

test("the preview reads headings, lists, quotes and code, and leaves the header out", () => {
  const md =
    "---\nname: x\n---\n# Title\n\nA **bold** word and `code`.\n\n## Steps\n1. One\n2. Two\n   more of two\n\n- a\n- b\n\n> said\n\n```\nraw *text*\n```\n\n---\n";
  assert.equal(stripHeader(md).startsWith("# Title"), true);
  const b = blocks(md);
  assert.deepEqual(
    b.map((x) => x.kind),
    ["heading", "para", "heading", "list", "list", "quote", "code", "rule"],
  );
  const steps = b[3] as Extract<(typeof b)[number], { kind: "list" }>;
  assert.equal(steps.ordered, true);
  assert.equal(steps.items.length, 2);
  assert.equal(steps.items[1]!.map((i) => i.text).join(""), "Two more of two");
  assert.deepEqual(
    inline("A **b** and `c` and *i*").map((i) => i.kind),
    ["text", "bold", "text", "code", "text", "italic"],
  );
  // Every Claritia skill reads without raw marks in a heading.
  for (const s of SYSTEM_SKILLS)
    for (const x of blocks(s.files[SKILL_FILE]!))
      if (x.kind === "heading")
        assert.ok(!x.text.some((t) => t.text.includes("#")), s.slug);
});

test("Tia's replies read without raw marks", () => {
  type L = Extract<ReturnType<typeof blocks>[number], { kind: "list" }>;
  const words = (t: ReturnType<typeof inline>) => t.map((i) => i.text).join("");
  // A list right under its line, as she writes them.
  const b = blocks("Here's what I can do with forms:\n- **Build one.** From a template.\n- **Publish it.** You get the code.\n\nWhich one should I make?", true);
  assert.deepEqual(b.map((x) => x.kind), ["para", "list", "para"]);
  assert.deepEqual((b[1] as L).items[0]!.map((i) => [i.kind, i.text]), [["bold", "Build one."], ["text", " From a template."]]);
  // A new line stays one, and "---" at the top is no file header.
  assert.equal(words((blocks("Hi Ana,\nthanks", true)[0] as { text: ReturnType<typeof inline> }).text), "Hi Ana,\nthanks");
  assert.deepEqual(blocks("---\nkept\n---", true).map((x) => x.kind), ["rule", "para", "rule"]);
  // Numbers hold: over blank lines, with bullets under an item, and after bullets at the same depth.
  const loose = blocks("1. One\n\n2. Two\n   - a\n   - b\n\n3. Three\n\nDone", true);
  assert.deepEqual(loose.map((x) => x.kind), ["list", "para"]);
  assert.deepEqual((loose[0] as L).items.map(words), ["One", "Two", "Three"]);
  assert.deepEqual((loose[0] as L).under[1]!.items.map(words), ["a", "b"]);
  const split = blocks("1. One\n- a\n2. Two\n- b", true) as L[];
  assert.deepEqual(split.map((x) => [x.ordered, x.start]), [[true, 1], [false, 1], [true, 2], [false, 1]]);
  // Links: the web, email and the app's pages. Anything else, and a blank to fill in, stays as written.
  assert.deepEqual(inline("See [Demo](/forms/1) at [price]"), [{ kind: "text", text: "See " }, { kind: "link", text: "Demo", href: "/forms/1" }, { kind: "text", text: " at [price]" }]);
  assert.deepEqual(inline("**[Demo](https://a.co/x)**"), [{ kind: "link", text: "Demo", href: "https://a.co/x", bold: true }]);
  for (const bad of ["[x](javascript:alert(1))", "[x](//evil.co)", "[x](/\\evil.co)", "[x](data:text/html,a)"]) assert.ok(inline(bad).every((i) => i.kind !== "link"), bad);
  // Merge fields and lone stars are words.
  for (const plain of ["Hi {{first_name}}, your {{last_order}}", "2 * 3 * 4", "Save **now"]) assert.deepEqual(inline(plain), [{ kind: "text", text: plain }], plain);
});

// A turn with a picked skill, through a fake model.
type Params = { system?: Anthropic.Beta.BetaTextBlockParam[]; model?: string };
const reply = (t: string) =>
  ({
    id: "m",
    type: "message",
    role: "assistant",
    model: "x",
    content: [{ type: "text", text: t, citations: null }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 },
  }) as unknown as Anthropic.Beta.BetaMessage;

function fake() {
  const seen: Params[] = [];
  const model: Model = async (p) => {
    seen.push(structuredClone(p as Params));
    return reply("Done.");
  };
  return { model, seen };
}
function memoryRpc(): AgentDeps["rpc"] {
  const cache = new Map<string, unknown>();
  return async (fn, a) => {
    if (fn === "ai_cache_hit")
      return { data: cache.get(`${a.p_kind}:${a.p_key}`) ?? null, error: null };
    if (fn === "ai_cache_store") {
      if (a.p_keep) cache.set(`${a.p_kind}:${a.p_key}`, a.p_output);
      return { data: null, error: null };
    }
    if (fn === "ai_credit_take") return { data: true, error: null };
    return { data: null, error: null };
  };
}
const base = (model: Model, rpc = memoryRpc()): AgentDeps => ({
  model,
  rpc,
  role: "owner",
  tools: [],
  ctx: { sb: null as never, keyId: "", workspaceId: "ws-1", userId: "user-1" },
});

test("a selected skill goes last in the prompt and is named in the reply", async () => {
  const f = fake();
  const skill = systemSkill("write-an-email")!;
  const out = await agentTurn(
    { ...base(f.model), skill },
    { message: "Write one", history: [] },
  );
  const sys = f.seen[0]!.system!;
  assert.ok(sys.at(-1)!.text.includes("<skill>"));
  assert.ok(sys.at(-1)!.text.includes(skill.files[SKILL_FILE]!.slice(0, 200)));
  assert.ok(!sys.slice(0, -1).some((b) => b.text.includes("<skill>")));
  assert.deepEqual(
    out.skill && { key: out.skill.key, title: out.skill.title },
    { key: skill.key, title: skill.title },
  );
});

test("the step cache is kept per skill: the same question with another skill asks again", async () => {
  const f = fake();
  const rpc = memoryRpc();
  const ask = (skill: Skill | null) =>
    agentTurn(
      { ...base(f.model, rpc), skill },
      { message: "Help", history: [] },
    );
  await ask(null);
  await ask(null);
  assert.equal(f.seen.length, 1);
  await ask(systemSkill("write-an-email"));
  assert.equal(f.seen.length, 2);
  await ask(systemSkill("proofread"));
  assert.equal(f.seen.length, 3);
});

test("a Deep skill selected on Haiku runs on Sonnet; on Opus it stays Opus", async () => {
  const deep = SYSTEM_SKILLS.find((s) => s.speed === "deep" && s.ready)!;
  const used: string[] = [];
  const f = fake();
  const modelOf = (id: string): Model => {
    used.push(id);
    return f.model;
  };
  await agentTurn(
    { ...base(f.model), skill: deep, modelId: "claude-haiku-5-5", modelOf },
    { message: "Go", history: [] },
  );
  assert.deepEqual(used, [DEEP_FLOOR]);
  await agentTurn(
    { ...base(f.model), skill: deep, modelId: "claude-opus-5-5", modelOf },
    { message: "Go", history: [] },
  );
  assert.deepEqual(used, [DEEP_FLOOR]);
});
