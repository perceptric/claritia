// Connect your app (250, docs/connect-your-app.md) in a real browser with the real API: pick the emails, make the
// drafts, look at them filled and blank, copy the prompt and the code, make a key, send events with it (complete, with a
// detail missing, under a wrong name), see each one arrive, publish and send again; then the same over MCP. No page
// errors and nothing spilling out of its box at 1440, 1024 and 390px, light and dark. Nothing is sent: no worker runs.
//   STACK_JSON=file APP=http://localhost:3400 CHROMIUM_PATH=… node scripts/connect-app-check.ts   (SHOTS=dir)
// STACK_JSON is what scripts/local-stack.mjs writes to LOCAL_OUT, with an empty workspace; APP is `next dev` on its env.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import pw from "playwright-core";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const PAGE_WAIT_MS = 60_000;
const SETTLE_MS = 900;
const HEIGHT = 900;
const [WIDE, MIDDLE, PHONE] = [1440, 1024, 390];
const { SHOTS, APP: base = "http://localhost:3400" } = process.env;
const st = JSON.parse(readFileSync(process.env.STACK_JSON!, "utf8")) as { pg: string; session: object; storageKey: string; user: { id: string } };
const db = new pg.Client({ connectionString: st.pg });
await db.connect();
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: WIDE, height: HEIGHT }, permissions: ["clipboard-read", "clipboard-write"] });
page.setDefaultTimeout(PAGE_WAIT_MS);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true }).first();
const title = (t: string | RegExp) => page.getByRole("heading", { name: t }).first().waitFor();
const spills = () =>
  page.evaluate(() =>
    [...document.querySelectorAll("[role=dialog] button, [role=dialog] label, [role=dialog] code, [role=dialog] h2, [role=dialog] li, main button")]
      .filter((el) => {
        if (el.closest(".overflow-x-auto, .overflow-auto, pre")) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.left < innerWidth && r.right > innerWidth + 1;
      })
      .map((el) => (el.textContent ?? "").slice(0, 40)),
  );
/** The open step in every size and both themes. */
const looks = async (name: string) => {
  for (const [theme, width] of [["light", WIDE], ["dark", WIDE], ["light", MIDDLE], ["light", PHONE], ["dark", PHONE]] as const) {
    await page.setViewportSize({ width, height: HEIGHT });
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    await page.waitForTimeout(SETTLE_MS);
    const bad = [...errors, ...(await spills())];
    check(!bad.length, `${name} ${theme} ${width}: no page errors, nothing spilling${bad.length ? ` (${bad.slice(0, 3).join(" | ")})` : ""}`);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}-${theme}-${width}.png`) });
  }
  await page.setViewportSize({ width: WIDE, height: HEIGHT });
  await page.evaluate(() => (document.documentElement.dataset.theme = "light"));
};
type Answer = { status: number; body: Record<string, unknown> & { error?: { code: string; message: string } } };
const post = async (path: string, key: string, body: object): Promise<Answer> => {
  const r = await fetch(`${base}${path}`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify(body) });
  return { status: r.status, body: (await r.json()) as Answer["body"] };
};
const stateOf = (event: string) => page.locator(`[data-event="${event}"]`).getAttribute("data-state");
const until = async (fn: () => Promise<boolean>, what: string) => {
  for (let i = 0; i < 60; i++) {
    if (await fn().catch(() => false)) return check(true, what);
    await page.waitForTimeout(500);
  }
  check(false, what);
};

try {
  await page.goto(base);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [st.storageKey, JSON.stringify(st.session)] as const);
  await page.goto(`${base}/`);
  let ws = "";
  await until(async () => !!(ws = (await q("select workspace_id from workspace_members where user_id = $1", [st.user.id]))[0]?.workspace_id), "the workspace is made");
  await q("update workspaces set named = true, name = 'Northwind' where id = $1", [ws]);
  await q("insert into brand_kits (workspace_id, name, tokens, source_url) values ($1, 'Northwind', $2, 'https://northwind.example')", [ws, JSON.stringify({ colors: { brand: "#1f5eff" } })]).catch((e) => console.log("no brand kit:", (e as Error).message));

  await page.goto(`${base}/emails/automations`);
  await button("Connect your app").click();
  await title("Emails your app sends");
  check(new URL(page.url()).pathname === "/emails/automations/connect", "it has an address of its own");
  await page.getByLabel("Another email").fill("Password reset");
  await button("Add").click();
  await page.getByText("That email is already in the list.").waitFor();
  await page.getByLabel("Another email").fill("Export ready");
  await button("Add").click();
  await page.getByRole("checkbox", { name: /Export ready/ }).waitFor();
  await page.getByLabel("App address").fill("app.northwind.example");
  await looks("1-emails");
  await button("Create 5 drafts").click();
  await title("5 drafts, in your brand");
  const made = await q("select name, status, draft from workflows where workspace_id = $1 and draft->'trigger'->>'kind' = 'event' order by created_at", [ws]);
  check(made.length === 5 && made.every((r) => r.status === "draft"), `five drafts, none live: ${made.map((r) => r.name).join(", ")}`);
  check((await q("select 1 from fields where workspace_id = $1 and key = 'setup_finished'", [ws])).length === 1, "the field that ends the setup tips is there");
  await page.getByRole("radio", { name: /Password reset/ }).click();
  await page.waitForTimeout(SETTLE_MS);
  check(((await page.frameLocator("iframe").first().locator("body").textContent()) ?? "").includes("Hi Ana"), "the sample fills the email");
  await page.getByRole("radio", { name: "Blanks" }).click();
  await page.waitForTimeout(SETTLE_MS);
  check((await page.frameLocator("iframe").first().locator("mark").count()) > 0, "the blanks are marked");
  await looks("2-drafts");
  await button("Continue").click();
  await title("Connection to your app");
  await button("Copy prompt").click();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  check(["account_created", "password_reset", "payment_received", "export_ready", "setup_finished"].every((e) => prompt.includes(e)), "the prompt has every event");
  await looks("3-prompt");
  await button("Create key").click();
  const key = (await page.locator("code", { hasText: /^clr_/ }).textContent())!;
  await page.getByRole("radio", { name: "Code", exact: true }).click();
  await looks("4-code");
  await button("Continue").click();
  await title("First events");
  await page.getByText("0 of 5 received").waitFor();

  const added = await post("/api/v1/events/added", key, { events: [{ event: "account_created", file: "src/auth/signup.ts" }, { event: "payment_received", file: "src/billing/webhook.ts" }, { event: "passwordReset", file: "src/auth/reset.ts" }] });
  check(added.status === 200 && (added.body.unknown as { closest: string }[])[0]?.closest === "password_reset", `code added is noted and a wrong name answered: ${JSON.stringify(added.body)}`);
  await until(async () => (await stateOf("account_created")) === "added", "Code added shows on its own");
  const send = (event: string, properties: object, more: object = {}) => post("/api/v1/events", key, { event, email: "ana@example.com", properties, ...more });
  const a = await send("password_reset", { reset_link: "https://example.com/r/1", name: "Ana" });
  check(a.status === 202 && a.body.draft === true && (a.body.missing as string[]).length === 0, `a draft's event is taken and says so: ${JSON.stringify(a.body)}`);
  const b = await send("payment_received", { amount: "$29" });
  check(b.status === 202 && (b.body.missing as string[])[0] === "receipt_link", "a draft's event without a detail names it");
  const c = await send("passwordReset", { reset_link: "https://example.com/r/1" });
  check(c.status === 404 && c.body.error?.code === "unknown_event" && /password_reset/.test(c.body.error.message), `a wrong name is refused with the right one: ${c.body.error?.message}`);
  const t = await send("account_created", { name: "Ana" });
  check(t.status === 202, `account_created without add_contact is taken: ${t.status}`);
  await until(async () => (await stateOf("password_reset")) === "working", "Working shows once the real event came");
  await until(async () => (await stateOf("payment_received")) === "missing", "Detail missing shows");
  await until(async () => (await stateOf("account_created")) === "missing", "without a contact, the tips can't start");
  check((await q("select count(*)::int n from email_messages where workspace_id = $1", [ws]))[0].n === 0, "no email was sent");
  check(!JSON.stringify(await q("select * from app_events where workspace_id = $1", [ws])).includes("example.com/r/1"), "no value is saved");
  await looks("5-events");
  await page.locator('[data-event="payment_received"]').getByRole("button", { name: "Copy fix prompt" }).click();
  check((await page.evaluate(() => navigator.clipboard.readText())).includes('without "receipt_link"'), "the fix prompt names the detail");
  await send("payment_received", { amount: "$29", receipt_link: "https://example.com/1" });
  await send("account_created", { name: "Ana" }, { add_contact: true, consent: "opt_in" });
  const done = await send("setup_finished", {}, { fields: { setup_finished: "yes" } });
  check(done.status === 202, `setup_finished is taken: ${JSON.stringify(done.body)}`);
  await until(async () => (await page.getByText("4 of 5 received").count()) > 0, "four of five received");

  await button("Publish 5 workflows").click();
  await page.getByRole("button", { name: "Publish", exact: true }).last().click();
  await page.getByRole("alert").filter({ hasText: "Export ready" }).waitFor();
  const live = await q("select name from workflows where workspace_id = $1 and status = 'live' and draft->'trigger'->>'kind' = 'event'", [ws]);
  check(live.length === 4, `the four finished ones are live, the unwritten one says why: ${live.map((r) => r.name).join(", ")}`);
  await looks("6-published");
  const refused = await send("password_reset", { name: "Ana" });
  check(refused.status === 400 && refused.body.error?.code === "missing_data", `live, a missing detail is refused as before: ${refused.status}`);
  await until(async () => (await stateOf("password_reset")) === "missing", "and the screen shows it");
  const again = await q("select keys, missing from app_events where workspace_id = $1 and name = 'password_reset'", [ws]);
  check(again[0].missing[0] === "reset_link", "the refused detail is noted");

  await page.goto(`${base}/emails/automations/connect`);
  await title("First events");
  check(true, "coming back opens on the events");

  // The editor: a name the app sends is locked, and Rename gives the prompt.
  await page.goto(`${base}/emails/automations/${(await q("select id from workflows where workspace_id = $1 and name = 'Password reset'", [ws]))[0].id}`);
  const name = page.getByLabel("Event name");
  await name.waitFor();
  check(await name.isDisabled(), "an event the app sends can't be typed over");
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "7-editor.png") });
  await button("Rename").click();
  await page.getByRole("dialog").getByRole("textbox").fill("password_forgotten");
  await page.getByRole("dialog").getByRole("button", { name: "Rename" }).click();
  await page.getByText("Your app still sends password_reset.").waitFor();
  check(await name.inputValue() === "password_forgotten", "Rename changes it and offers the prompt");
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "8-renamed.png") });

  // The same from a coding tool.
  const full = "clr_" + "a".repeat(40);
  await q("insert into api_keys (workspace_id, name, prefix, key_hash, created_by) values ($1, 'Tool', 'clr_check', encode(sha256($2::bytea), 'hex'), $3)", [ws, full, st.user.id]);
  const tool = async (n: string, args: object = {}) => ((await post("/api/mcp", full, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: n, arguments: args } })).body as { result?: { content: { text: string }[]; isError?: boolean } }).result;
  const l = await tool("list_app_emails");
  check(!!l && !l.isError && /reset: Password reset/.test(l.content[0]!.text), "MCP: the emails are listed");
  const m = await tool("create_app_emails", { emails: ["order", "welcome"], app_url: "https://app.northwind.example" });
  check(!!m && !m.isError && /Made as drafts: Order confirmation[\s\S]*There already: Welcome/.test(m.content[0]!.text), `MCP: drafts are made once: ${m?.content[0]?.text.split("\n")[0]}`);
  const r = await tool("report_app_events", { events: [{ event: "order_placed", file: "src/checkout.ts" }] });
  check(!!r && !r.isError && /Noted: order_placed/.test(r.content[0]!.text), "MCP: code added is noted");
  const g = await tool("get_app_events");
  check(!!g && !g.isError && /order_placed: code added, no event yet, in src\/checkout\.ts/.test(g.content[0]!.text), "MCP: what arrived is read back");

  await page.goto(`${base}/emails/automations`);
  await button("Connect your app").waitFor();
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "9-list.png") });
} catch (e) {
  check(false, `stopped: ${(e as Error).message.slice(0, 400)}`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, "stopped.png") });
} finally {
  await browser.close();
  await db.end();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nAll passed");
process.exit(failures.length ? 1 : 0);
