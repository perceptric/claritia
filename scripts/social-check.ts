// Social (docs/social-plan.md), in a real browser against the whole app: the local stack and `next dev`, signed in as
// one test user, with a stand-in for the social service that remembers what the screens change (scripts/social). A post
// dragged to another day and put back, moved from its card, approved and taken back; drafts approved one by one; search
// and several posts at once; a post that can't go out until it has its picture; a reply with a form's link; a best time
// that starts a post; and posts that still show when the picture library is down. Then every page at three widths, in
// light and dark: no page errors and nothing spilling out of its box.
//   POSTGREST_BIN=… CHROMIUM_PATH=… node scripts/social-check.ts   (SHOTS=dir saves screenshots)

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import pw, { type Locator, type Page } from "playwright-core";
import { seal } from "../src/lib/seal.ts";
import { standIn, type StandPost } from "./social/standin.ts";

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const POLL_MS = 100;
const STACK_WAIT_MS = 240_000;
const WAIT_MS = 45_000;
const ACT_MS = 10_000;
const SETTLE_MS = 700;
const DRAG_STEPS = 8;
const DAY_MS = 86_400_000;
const HEIGHT = 900;
const WIDTH = 1440;
const SHOWN_SPILLS = 3;
const SHOTS = process.env.SHOTS;
const SECRET = "social-check-secrets-key-long-123456789";
const PORT_SPREAD = 400;
const port = 55_600 + (process.pid % PORT_SPREAD);
const appPort = 4_700 + (process.pid % PORT_SPREAD) * 2;
const base = `http://localhost:${appPort}`;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (fn: () => Promise<boolean> | boolean, ms: number, what: string): Promise<void> => {
  const end = Date.now() + ms;
  for (;;) {
    if (await Promise.resolve().then(fn).catch(() => false)) return;
    if (Date.now() > end) throw new Error(`Timed out: ${what}`);
    await wait(POLL_MS);
  }
};
/** Waits for something to become true and reports it as a check, so one miss doesn't end the run. */
const comes = async (fn: () => Promise<boolean> | boolean, what: string) => check(await until(fn, ACT_MS, what).then(() => true, () => false), what);

const kids: ChildProcess[] = [];
process.on("exit", () => {
  for (const k of kids)
    try {
      if (k.pid) process.kill(-k.pid, "SIGTERM");
    } catch {}
});
const out = join(tmpdir(), `claritia-social-${process.pid}.json`);
kids.push(spawn(process.execPath, ["scripts/local-stack.mjs"], { env: { ...process.env, LOCAL_OUT: out, LOCAL_PORT: String(port), LOCAL_DB: `claritia_social_${process.pid}`, PGOPTIONS: "-c client_min_messages=warning" }, stdio: ["ignore", "ignore", "inherit"], detached: true }));
await until(() => existsSync(out), STACK_WAIT_MS, "the local stack");
const st = JSON.parse(readFileSync(out, "utf8")) as { env: Record<string, string>; pg: string; session: object; storageKey: string; user: { id: string } };
rmSync(out, { force: true });
const { state, server } = standIn({ port: appPort + 1, base });
kids.push(spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(appPort)], { env: { ...process.env, ...st.env, SECRETS_KEY: SECRET, APP_URL: base, CAPYBAROAR_URL: `http://localhost:${appPort + 1}`, CAPYBAROAR_PARTNER_KEY: "cb_partner_test", NEXT_TELEMETRY_DISABLED: "1" }, stdio: ["ignore", "ignore", "inherit"], detached: true }));
await until(async () => (await fetch(`${base}/social`)).ok, STACK_WAIT_MS, "next dev");

const db = new pg.Client({ connectionString: st.pg });
await db.connect();
const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows;
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
type Tab = { page: Page; errors: string[] };
const tab = async (width = WIDTH, theme = "light"): Promise<Tab> => {
  const page = await (await browser.newContext({ viewport: { width, height: HEIGHT }, reducedMotion: "reduce" })).newPage();
  page.setDefaultTimeout(ACT_MS);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(([k, v, t]) => (localStorage.setItem(k!, v!), localStorage.setItem("claritia:theme", t!)), [st.storageKey, JSON.stringify(st.session), theme]);
  return { page, errors };
};
const open = async (page: Page, path: string, words: string | RegExp) => {
  await page.goto(`${base}${path}`);
  await page.getByText(words).first().waitFor({ timeout: WAIT_MS });
};
const shot = async (page: Page, name: string) => (SHOTS ? void (await page.screenshot({ path: join(SHOTS, `${name}.png`) })) : undefined);

const dayOf = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const plus = (n: number) => dayOf(new Date(Date.now() + n * DAY_MS).toISOString());
const byText = (words: string) => state.posts.find((p) => p.text.startsWith(words)) as StandPost;
const longDay = (day: string) => new Date(`${day}T12:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
const drag = async (page: Page, from: Locator, to: Locator) => {
  await to.scrollIntoViewIfNeeded();
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  const b = (await to.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: DRAG_STEPS });
  await page.mouse.up();
};

/** One part of the check in its own window; an error in it fails that part and the others go on. */
const part = async (name: string, fn: (t: Tab) => Promise<void>) => {
  const t = await tab();
  try {
    await fn(t);
    check(t.errors.length === 0, `${name} has no page errors${t.errors.length ? `: ${t.errors[0]}` : ""}`);
  } catch (e) {
    check(false, `${name} ran: ${(e as Error).message.split("\n").slice(0, 4).join(" ")}`);
    await shot(t.page, `failed-${name}`);
  } finally {
    await t.page.context().close();
  }
};

try {
  const first = await tab();
  await first.page.goto(base);
  await until(async () => (await q(`select 1 from workspace_members where user_id = $1`, [st.user.id])).length > 0, WAIT_MS, "the workspace");
  await first.page.context().close();
  const ws = (await q(`select workspace_id from workspace_members where user_id = $1`, [st.user.id]))[0].workspace_id as string;
  await q(`update workspaces set named = true, name = 'Osprey Quay' where id = $1`, [ws]);
  const src = (await q(`insert into sources (workspace_id, kind, name, status) values ($1, 'capybaroar', 'Social accounts', 'active') returning id`, [ws]))[0].id as string;
  await q(`insert into source_secrets (source_id, sealed) values ($1, $2)`, [src, seal(JSON.stringify({ type: "key", values: { api_key: "cbr_brand_test", brand_id: "brand_1" } }), SECRET)]);
  const plan = (await q(`insert into campaign_plans (workspace_id, name, status, tag, made_by) values ($1, 'Winter weddings', 'planning', 'winter-weddings', 'person') returning id`, [ws]))[0].id as string;
  for (const p of state.posts.filter((x) => x.campaign === "wed")) await q(`insert into campaign_items (plan_id, workspace_id, kind, app, title, status, made_by, ref) values ($1, $2, 'social', 'capybaroar', $3, 'draft', $4, $5)`, [plan, ws, p.text.slice(0, 60), p.tia ? "tia" : "person", p.id]);
  // Two ideas nobody has written yet, on the same campaign.
  const SOON = 2;
  const ideaAt = `${plus(SOON)}T15:00`;
  for (const [kind, app, title] of [["social", "capybaroar", "LinkedIn: The barn in the snow"], ["email", "claritia", "Email 1: Come and see it"]]) await q(`insert into campaign_items (plan_id, workspace_id, kind, app, title, status, goes_out, made_by) values ($1, $2, $3, $4, $5, 'idea', $6, 'tia')`, [plan, ws, kind, app, title, new Date(ideaAt).toISOString()]);
  const form = (await q(`insert into forms (workspace_id, name, status, version) values ($1, 'Book a visit', 'live', 1) returning id`, [ws]))[0].id as string;
  await q(`insert into submissions (workspace_id, form_id, form_version, idem_key, hidden, created_at) select $1, $2, 1, gen_random_uuid()::text, jsonb_build_object('utm_source', s), now() - interval '3 days' from unnest(array['instagram','instagram','instagram','instagram','linkedin']) s`, [ws, form]);

  // Compile each page once, so the parts below don't wait on one another's first load.
  await Promise.all(["posts?workspaceId=", "insights?workspaceId=", "inbox?workspaceId=", "media?workspaceId="].map((p) => fetch(`${base}/api/social/${p}`)));

  const everyone = byText("Merry Christmas from everyone");
  const walk = byText("Boxing Day walk");
  const cabin = byText("The week nobody knows");
  const hall = byText("Planning the first away day");

  // The Calendar, on the month that holds the post being moved.
  // The campaign's own Calendar is the same one: its posts are Social's, so a post dragged here moves there.
  await part("the campaign's Calendar", async ({ page }) => {
    await page.goto(`${base}/campaigns/${plan}/calendar`);
    const post = state.posts.find((p) => p.campaign === "wed" && p.status === "draft" && dayOf(p.publish_at!) > plus(1)) as StandPost;
    const chip = page.locator(`[data-post="${post.id}"]`);
    await chip.waitFor();
    const cell = (d: string) => page.getByRole("group", { name: longDay(d), exact: true });
    check((await page.getByText("Come and see it").count()) > 0, "it holds the campaign's emails beside its posts");
    const to = plus(1);
    const was = post.publish_at!;
    await drag(page, chip, cell(to));
    await comes(() => dayOf(post.publish_at!) === to, "a post dragged in its campaign moves in Social");
    await comes(async () => (await cell(to).locator(`[data-post="${post.id}"]`).count()) === 1, "and shows on its new day");
    await page.getByRole("button", { name: "Undo" }).last().click();
    await comes(async () => post.publish_at === was && (await cell(dayOf(was)).locator(`[data-post="${post.id}"]`).count()) === 1, "Undo puts it back in both");
    const others = page.getByRole("switch", { name: "Other posts" });
    const before = await page.locator("[data-post]").count();
    await others.click();
    await comes(async () => (await page.locator("[data-post]").count()) > before, "Other posts shows the rest of Social beside it");
    await shot(page, "campaign-calendar");
  });

  await part("calendar", async ({ page }) => {
    const day = dayOf(walk.publish_at!);
    const was = walk.publish_at!;
    await open(page, `/social?date=${day}`, "Mon");
    const chip = page.locator(`[data-post="${walk.id}"]`);
    await chip.waitFor();
    await shot(page, "calendar");
    const cell = (d: string) => page.getByRole("group", { name: longDay(d), exact: true });
    const to = (await cell(plus(3)).count()) ? plus(3) : plus(1);
    await drag(page, chip, cell(to));
    await comes(() => dayOf(byText("Boxing Day walk").publish_at!) === to, "a dragged post moves to the day it's dropped on");
    check(new Date(byText("Boxing Day walk").publish_at!).getHours() === new Date(was).getHours() && byText("Boxing Day walk").status === "scheduled", "it keeps its time and stays scheduled");
    await page.getByRole("button", { name: "Undo" }).click();
    await comes(() => byText("Boxing Day walk").publish_at === was, "Undo puts it back");
    await comes(async () => (await cell(day).locator(`[data-post="${walk.id}"]`).count()) === 1, "and the Calendar shows it back");

    // A campaign's social ideas are on the Calendar too, and its emails aren't. Dragged, an idea moves in its campaign.
    const idea = page.locator("[data-post]", { hasText: "The barn in the snow" });
    const planned = async () => dayOf(((await q(`select goes_out from campaign_items where title = 'LinkedIn: The barn in the snow'`))[0].goes_out as Date).toISOString());
    if (await cell(plus(SOON)).count()) {
      await idea.first().waitFor();
      check((await page.getByText("Come and see it").count()) === 0, "an email of the campaign isn't on Social's Calendar");
      await drag(page, idea.first(), cell(plus(1)));
      await comes(async () => (await planned()) === plus(1), "a campaign idea dragged on Social's Calendar moves in its campaign");
      await page.getByRole("button", { name: "Undo" }).last().click();
      await comes(async () => (await planned()) === plus(SOON), "and Undo puts it back");
    }

    // Dropped on a day gone by, it stays where it was.
    if (await cell(plus(-1)).count()) {
      const patches = state.hits.filter((h) => h.startsWith("PATCH")).length;
      await drag(page, chip, cell(plus(-1)));
      await page.getByText("Select a time that hasn't passed.").waitFor();
      check(state.hits.filter((h) => h.startsWith("PATCH")).length === patches && byText("Boxing Day walk").publish_at === was, "a post can't be dragged into the past");
    }

    // The same move from its card, with the keyboard (a click just after a drop is ignored on purpose).
    await page.waitForTimeout(SETTLE_MS);
    await page.locator(`[data-post="${walk.id}"]`).focus();
    await page.keyboard.press("Enter");
    const card = page.getByRole("group", { name: "Post", exact: true });
    await card.waitFor();
    await card.getByRole("button", { name: "Move", exact: true }).click();
    await card.getByRole("button", { name: "Time" }).click();
    await page.getByRole("option", { name: "15:30" }).click();
    await shot(page, "card");
    await card.getByRole("button", { name: "Move", exact: true }).click();
    await comes(() => new Date(byText("Boxing Day walk").publish_at!).getHours() === 15, "Move on its card sets another time");

    // One account off hides what only it posts.
    await page.getByRole("button", { name: "@ospreyquay Instagram" }).click();
    await comes(async () => (await page.locator(`[data-post="${walk.id}"]`).count()) === 0, "an account turned off hides its posts");
    await page.getByRole("button", { name: "@ospreyquay Instagram" }).click();

    await open(page, `/social?week=${day}`, "07:00");
    check((await page.getByRole("radio", { name: "Week" }).getAttribute("aria-checked")) === "true", "an old ?week= address opens that week");
    await page.keyboard.press("m");
    await comes(async () => (await page.getByRole("radio", { name: "Month" }).getAttribute("aria-checked")) === "true", "M opens the month");
    await page.keyboard.press("ArrowRight");
    check(/date=\d{4}-\d{2}-\d{2}/.test(page.url()), "the month is in the address");
  });

  // Approve one from its card and take it back, then go through the drafts.
  await part("approve", async ({ page }) => {
    await open(page, `/social?date=${dayOf(cabin.publish_at!)}`, "Approve 3");
    await page.locator(`[data-post="${cabin.id}"]`).click();
    await page.getByRole("group", { name: "Post", exact: true }).getByRole("button", { name: "Approve", exact: true }).click();
    await comes(() => byText("The week nobody knows").status === "scheduled", "Approve schedules a draft at its own time");
    await page.getByRole("button", { name: "Undo" }).click();
    await comes(() => byText("The week nobody knows").status === "draft", "Undo makes it a draft again");
    await page.getByRole("button", { name: "Approve 3" }).click();
    await page.getByText("3 left").waitFor();
    await shot(page, "approve");
    await page.keyboard.press("s");
    await page.getByText("Planning the first away day").first().waitFor();
    check((await page.getByText("3 left").count()) === 1, "Skip sends a draft to the back");
    await page.keyboard.press("a");
    await comes(() => byText("Planning the first away day").status === "scheduled", "A approves the one on screen");
    await page.getByText("2 left").waitFor();
    await page.getByRole("button", { name: "Approve all 2" }).click();
    await page.getByText("All posts approved").waitFor();
    check(!state.posts.some((p) => p.status === "draft"), "Approve all takes the rest");
  });
  for (const p of [cabin, hall, byText("Newly engaged?")]) p.status = "draft";

  await Promise.all([
    part("posts", async ({ page }) => {
      await open(page, "/social/posts", "Needs you");
      await shot(page, "posts");
      check((await page.getByRole("button", { name: "Reconnect X" }).count()) === 1, "a failed post offers the way to fix it");
      await page.getByLabel("Search posts").fill("oysters");
      await comes(async () => (await page.getByRole("button", { name: /Merry Christmas/ }).count()) === 0, "search leaves the posts that match");
      await page.getByLabel("Search posts").fill("");
      await page.getByRole("radio", { name: "List" }).click();
      await page.getByRole("tab", { name: /^Drafts/ }).click();
      const boxes = page.getByRole("checkbox");
      await boxes.nth(0).click();
      await boxes.nth(1).click();
      await page.getByRole("toolbar").getByRole("button", { name: "Approve 2" }).click();
      await comes(() => state.posts.filter((p) => p.status === "draft").length === 1, "several drafts are approved at once");
      await page.getByRole("tab", { name: /^Drafts/ }).click();
      await page.getByRole("checkbox").first().click();
      const last = state.posts.find((p) => p.status === "draft")!.id;
      await page.getByRole("toolbar").getByRole("button", { name: "Delete" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
      await comes(() => !state.posts.some((p) => p.id === last), "Delete asks first, then deletes");
    }),
    part("editor", async ({ page }) => {
      await page.route("**/api/assets", (r) => r.fulfill({ json: { id: "a", url: "https://files.example.com/a.png", width: 10, height: 10 } }));
      await open(page, "/social/post/new", "Instagram needs a picture or video.");
      const schedule = page.getByRole("button", { name: /^Schedule/ });
      await page.getByLabel("Post", { exact: true }).fill("A quiet table by the window");
      check(await schedule.isDisabled(), "Schedule waits while Instagram has no picture");
      await page.getByRole("button", { name: "Add picture" }).first().click();
      const library = page.getByRole("group", { name: "Library" });
      await library.getByRole("button", { name: "Snow on the boathouse" }).click();
      check(!(await schedule.isDisabled()), "a picture from the library clears it");
      await library.getByLabel("Upload a picture").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("x") });
      await comes(async () => (await page.getByRole("region", { name: "Pictures" }).getByRole("listitem").count()) === 3, "an upload joins the post");
      check(state.hits.includes("POST /media"), "and the library");
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Osprey Quay" }).first().click();
      await page.getByRole("region", { name: "Post text" }).getByRole("tab", { name: "Facebook" }).click();
      await page.getByLabel("Post", { exact: true }).fill("A quiet table by the window. Book on our page.");
      await shot(page, "editor");
      // Leaving with changes asks first.
      await page.locator("main").getByRole("button", { name: "Social", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
      check(page.url().endsWith("/post/new"), "leaving with changes asks first");
      await schedule.click();
      await page.waitForURL(/\/social\/post\/0000/);
      const made = byText("A quiet table by the window");
      check(made.status === "scheduled" && made.media_ids.length === 2, "the post is scheduled with both pictures");
      check(made.channels.length === 2 && made.channels.some((c) => c.text?.endsWith("Book on our page.") ?? false), "and Facebook's own words");
      await page.getByRole("region", { name: "Pictures" }).getByRole("button", { name: /^Remove/ }).first().click({ force: true });
      await page.getByRole("button", { name: "Save draft" }).click();
      await comes(() => made.status === "draft" && made.media_ids.length === 1, "Save draft takes a removed picture off");
    }),
    part("inbox", async ({ page }) => {
      await open(page, "/social/inbox", "Do you still have any dates in June");
      const talk = page.getByRole("region", { name: "Conversation" });
      await talk.getByRole("button", { name: "Open post" }).waitFor();
      check(true, "the conversation shows the post it's under");
      await shot(page, "inbox");
      await talk.getByRole("button", { name: "Write with Tia" }).click();
      await comes(async () => (await talk.getByLabel("Reply").inputValue()).startsWith("Hi Maya"), "Tia writes a reply to send or change");
      await talk.getByRole("button", { name: "Add form" }).click();
      await page.getByRole("menuitem", { name: "Book a visit" }).click();
      check((await talk.getByLabel("Reply").inputValue()).endsWith(`/f/${form}?utm_source=instagram&utm_medium=social`), "a live form goes in with its network's tag");
      await talk.getByRole("button", { name: "Send reply" }).click();
      await comes(() => state.items.some((i) => i.thread_id === "thread_0" && i.from_us), "the reply is sent");
      await comes(async () => (await talk.getByText("Two of us need ground floor rooms.").count()) > 0, "and the next conversation opens");
      await page.locator("body").click({ position: { x: 5, y: 5 } });
      await page.keyboard.press("j");
      await comes(async () => (await talk.getByText("Moira is my hero").count()) > 0, "J opens the one after");
      await page.keyboard.press("e");
      await comes(() => state.items.find((i) => i.thread_id === "thread_2")?.status === "done", "E marks it done");
      await page.getByRole("button", { name: "Undo" }).click();
      await comes(() => state.items.find((i) => i.thread_id === "thread_2")?.status === "open", "and Undo opens it again");
    }),
    part("analytics", async ({ page }) => {
      await open(page, "/social/analytics", "Instagram brought 4 of 5 social sign-ups");
      await shot(page, "analytics");
      check((await page.getByRole("list", { name: "Posts by day" }).getByRole("button").count()) > 0, "posts sit under the days they went out");
      check((await page.getByRole("region", { name: "Accounts" }).getByRole("row").count()) === 5, "each account has its own results");
      await page.getByRole("region", { name: "Best times to post" }).getByRole("button").first().click();
      await page.getByRole("button", { name: /^Schedule for Thu.*18:00/ }).waitFor();
      check(true, "a best time starts a post at that time");
    }),
  ]);

  // The picture library down: the posts still show, by their words.
  state.down.add("/media");
  await part("no library", async ({ page }) => {
    await open(page, "/social/posts", "Needs you");
    check((await page.locator("main img").count()) === 0 && (await page.getByText(/Merry Christmas/).count()) > 0, "posts show without the picture library");
  });
  state.down.clear();

  const PAGES: [string, string, string | RegExp][] = [
    ["month", "/social", /^Mon$|^M$/],
    ["week", "/social?view=week", /Christmas|07:00|Mon|No posts/],
    ["list", "/social?view=list", /, /],
    ["review", "/social/review", /left|approved/],
    ["posts", "/social/posts", "Posted"],
    ["inbox", "/social/inbox", "Priya Raman"],
    ["analytics", "/social/analytics", "Top posts"],
    ["accounts", "/social/accounts", "Add an account"],
    ["post", `/social/post/${everyone.id}`, "Send date"],
  ];
  const views = [WIDTH, 1024, 390].flatMap((width) => ["light", "dark"].map((theme) => ({ width, theme })));
  const look = async ({ width, theme }: { width: number; theme: string }) => {
    const { page, errors } = await tab(width, theme);
    for (const [name, path, words] of PAGES) {
      const where = `${name} (${theme}, ${width}px)`;
      errors.length = 0;
      try {
        await open(page, path, words);
      } catch (e) {
        check(false, `${where} opens: ${(e as Error).message.split("\n")[0]}`);
        await shot(page, `failed-${name}-${theme}-${width}`);
        continue;
      }
      await page.waitForTimeout(SETTLE_MS);
      check(errors.length === 0, `${where} has no page errors${errors.length ? `: ${errors[0]}` : ""}`);
      const spilled = await page.evaluate(() => {
        const wide = document.documentElement.scrollWidth > window.innerWidth + 1 ? ["the page scrolls sideways"] : [];
        return wide.concat(
          [...document.querySelectorAll("main button, main a, main h1, main h2, main h3, main span, main p")]
            .filter((el) => {
              if (el.closest(".overflow-x-auto, [role=tablist], [data-calendar]")) return false;
              const r = el.getBoundingClientRect();
              const box = el.closest("li, section, aside, header, [class*=rounded-xl]")?.getBoundingClientRect();
              return r.width > 0 && box && r.right > box.right + 1;
            })
            .map((el) => (el.textContent ?? "").slice(0, 40)),
        );
      });
      check(spilled.length === 0, `${where} has nothing spilling${spilled.length ? `: ${spilled.slice(0, SHOWN_SPILLS).join(" | ")}` : ""}`);
      check((await page.getByText(/capybaroar/i).count()) === 0, `${where} doesn't name the tool behind it`);
      await shot(page, `${name}-${theme}-${width}`);
    }
    await page.context().close();
  };
  // Three windows at a time: more than that and the dev server is what's being measured.
  await Promise.all([0, 1, 2].map(async (n) => {
    await look(views[n]!);
    await look(views[n + 3]!);
  }));
} catch (e) {
  check(false, `the check ran: ${(e as Error).message}`);
} finally {
  await browser.close();
  await db.end();
  server.close();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nAll good");
process.exit(failures.length ? 1 : 0);
