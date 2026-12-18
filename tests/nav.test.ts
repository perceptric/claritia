import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activeItem,
  availabilityPage,
  defaultRoute,
  EMAILS_TABS,
  emailsPage,
  GROUPS,
  meetingsPage,
  NAV,
  pagesPage,
  resolveRoute,
  ROUTING_TABS,
  routingPage,
  SCHEDULING_TABS,
  schedulingPage,
  teamsPage,
} from "../src/lib/nav.ts";

test("the sidebar is laid out like Conversion: Chat, then Marketing (Audiences, Email, Workflows, Forms, Scheduling, Landing pages; Ads hidden), with Apps and Settings at the bottom", () => {
  assert.deepEqual(
    GROUPS.map((g) => g.key),
    ["top", "main", "settings"],
  );
  const by = (g: string) => NAV.filter((n) => n.group === g).map((n) => n.label);
  assert.deepEqual(NAV.map((n) => n.label), ["Chat", "Campaigns", "Calendar", "Posts", "Inbox", "Analytics", "Accounts", "Audiences", "Workflows", "Performance", "Forms", "Meetings", "Meeting types", "Availability", "Landing pages", "Apps", "Settings"]);
  assert.deepEqual(by("top"), ["Chat"]);
  assert.deepEqual(NAV.filter((n) => n.section === "meetings").map((n) => n.page), SCHEDULING_TABS.map((t) => t.value), "every Scheduling page is an item");
  // Every page of the emails route but Campaigns is an item: one-time sends live in Workflows (docs/email-workflows-plan.md).
  assert.deepEqual(NAV.filter((n) => n.route === "emails").map((n) => n.page).sort(), EMAILS_TABS.map((t) => t.value).filter((v) => v !== "campaigns").sort());
  assert.deepEqual(NAV.filter((n) => n.section === "emails").map((n) => n.label), ["Workflows", "Performance"]);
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
  assert.deepEqual(resolveRoute("ads", ""), { route: "ads", id: "" });
  assert.deepEqual(resolveRoute("chat", ""), { route: "chat", id: "" });
  // The CRM, Enrichment, Scoring, Segments and Visitors are gone: their addresses open Email › Campaigns.
  for (const gone of ["companies", "opportunities", "objects", "enrichment", "scoring", "segments", "visitors", "signals", "leads", "people", "accounts"])
    assert.deepEqual(resolveRoute(gone, "11111111-1111-4111-8111-111111111111"), { route: "emails", id: "automations" }, gone);
  assert.equal(defaultRoute, "emails");
  assert.equal(new Set(NAV.map((n) => `${n.route}/${n.page}`)).size, NAV.length, "one item per page");
  assert.equal(new Set(NAV.map((n) => n.key)).size, NAV.length, "keys are unique");
  assert.deepEqual(ROUTING_TABS.map((t) => t.label), ["Policies", "Teams", "Activity"]);
  assert.deepEqual(SCHEDULING_TABS.map((t) => t.label), ["Meetings", "Meeting types", "Availability"]);
  assert.equal(NAV.find((n) => n.route === "scheduling")?.page, "upcoming", "Scheduling lists Meetings first");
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
  assert.deepEqual(resolveRoute("emails", "templates"), { route: "emails", id: "automations" }, "Templates is gone: Tia writes each new email");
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
  assert.deepEqual(resolveRoute("reports", "speed"), { route: "scheduling", id: "upcoming" });
  assert.deepEqual(resolveRoute("reports", "forms"), { route: "forms", id: "" });
  // These open Email's first page, which is Workflows (emailsPage("") is Workflows).
  assert.deepEqual(resolveRoute("reports", "email"), { route: "emails", id: "" });
  assert.deepEqual(resolveRoute("analytics", ""), { route: "emails", id: "analytics" });
  assert.equal(emailsPage("").page, "automations");
  assert.deepEqual(resolveRoute("templates", ""), { route: "emails", id: "automations" });
  // Landing pages and Ads are back (docs/conversion-layout-plan.md).
  assert.deepEqual(resolveRoute("ads", "x"), { route: "ads", id: "x" });
  // Booking forms are forms.
  assert.deepEqual(resolveRoute("scheduling", "forms"), { route: "forms", id: "" });
  const id = "0b7c6a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21";
  assert.deepEqual(resolveRoute("meetings", "types"), { route: "scheduling", id: "types" });
  assert.deepEqual(resolveRoute("meetings", `types/${id}`), { route: "scheduling", id: `types/${id}` });
  assert.deepEqual(resolveRoute("settings", "calendar"), { route: "scheduling", id: "availability/calendars" });
  assert.deepEqual(resolveRoute("settings", "calendars"), { route: "settings", id: "team" });
  assert.deepEqual(resolveRoute("settings", "payments"), { route: "apps", id: "" }, "Stripe is a card in Apps");
  assert.deepEqual(resolveRoute("settings", "lead_scoring"), { route: "settings", id: "lead_scoring" }, "Settings opens Integrations for it");
  assert.deepEqual(resolveRoute("settings", "team"), { route: "settings", id: "team" });
});

test("Inbound's old addresses open their new home", () => {
  const id = "0b7c6a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21";
  // CRM › Meetings is Meetings › Upcoming; one meeting keeps its page.
  assert.deepEqual(resolveRoute("meetings", ""), { route: "scheduling", id: "upcoming" });
  assert.deepEqual(resolveRoute("meetings", "nope"), { route: "scheduling", id: "upcoming" });
  assert.deepEqual(resolveRoute("meetings", id), { route: "meetings", id });
  assert.equal(activeItem("meetings", "11111111-1111-4111-8111-111111111111")?.label, "Meetings", "one meeting lights Meetings");
  // Calendar (scheduling) keeps its address and tabs; Availability is a Meetings tab again (it was Routing › Teams').
  assert.deepEqual(resolveRoute("scheduling", "types"), { route: "scheduling", id: "types" });
  assert.deepEqual(resolveRoute("scheduling", "availability"), { route: "scheduling", id: "availability" });
  assert.deepEqual(schedulingPage("availability/calendars"), { page: "availability", sub: "calendars", id: "availability/calendars" });
  assert.deepEqual(schedulingPage("availability/team"), { page: "availability", sub: "", id: "availability" });
  assert.deepEqual(schedulingPage("availability/nope"), { page: "availability", sub: "", id: "availability" });
  assert.deepEqual(resolveRoute("availability", "team"), { route: "settings", id: "team" });
  assert.deepEqual(resolveRoute("routing", "teams/availability"), { route: "scheduling", id: "availability" });
  assert.deepEqual(resolveRoute("routing", "teams/availability/days-off"), { route: "scheduling", id: "availability/days-off" });
  // The Reps page, then Routing › Sales reps, is Routing › Teams; its availability editor is in Meetings.
  assert.deepEqual(resolveRoute("reps", ""), { route: "settings", id: "team" });
  assert.deepEqual(resolveRoute("reps", "availability"), { route: "scheduling", id: "availability" });
  assert.deepEqual(resolveRoute("reps", "availability/calendars"), { route: "scheduling", id: "availability/calendars" });
  assert.deepEqual(resolveRoute("reps", "nope"), { route: "settings", id: "team" });
  // Routing's parts moved: policies are meetings, teams are in Availability; one policy and the activity log stay.
  assert.deepEqual(resolveRoute("routing", ""), { route: "scheduling", id: "types" });
  assert.deepEqual(resolveRoute("routing", "setup"), { route: "scheduling", id: "types" });
  assert.deepEqual(resolveRoute("routing", "teams"), { route: "settings", id: "team" });
  assert.deepEqual(resolveRoute("routing", `teams/${id}`), { route: "settings", id: "team" });
  assert.deepEqual(resolveRoute("routing", `policies/${id}`), { route: "routing", id: `policies/${id}` });
  assert.deepEqual(resolveRoute("routing", "activity/review"), { route: "routing", id: "activity/review" });
  // Routing's old tabs forward inside Routing: Assignment to Policies, Sales reps to Teams, History to Activity.
  for (const old of ["setup", "rules", "flow", "versions/3"]) assert.equal(routingPage(old).id, "");
  for (const old of ["reps", "team", "teams"]) assert.equal(routingPage(old).id, "teams");
  assert.equal(routingPage("leads").id, "activity");
  assert.equal(routingPage(`leads/${id}`).id, `activity/${id}`);
  assert.equal(routingPage("leads/review").id, "activity/review");
  assert.deepEqual(routingPage("reps/availability"), { page: "teams", sub: "availability", id: "teams/availability" });
  assert.deepEqual(routingPage("reps/availability/team"), { page: "teams", sub: "availability/team", id: "teams/availability/team" });
  assert.deepEqual(routingPage("teams/availability/nope"), { page: "teams", sub: "availability", id: "teams/availability" });
  assert.deepEqual(teamsPage(""), { page: "list", sub: "" });
  assert.deepEqual(teamsPage(id), { page: "team", sub: id });
  assert.deepEqual(teamsPage("availability"), { page: "availability", sub: "" });
  assert.deepEqual(teamsPage("availability/days-off"), { page: "availability", sub: "days-off" });
  assert.deepEqual(teamsPage("availability/nope"), { page: "availability", sub: "" });
  assert.deepEqual(teamsPage("nope"), { page: "list", sub: "" });
  assert.deepEqual(schedulingPage("upcoming"), { page: "upcoming", sub: "", id: "upcoming" });
  assert.equal(schedulingPage("availability").page, "availability", "Availability is a Meetings tab");
});

test("the testing screens, Home and unknown addresses open Email › Campaigns, where the app starts", () => {
  for (const old of ["tests", "blocks", "map", "runs", "environments", "schedules", "approvals", "insights", "home", "nope", ""]) assert.deepEqual(resolveRoute(old, "x"), { route: "emails", id: "automations" });
});

test("current addresses keep their record", () => {
  assert.deepEqual(resolveRoute("forms", "abc"), { route: "forms", id: "abc" });
});

test("meetings: the list and one meeting", () => {
  const id = "0b7c6a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21";
  assert.deepEqual(meetingsPage(""), { page: "list", id: "" });
  assert.deepEqual(meetingsPage(id), { page: "meeting", id });
  assert.deepEqual(meetingsPage("nope"), { page: "list", id: "" });
});

test("routing: Policies with one policy open, Teams with one team, Activity with a run, the review list and errors", () => {
  const run = "0b7c6a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21";
  assert.deepEqual(routingPage(""), { page: "", sub: "", id: "" });
  assert.deepEqual(routingPage(`policies/${run}`), { page: "", sub: run, id: `policies/${run}` });
  assert.deepEqual(routingPage("policies/nope"), { page: "", sub: "", id: "" });
  assert.deepEqual(routingPage("teams"), { page: "teams", sub: "", id: "teams" });
  assert.deepEqual(routingPage(`teams/${run}`), { page: "teams", sub: run, id: `teams/${run}` });
  assert.deepEqual(routingPage("activity"), { page: "activity", sub: "", id: "activity" });
  assert.deepEqual(routingPage(`activity/${run}`), { page: "activity", sub: run, id: `activity/${run}` });
  assert.deepEqual(routingPage("activity/nope"), { page: "activity", sub: "", id: "activity" });
  assert.deepEqual(routingPage("activity/review"), { page: "activity", sub: "review", id: "activity/review" });
  assert.deepEqual(routingPage("activity/errors"), { page: "activity", sub: "errors", id: "activity/errors" });
  // History's old addresses.
  assert.deepEqual(routingPage("history"), { page: "activity", sub: "", id: "activity" });
  assert.equal(routingPage(`history/${run}`).id, `activity/${run}`);
  assert.equal(routingPage(`log/${run}`).id, `activity/${run}`);
  for (const old of ["review", "held", "leads/review", "history/review"]) assert.equal(routingPage(old).id, "activity/review");
  for (const old of ["setup", "rules", "overview", "regions", "company-types", "flow", "versions/3"]) assert.equal(routingPage(old).id, "");
  for (const bad of ["handoffs", "versions/0", "versions", "nope", "nope/1"]) assert.deepEqual(routingPage(bad), { page: "", sub: "", id: "" });
});

test("scheduling tabs", () => {
  const id = "0b7c6a8e-1f2d-4c3b-9a8e-7d6c5b4a3f21";
  assert.deepEqual(schedulingPage(""), { page: "types", sub: "", id: "types" });
  assert.deepEqual(schedulingPage(`types/${id}`), { page: "types", sub: id, id: `types/${id}` });
  assert.deepEqual(schedulingPage("types/new"), { page: "types", sub: "new", id: "types/new" });
  assert.deepEqual(schedulingPage("types/nope"), { page: "types", sub: "", id: "types" });
  assert.equal(availabilityPage(""), "schedules");
  assert.equal(availabilityPage("days-off"), "days-off");
  assert.deepEqual(schedulingPage(`types/${id}/all`), { page: "types", sub: id, id: `types/${id}` }, "the old full editor opens the panel");
  assert.deepEqual(schedulingPage("types/new/all"), { page: "types", sub: "new", id: "types/new" });
  assert.equal(schedulingPage("upcoming").page, "upcoming");
  assert.deepEqual(schedulingPage("booking"), { page: "types", sub: "booking", id: "types/booking" }, "the booking page is a sheet on Meeting types");
  assert.deepEqual(schedulingPage("links"), { page: "types", sub: "links", id: "types/links" }, "links and polls are under Meeting types");
  assert.ok(SCHEDULING_TABS.every((t) => t.icon), "every tab has its icon");
  // Meeting settings is gone: Stripe is in Settings › Integrations, webhooks in Settings › Webhooks. Reminders are a workflow.
  assert.equal(SCHEDULING_TABS.some((t) => (t.value as string) === "settings"), false);
  assert.equal(schedulingPage("settings").page, "types");
  assert.deepEqual(resolveRoute("scheduling", "settings/reminders"), { route: "emails", id: "automations" });
  assert.deepEqual(resolveRoute("scheduling", "reminders"), { route: "emails", id: "automations" });
  for (const old of ["settings", "settings/payments", "payments"]) assert.deepEqual(resolveRoute("scheduling", old), { route: "apps", id: "" }, old);
  for (const old of ["settings/webhooks", "webhooks"]) assert.deepEqual(resolveRoute("scheduling", old), { route: "settings", id: "webhooks" }, old);
  for (const gone of ["forms", "ai", "notetaker"]) assert.equal(schedulingPage(gone).page, "types");
});

test("every page lights its one sidebar item", () => {
  assert.equal(activeItem("routing")?.label, "Meeting types", "a policy or the activity log lights Meeting types");
  assert.equal(activeItem("scheduling", "")?.label, "Meeting types");
  assert.equal(activeItem("scheduling", "types/11111111-1111-4111-8111-111111111111/all")?.label, "Meeting types");
  assert.equal(activeItem("scheduling", "availability/calendars")?.label, "Availability");
  assert.equal(activeItem("scheduling", "links")?.label, "Meeting types");
  assert.equal(activeItem("emails", "")?.label, "Workflows", "the old Emails address opens Workflows");
  assert.equal(activeItem("emails", "campaigns/group/11111111-1111-4111-8111-111111111111")?.label, "Workflows", "a group of one-time sends lights Workflows");
  assert.equal(activeItem("emails", "campaigns/group/wf:11111111-1111-4111-8111-111111111111")?.label, "Workflows", "a workflow's emails light Workflows");
  assert.equal(activeItem("emails", "campaigns/group/system")?.label, "Workflows", "the meeting emails light Workflows");
  assert.equal(activeItem("emails", "campaigns/11111111-1111-4111-8111-111111111111")?.label, "Workflows", "a one-time send lights Workflows");
  assert.equal(activeItem("emails", "campaigns")?.label, "Workflows");
  assert.equal(activeItem("chat")?.label, "Chat");
  assert.equal(activeItem("pages", "11111111-1111-4111-8111-111111111111")?.label, "Landing pages");
  assert.equal(activeItem("pages", "sites")?.label, "Landing pages", "Publishing lights Landing pages");
  assert.equal(activeItem("ads"), null, "Ads is hidden from the sidebar");
  assert.equal(activeItem("emails", "automations/11111111-1111-4111-8111-111111111111")?.label, "Workflows");
  assert.equal(activeItem("emails", "automations/folder/11111111-1111-4111-8111-111111111111")?.label, "Workflows");
  assert.equal(activeItem("emails", "audiences")?.label, "Audiences");
  assert.equal(activeItem("workflows")?.label, "Workflows", "a workflow lights Workflows");
  assert.deepEqual(resolveRoute("workflows", "folder/11111111-1111-4111-8111-111111111111"), { route: "emails", id: "automations/folder/11111111-1111-4111-8111-111111111111" }, "a folder's address");
  assert.equal(activeItem("settings", "team")?.label, "Settings");
  assert.equal(activeItem("forms")?.label, "Forms");
});

test("Apps holds Integrations, and its old addresses open it (docs/audienceful-gaps-plan.md G2)", () => {
  for (const old of ["sources", "integrations", "suite", "payments"]) assert.deepEqual(resolveRoute("settings", old), { route: "apps", id: "" }, old);
  assert.deepEqual(resolveRoute("integrations", ""), { route: "apps", id: "" });
  assert.deepEqual(resolveRoute("scheduling", "payments"), { route: "apps", id: "" });
  assert.equal(activeItem("apps")?.label, "Apps");
  assert.ok(!NAV.some((n) => n.label === "Home"), "Home is gone");
});

test("Analytics is an Email page, and Newsletters, Transactional and Email › Brand are gone (G8)", () => {
  assert.deepEqual(emailsPage("analytics"), { page: "analytics", id: "analytics" });
  assert.deepEqual(resolveRoute("analytics", ""), { route: "emails", id: "analytics" });
  assert.equal(activeItem("emails", "analytics")?.label, "Performance");
  const id = "11111111-1111-4111-8111-111111111111";
  // Newsletters and Transactional were removed: their old addresses open Workflows.
  for (const old of ["newsletters", `newsletters/${id}`, `newsletters/${id}/posts`, `newsletters/${id}/write/${id}`, "transactional", "transactional/logs", `transactional/${id}`])
    assert.deepEqual(resolveRoute("emails", old), { route: "emails", id: "automations" }, old);
  // Email › Brand was removed: its old addresses open Settings › Brand.
  for (const old of ["brand", "brand/snippets"]) assert.deepEqual(resolveRoute("emails", old), { route: "settings", id: "brand" }, old);
  assert.ok(!NAV.some((n) => ["Newsletters", "Transactional", "Brand"].includes(n.label)), "no Newsletters, Transactional or Brand item");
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
