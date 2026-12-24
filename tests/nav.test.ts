import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activeItem,
  defaultRoute,
  EMAILS_TABS,
  emailsPage,
  GROUPS,
  hueOf,
  inChats,
  NAV,
  pagesPage,
  resolveRoute,
  START,
  START_PATH,
} from "../src/lib/nav.ts";

test("Templates has two sections, Forms and Emails, and every older address of a template opens in its section", () => {
  assert.equal(activeItem("templates", "emails/open-house")?.key, "templates");
  for (const [route, id, to] of [
    ["templates", "forms/contact-us", "forms/contact-us"],
    ["templates", "emails", "emails"],
    ["templates", "emails/open-house", "emails/open-house"],
    ["templates", "nope", "forms"],
    ["templates", "emails/<b>", "emails"],
    // The website's form pages and the emails sent so far link to these.
    ["forms", "templates", "forms"],
    ["forms", "templates/contact-us", "forms/contact-us"],
    ["emails", "templates", "emails"],
    ["emails", "templates/open-house", "emails/open-house"],
    ["emails", "automations/templates/open-house", "emails/open-house"],
    ["workflows", "templates", "emails"],
  ] as const)
    assert.deepEqual(resolveRoute(route, id), { route: "templates", id: to }, `/${route}/${id}`);
});

test("the sidebar is laid out like Conversion: Chat and Skills, then Marketing (Campaigns, Forms, Emails, Identity, Social, Blog, Audiences, Templates; Ads hidden), with Apps and Settings at the bottom", () => {
  assert.deepEqual(
    GROUPS.map((g) => g.key),
    ["top", "main", "settings"],
  );
  const by = (g: string) => NAV.filter((n) => n.group === g).map((n) => n.label);
  assert.deepEqual(NAV.map((n) => n.label), ["Chat", "Skills", "Campaigns", "Forms", "Workflows", "Performance", "Domains", "Identity", "Calendar", "Posts", "Inbox", "Analytics", "Accounts", "Blog", "Audiences", "Templates", "Apps", "Settings"]);
  assert.deepEqual(by("top"), ["Chat", "Skills"]);
  // Every page of the emails route is an item but Campaigns and Transactional: both live in Workflows (docs/email-workflows-plan.md, docs/transactional-workflows.md).
  assert.deepEqual(NAV.filter((n) => n.route === "emails").map((n) => n.page).sort(), EMAILS_TABS.map((t) => t.value).filter((v) => v !== "campaigns" && v !== "transactional").sort());
  assert.deepEqual(NAV.filter((n) => n.section === "emails").map((n) => n.label), ["Workflows", "Performance", "Domains"]);
  assert.deepEqual(by("settings"), ["Apps", "Settings"]);
  // Social is a section of its own (docs/social-plan.md); its accounts moved there from Campaigns.
  assert.deepEqual(NAV.filter((n) => n.section === "social").map((n) => n.page), ["", "posts", "inbox", "analytics", "accounts"]);
  assert.deepEqual(resolveRoute("campaigns", "accounts"), { route: "social", id: "accounts" });
  assert.deepEqual(resolveRoute("social", "post/11111111-1111-4111-8111-111111111111"), { route: "social", id: "post/11111111-1111-4111-8111-111111111111" });
  assert.deepEqual(resolveRoute("social", "post/nope"), { route: "social", id: "" });
  assert.equal(activeItem("social", "post/new")?.label, "Calendar", "a post lights the Calendar");
  assert.equal(activeItem("social", "inbox")?.label, "Inbox");
  // Contacts live in Audiences.
  assert.deepEqual(resolveRoute("contacts", ""), { route: "emails", id: "audiences" });
  assert.deepEqual(resolveRoute("audiences", ""), { route: "emails", id: "audiences" });
  assert.deepEqual(resolveRoute("campaigns", ""), { route: "campaigns", id: "" }, "Campaigns is its own page now");
  assert.deepEqual(resolveRoute("performance", ""), { route: "emails", id: "analytics" });
  assert.deepEqual(resolveRoute("landing-pages", ""), { route: "pages", id: "" });
  assert.deepEqual(resolveRoute("pages", ""), { route: "pages", id: "" });
  assert.deepEqual(resolveRoute("blog", "11111111-1111-4111-8111-111111111111"), { route: "blog", id: "11111111-1111-4111-8111-111111111111" });
  assert.deepEqual(resolveRoute("ads", ""), { route: "ads", id: "" });
  assert.deepEqual(resolveRoute("chat", ""), { route: "chat", id: "" });
  // The CRM, Enrichment, Scoring and Segments are gone: their addresses open where the app starts, Chat.
  for (const gone of ["companies", "opportunities", "objects", "enrichment", "scoring", "segments", "signals", "leads", "people", "accounts"])
    assert.deepEqual(resolveRoute(gone, "11111111-1111-4111-8111-111111111111"), { route: "chat", id: "" }, gone);
  // Identity was called Visitors (docs/visitors-plan.md): its old addresses, with a visit's id, open it.
  assert.deepEqual(resolveRoute("visitors", "11111111-1111-4111-8111-111111111111"), { route: "identity", id: "" });
  assert.equal(defaultRoute, "chat");
  assert.deepEqual(START, { route: "chat", id: "" }, "the app always opens on Chat");
  assert.equal(START_PATH, "/chat");
  assert.equal(new Set(NAV.map((n) => `${n.route}/${n.page}`)).size, NAV.length, "one item per page");
  assert.equal(new Set(NAV.map((n) => n.key)).size, NAV.length, "keys are unique");
  assert.ok(NAV.every((n) => hueOf(n) !== "gray" || n.group === "settings"), "every main item has its hue");
});

test("old addresses open their new home", () => {
  assert.deepEqual(resolveRoute("journeys", ""), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("workflows", ""), { route: "emails", id: "automations" }, "Workflows moved into Emails › Automations");
  assert.deepEqual(resolveRoute("workflows", "11111111-1111-4111-8111-111111111111"), { route: "emails", id: "automations/11111111-1111-4111-8111-111111111111" });
  assert.deepEqual(resolveRoute("workflows", "new"), { route: "emails", id: "automations/new" });
  assert.deepEqual(resolveRoute("workflows", "nope"), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("emails", "automations/11111111-1111-4111-8111-111111111111"), { route: "emails", id: "automations/11111111-1111-4111-8111-111111111111" });
  assert.deepEqual(resolveRoute("emails", "automations/new"), { route: "emails", id: "automations/new" });
  // Emails is its own section: its tabs by name, the old ones forwarded, one journey as that workflow.
  assert.deepEqual(resolveRoute("emails", ""), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("emails", "audiences"), { route: "emails", id: "audiences" });
  assert.deepEqual(resolveRoute("emails", "library"), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("emails", "journeys"), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("emails", "nope"), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("emails", "campaigns/11111111-1111-4111-8111-111111111111"), { route: "emails", id: "campaigns/11111111-1111-4111-8111-111111111111" });
  assert.deepEqual(resolveRoute("emails", "campaigns/nope"), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("emails", "campaigns"), { route: "emails", id: "automations" }, "one-time sends live in Workflows");
  assert.deepEqual(resolveRoute("emails", "performance"), { route: "emails", id: "analytics" });
  assert.deepEqual(resolveRoute("emails", "campaigns/group/11111111-1111-4111-8111-111111111111"), { route: "emails", id: "campaigns/group/11111111-1111-4111-8111-111111111111" });
  assert.deepEqual(resolveRoute("emails", "campaigns/group/nope"), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("emails", "campaigns/group/ungrouped"), { route: "emails", id: "campaigns/group/ungrouped" }, "Ungrouped is a canvas too");
  assert.deepEqual(resolveRoute("emails", "journeys/11111111-1111-4111-8111-111111111111"), { route: "emails", id: "automations/11111111-1111-4111-8111-111111111111" });
  // Reports moved into their sections.
  assert.deepEqual(resolveRoute("reports", ""), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("reports", "reps"), { route: "forms", id: "" });
  assert.deepEqual(resolveRoute("reports", "speed"), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("reports", "forms"), { route: "forms", id: "" });
  // These open Email's first page, which is Workflows (emailsPage("") is Workflows).
  assert.deepEqual(resolveRoute("reports", "email"), { route: "emails", id: "" });
  assert.deepEqual(resolveRoute("analytics", ""), { route: "emails", id: "analytics" });
  assert.equal(emailsPage("").page, "automations");
  assert.deepEqual(resolveRoute("templates", ""), { route: "templates", id: "forms" });
  // Landing pages and Ads are back (docs/conversion-layout-plan.md).
  assert.deepEqual(resolveRoute("ads", "x"), { route: "ads", id: "x" });
  assert.deepEqual(resolveRoute("settings", "calendar"), { route: "emails", id: "automations" }, "calendar sign-ins went with Scheduling");
  assert.deepEqual(resolveRoute("settings", "calendars"), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("settings", "payments"), { route: "apps", id: "" }, "Stripe is a card in Apps");
  assert.deepEqual(resolveRoute("settings", "lead_scoring"), { route: "settings", id: "lead_scoring" }, "Settings opens Integrations for it");
  assert.deepEqual(resolveRoute("settings", "team"), { route: "settings", id: "team" });
});

test("Scheduling was removed: its addresses open Workflows, its old Webhooks page Settings › Webhooks", () => {
  const id = "0b7c6a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21";
  for (const first of ["scheduling", "meetings", "routing", "reps", "availability", "book", "booking"])
    for (const rest of ["", "types", `types/${id}`, id, "availability/calendars", "activity/review"]) assert.deepEqual(resolveRoute(first, rest), { route: "emails", id: "automations" }, `${first}/${rest}`);
  for (const old of ["settings/webhooks", "webhooks"]) assert.deepEqual(resolveRoute("scheduling", old), { route: "settings", id: "webhooks" }, old);
  assert.ok(!NAV.some((n) => ["Meetings", "Meeting types", "Availability", "Scheduling"].includes(n.label)), "no Scheduling item");
});

test("the testing screens, Home, / and unknown addresses open Chat, where the app always starts", () => {
  for (const old of ["tests", "blocks", "map", "runs", "environments", "schedules", "approvals", "insights", "home", "nope", ""]) assert.deepEqual(resolveRoute(old, "x"), { route: "chat", id: "" });
});

test("current addresses keep their record", () => {
  assert.deepEqual(resolveRoute("forms", "abc"), { route: "forms", id: "abc" });
});

test("every page lights its one sidebar item", () => {
  assert.equal(activeItem("emails", "")?.label, "Workflows", "the old Emails address opens Workflows");
  assert.equal(activeItem("emails", "campaigns/group/11111111-1111-4111-8111-111111111111")?.label, "Workflows", "a group of one-time sends lights Workflows");
  assert.equal(activeItem("emails", "campaigns/group/wf:11111111-1111-4111-8111-111111111111")?.label, "Workflows", "a workflow's emails light Workflows");
  assert.equal(activeItem("emails", "campaigns/11111111-1111-4111-8111-111111111111")?.label, "Workflows", "a one-time send lights Workflows");
  assert.equal(activeItem("emails", "campaigns")?.label, "Workflows");
  assert.equal(activeItem("chat")?.label, "Chat");
  assert.equal(activeItem("blog", "11111111-1111-4111-8111-111111111111")?.label, "Blog", "a post lights Blog");
  assert.equal(activeItem("pages", "11111111-1111-4111-8111-111111111111")?.label, "Blog", "Landing pages, until removed, light Blog");
  assert.equal(activeItem("pages", "sites")?.label, "Blog");
  assert.equal(activeItem("ads"), null, "Ads is hidden from the sidebar");
  assert.equal(activeItem("emails", "automations/11111111-1111-4111-8111-111111111111")?.label, "Workflows");
  assert.equal(activeItem("emails", "automations/folder/11111111-1111-4111-8111-111111111111")?.label, "Workflows");
  assert.equal(activeItem("emails", "audiences")?.label, "Audiences");
  assert.equal(activeItem("workflows")?.label, "Workflows", "a workflow lights Workflows");
  assert.deepEqual(resolveRoute("workflows", "folder/11111111-1111-4111-8111-111111111111"), { route: "emails", id: "automations/folder/11111111-1111-4111-8111-111111111111" }, "a folder's address");
  assert.equal(activeItem("settings", "team")?.label, "Settings");
  assert.equal(activeItem("forms")?.label, "Forms");
  assert.equal(activeItem("identity", "accounts")?.label, "Identity");
});

test("Apps holds Integrations, and its old addresses open it (docs/audienceful-gaps-plan.md G2)", () => {
  for (const old of ["sources", "integrations", "suite", "payments"]) assert.deepEqual(resolveRoute("settings", old), { route: "apps", id: "" }, old);
  assert.deepEqual(resolveRoute("integrations", ""), { route: "apps", id: "" });
  assert.equal(activeItem("apps")?.label, "Apps");
  assert.ok(!NAV.some((n) => n.label === "Home"), "Home no longer exists");
});

test("Analytics is an Email page, and Newsletters and Email › Brand are gone (G8)", () => {
  assert.deepEqual(emailsPage("analytics"), { page: "analytics", id: "analytics" });
  assert.deepEqual(resolveRoute("analytics", ""), { route: "emails", id: "analytics" });
  assert.equal(activeItem("emails", "analytics")?.label, "Performance");
  const id = "11111111-1111-4111-8111-111111111111";
  // Newsletters were removed: their old addresses open Workflows.
  for (const old of ["newsletters", `newsletters/${id}`, `newsletters/${id}/posts`, `newsletters/${id}/write/${id}`])
    assert.deepEqual(resolveRoute("emails", old), { route: "emails", id: "automations" }, old);
  // Email › Brand was removed: its old addresses open Settings › Brand.
  for (const old of ["brand", "brand/snippets"]) assert.deepEqual(resolveRoute("emails", old), { route: "settings", id: "brand" }, old);
  assert.ok(!NAV.some((n) => ["Newsletters", "Brand"].includes(n.label)), "no Newsletters or Brand item");
});

test("transactional emails, their Logs and Domains are Email pages (docs/transactional-build.md)", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  for (const own of ["transactional/logs", `transactional/${id}`, `transactional/logs/${id}`, "domains", `domains/${id}`, "domains/new", `domains/new/${id}`]) assert.deepEqual(resolveRoute("emails", own), { route: "emails", id: own }, own);
  assert.equal(emailsPage(`transactional/${id}`).open, id);
  assert.equal(emailsPage("transactional/logs").logs, true);
  assert.equal(emailsPage(`transactional/logs/${id}`).send, id);
  assert.equal(emailsPage(`domains/${id}`).open, id);
  // Adding one is a setup: the domain, then its records.
  assert.equal(emailsPage("domains/new").adding, true);
  assert.equal(emailsPage("domains/new").open, undefined);
  assert.deepEqual([emailsPage(`domains/new/${id}`).adding, emailsPage(`domains/new/${id}`).open], [true, id]);
  assert.equal(activeItem("emails", "domains/new")?.label, "Domains");
  // The list itself is Workflows now.
  for (const old of ["transactional", "transactional/nope"]) assert.deepEqual(resolveRoute("emails", old), { route: "emails", id: "automations" }, old);
  assert.deepEqual(resolveRoute("emails", "domains/nope"), { route: "emails", id: "domains" });
  assert.equal(activeItem("emails", `transactional/logs/${id}`)?.label, "Workflows");
  assert.equal(activeItem("emails", `domains/${id}`)?.label, "Domains");
  // Sending domains were at Settings › Sending.
  for (const old of ["sending", "domains"]) assert.deepEqual(resolveRoute("settings", old), { route: "emails", id: "domains" }, old);
});

test("landing pages: the list, Publishing and one page", () => {
  assert.deepEqual(resolveRoute("pages", "sites"), { route: "pages", id: "sites" });
  assert.deepEqual(pagesPage(""), { page: "list", id: "" });
  assert.deepEqual(pagesPage("sites"), { page: "sites", id: "sites" });
  assert.deepEqual(pagesPage("11111111-1111-4111-8111-111111111111"), { page: "page", id: "11111111-1111-4111-8111-111111111111" });
  assert.deepEqual(pagesPage("nope"), { page: "list", id: "" });
});

test("Campaigns opens its list, Tia's notes, one campaign and one piece", () => {
  const plan = "11111111-1111-4111-8111-111111111111";
  const piece = "22222222-2222-4222-8222-222222222222";
  assert.deepEqual(resolveRoute("campaigns", ""), { route: "campaigns", id: "" });
  assert.deepEqual(resolveRoute("campaigns", "notes"), { route: "campaigns", id: "notes" });
  assert.deepEqual(resolveRoute("campaigns", plan), { route: "campaigns", id: plan });
  assert.deepEqual(resolveRoute("campaigns", `${plan}/piece/${piece}`), { route: "campaigns", id: `${plan}/piece/${piece}` });
  assert.deepEqual(resolveRoute("campaigns", "nope/zzz"), { route: "campaigns", id: "" });
  assert.equal(activeItem("campaigns", plan)?.label, "Campaigns");
});

test("Chat has its own sidebar of chats: New chat, Search, Skills and every chat beside Chat and Skills, not in the main one", async () => {
  const { readFile } = await import("node:fs/promises");
  assert.ok(inChats("chat") && inChats("skills"));
  assert.ok(!inChats("forms") && !inChats("campaigns"));
  const bar = await readFile(new URL("../src/components/app/ChatsBar.tsx", import.meta.url), "utf8");
  for (const row of ['label="New chat"', 'label="Search"', 'label="Skills"', "Recents"]) assert.ok(bar.includes(row), row);
  const side = await readFile(new URL("../src/components/app/Sidebar.tsx", import.meta.url), "utf8");
  for (const gone of ['label="New chat"', 'label="Search"', "p.recents", "onNewChat"]) assert.ok(!side.includes(gone), gone);
  // The main sidebar keeps Chat alone at the top, lit on Skills too; phones keep Skills in the top row.
  assert.match(side, /n\.group === "top" && n\.route === "chat"/);
  assert.match(side, /on=\{inChats\(/);
  const app = await readFile(new URL("../src/components/app/ClientApp.tsx", import.meta.url), "utf8");
  assert.match(app, /<PageAside aside=\{chatsBar\}>/);
});
