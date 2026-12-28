// Publishing many workflows at once, in a real browser with the real app: 85 drafts and one live, all of them picked and
// published from the list, the one with something missing staying a draft with its reason; then the same through Tia, with
// a stand-in for the model: her Confirm card names each workflow and nothing changes before it's pressed. No page errors
// and nothing spilling at 1440 and 390px. Nothing is sent: no worker runs.
//   STACK_JSON=file CHROMIUM_PATH=… node --conditions=react-server scripts/workflows-publish-check.ts   (SHOTS=dir)
// STACK_JSON is what scripts/local-stack.mjs writes to LOCAL_OUT, with an empty workspace.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import pg from "pg";
import pw from "playwright-core";
import { appBody } from "../src/lib/workflows/connect/make.ts";
import { everyEmail } from "../src/lib/workflows/connect/sets.ts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const DRAFTS = 85;
const HEIGHT = 900;
const [WIDE, PHONE] = [1440, 390];
const APP_PORT = 3400 + (process.pid % 300);
const MODEL_PORT = APP_PORT + 300;
const { SHOTS } = process.env;
const base = `http://localhost:${APP_PORT}`;
const st = JSON.parse(readFileSync(process.env.STACK_JSON!, "utf8")) as { env: Record<string, string>; pg: string; session: object; storageKey: string; user: { id: string } };

// Tia's model: it answers a question with the tool call in it ("publish_workflows {…}"), and anything else in words.
const model = createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const p = JSON.parse(raw || "{}") as { messages?: { role: string; content: unknown }[] };
    const last = p.messages?.at(-1);
    const said = typeof last?.content === "string" ? last.content : "";
    const call = /(\w+_workflows?) (\{.*\})/.exec(said);
    const result = JSON.stringify(last?.content ?? "").includes("tool_result");
    const content = call && !result ? [{ type: "tool_use", id: `tu_${Date.now()}`, name: call[1], input: JSON.parse(call[2]!) }] : [{ type: "text", text: result ? `Tool said: ${JSON.stringify((last!.content as { content: string }[])[0]!.content).slice(0, 300)}` : "Workflows" }];
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: "m", type: "message", role: "assistant", model: "x", content, stop_reason: call && !result ? "tool_use" : "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
  });
}).listen(MODEL_PORT);
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(APP_PORT)], { env: { ...process.env, NODE_OPTIONS: "", ...st.env, SECRETS_KEY: "publish-check-secrets-key-1234567890", APP_URL: base, ANTHROPIC_API_KEY: "stand-in", ANTHROPIC_BASE_URL: `http://localhost:${MODEL_PORT}`, NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "inherit"], detached: true });
const stop = () => {
  try {
    process.kill(-app.pid!, "SIGTERM");
  } catch {}
};
process.on("exit", stop);
const db = new pg.Client({ connectionString: st.pg });
await db.connect();
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (fn: () => Promise<unknown>, what: string, tries = 120) => {
  for (let i = 0; i < tries; i++) {
    if (await fn().catch(() => false)) return check(true, what);
    await wait(500);
  }
  check(false, what);
};
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: WIDE, height: HEIGHT } });
page.setDefaultTimeout(60_000);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true }).first();
const shot = async (name: string) => void (SHOTS && (await page.screenshot({ path: join(SHOTS, `bulk-${name}.png`) })));
const spills = async (name: string) => {
  const bad = await page.evaluate(() => [...document.querySelectorAll("main button, main [role=alert], section[aria-label=Confirm]")].filter((el) => !el.closest(".overflow-x-auto, .overflow-auto") && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > innerWidth + 1).map((el) => (el.textContent ?? "").slice(0, 40)));
  check(!bad.length && !errors.length, `${name}: no page errors, nothing spilling ${[...errors, ...bad].slice(0, 3).join(" | ")}`);
};

try {
  await until(async () => (await fetch(`${base}/`)).ok, "the app is up", 400);
  await page.goto(base);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [st.storageKey, JSON.stringify(st.session)] as const);
  await page.goto(`${base}/`);
  let ws = "";
  await until(async () => (ws = (await q("select workspace_id from workspace_members where user_id = $1", [st.user.id]))[0]?.workspace_id), "the workspace is made");
  await q("update workspaces set named = true, name = 'Northwind' where id = $1", [ws]);
  await q("delete from workflows where workspace_id = $1", [ws]);
  const folder = (await q("insert into workflow_folders (workspace_id, name, position) values ($1, 'Getting started', 90) returning id", [ws]))[0].id;
  const all = everyEmail();
  const bodies = Array.from({ length: DRAFTS }, (_, i) => ({ name: `${all[i % all.length]!.name} ${i + 1}`, draft: appBody(all[i % all.length]!, { name: "Northwind", url: "https://app.northwind.example" }) }));
  const broken = structuredClone(bodies[3]!.draft);
  for (const s of broken.steps) if (s.kind === "email") s.email.subject = "";
  bodies[3] = { name: "Half written", draft: broken };
  for (const [i, b] of bodies.entries()) await q("insert into workflows (workspace_id, name, draft, created_by, folder_id) values ($1, $2, $3, $4, $5)", [ws, b.name, JSON.stringify(b.draft), st.user.id, i < 6 ? folder : null]);
  const states = async () => Object.fromEntries((await q("select status, count(*)::int n from workflows where workspace_id = $1 group by 1", [ws])).map((r) => [r.status, r.n])) as Record<string, number>;

  // From the list
  await page.goto(`${base}/emails/automations`);
  await page.getByRole("checkbox").first().waitFor();
  // The app adds its own starting drafts, so what's there is counted.
  const total = (await states()).draft!;
  await page.getByRole("checkbox").first().click();
  await button("Publish").waitFor();
  await shot("picked");
  await button("Publish").click();
  await page.getByRole("dialog").getByText(/Publish \d+ workflows/).waitFor();
  check((await states()).live === undefined, "nothing is live before the confirm");
  await shot("confirm");
  const began = Date.now();
  await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByText(/Publishing \d+ of \d+/).waitFor();
  await shot("busy");
  await page.getByText("1 workflow wasn't published").waitFor();
  const after = await states();
  check(after.live === total - 1 && after.draft === 1, `${after.live} are live and the unfinished one is still a draft (${Math.round((Date.now() - began) / 1000)} s)`);
  check((await page.getByRole("alert").getByRole("button", { name: "Half written" }).count()) === 1, "it says which one, and why");
  check((await page.getByText("1 selected").count()) === 1, "that one stays picked");
  await shot("result");
  await spills("the list at 1440");
  await page.setViewportSize({ width: PHONE, height: HEIGHT });
  await page.waitForTimeout(700);
  await shot("result-phone");
  await spills("the list at 390");
  await page.setViewportSize({ width: WIDE, height: HEIGHT });

  // Through Tia
  await q("update workflows set status = 'draft' where workspace_id = $1", [ws]);
  await page.goto(`${base}/emails/automations`);
  const box = page.getByPlaceholder("Ask Tia about Workflows").first();
  const ask = async (words: string) => {
    const at = page.locator("textarea:visible").last();
    await at.fill(words);
    await at.press("Enter");
  };
  await box.waitFor();
  await ask('Go publish_workflows {"all":true}');
  const card = page.getByRole("region", { name: "Confirm" }).first();
  await card.waitFor();
  check(((await card.textContent()) ?? "").includes(`Publish ${total} workflows. Each sends real emails`) && /Half written/.test((await card.textContent()) ?? ""), "Tia's card names every workflow");
  check((await states()).live === undefined, "nothing is live before Confirm");
  await shot("tia-card");
  await spills("Tia's card");
  const asked = Date.now();
  await card.getByRole("button", { name: "Confirm" }).click();
  await page.getByText(`Published ${total - 1} workflows.`).first().waitFor();
  check((await states()).live === total - 1, `Tia published ${(await states()).live} (${Math.round((Date.now() - asked) / 1000)} s)`);
  await until(async () => (await page.getByRole("tab", { name: /Live/ }).textContent())?.includes(String(total - 1)), "the list behind her follows", 20);
  await shot("tia-done");
  await ask('Go pause_workflows {"folder":"Getting started"}');
  await page.getByText(/Pause 5 workflows\. /).waitFor();
  await page.getByRole("region", { name: "Confirm" }).first().getByRole("button", { name: "Confirm" }).click();
  await page.getByText("Paused 5 workflows.").first().waitFor();
  check((await states()).paused === 5, "Tia pauses one folder");
  await ask('Go get_workflow {"workflow":"Half written"}');
  await page.getByText(/Fix before publishing/).waitFor();
  check(true, "she says what's missing in a draft");
  check((await q("select count(*)::int n from audit_log where workspace_id = $1 and action = 'workflow.paused' and actor = $2", [ws, st.user.id]))[0].n === 5, "each change is in the audit log under the person");
  check(!errors.length, `no page errors ${errors.slice(0, 3).join(" | ")}`);
} catch (e) {
  await shot("failed").catch(() => {});
  check(false, (e as Error).message);
} finally {
  await browser.close();
  await db.end();
  model.close();
  stop();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
