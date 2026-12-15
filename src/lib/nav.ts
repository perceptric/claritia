import { isUuid } from "./uuid.ts";
// The sidebar (docs/conversion-layout-plan.md Part 1, laid out like Conversion's): Chat at the top, then Marketing:
// Audiences, Email (Campaigns, Performance, Newsletters, Transactional, Brand), Workflows, Forms, Scheduling (each
// meeting page), Landing pages and Ads, with Apps and Settings at the very bottom. Each item is a route and a page,
// with its own address; the pages have no tab rows. The app opens on Forms. Old addresses keep working: they forward
// to their new page, and the removed CRM, Enrichment, Scoring and Visitors open Forms.

export type Route = "chat" | "meetings" | "workflows" | "routing" | "forms" | "scheduling" | "emails" | "pages" | "ads" | "apps" | "settings";

/** "top": Chat, above everything. "main": the Marketing items. "settings": Apps and Settings, at the bottom. */
export type GroupKey = "top" | "main" | "settings";
export const GROUPS: { key: GroupKey }[] = [{ key: "top" }, { key: "main" }, { key: "settings" }];
/** The small label over the main items. */
export const MAIN_LABEL = "Marketing";

export type NavSection = "meetings" | "emails";
export const SECTION_LABEL: Record<NavSection, string> = { meetings: "Scheduling", emails: "Email" };

export type NavItem = {
  /** Unique, for keys and the command bar. */
  key: string;
  route: Route;
  /** The page inside the route ("" is the route's first page). */
  page: string;
  label: string;
  group: GroupKey;
  /** The small label the item sits under. */
  section?: NavSection;
};

const item = (group: GroupKey, route: Route, label: string): NavItem => ({ key: route, route, page: "", label, group });
/** A main item that is one page of a route (Audiences and Workflows live in the emails route). */
const mainPage = (key: string, route: Route, page: string, label: string): NavItem => ({ key, route, page, label, group: "main" });
const pageItem = (section: NavSection, route: Route, page: string, label: string): NavItem => ({ key: `${section}-${page || "home"}`, route, page, label, group: "main", section });

/**
 * Forms (each form picks the meeting); Meetings' pages (a Dynamic meeting picks the person; Availability holds hours,
 * teams and who's away; docs/on-submission.md); Emails' pages (docs/email-studio-plan.md). Workflows live in Emails ›
 * Automations (folders of workflows, meeting reminders included; docs/workflows.md), and their old addresses open
 * there. Routing has no item of its own: its old addresses open where its parts went (resolveRoute).
 */
export const NAV: NavItem[] = [
  item("top", "chat", "Chat"),
  mainPage("audiences", "emails", "audiences", "Audiences"),
  pageItem("emails", "emails", "campaigns", "Campaigns"),
  pageItem("emails", "emails", "analytics", "Performance"),
  pageItem("emails", "emails", "newsletters", "Newsletters"),
  pageItem("emails", "emails", "transactional", "Transactional"),
  pageItem("emails", "emails", "brand", "Brand"),
  mainPage("workflows", "emails", "automations", "Workflows"),
  item("main", "forms", "Forms"),
  pageItem("meetings", "scheduling", "types", "Meeting types"),
  pageItem("meetings", "scheduling", "upcoming", "Upcoming"),
  pageItem("meetings", "scheduling", "availability", "Availability"),
  pageItem("meetings", "scheduling", "booking", "Booking page"),
  pageItem("meetings", "scheduling", "links", "Links and polls"),
  item("main", "pages", "Landing pages"),
  item("main", "ads", "Ads"),
  item("settings", "apps", "Apps"),
  item("settings", "settings", "Settings"),
];

const ROUTES = new Set<string>([...NAV.map((n) => n.route), "meetings", "routing"]);

export const defaultRoute: Route = "emails";
/** Where the app opens: Email › Campaigns. Unknown and removed addresses open it too. */
export const START = { route: "emails" as Route, id: "campaigns" };
export const START_PATH = "/emails/campaigns";

/**
 * The sidebar item an address belongs to: the route and its page. One meeting lights Upcoming, a routing page lights
 * Meeting types, a meeting type lights Meeting types, a workflow and its emails light Workflows, a campaign or a group
 * of campaigns lights Campaigns.
 */
export function activeItem(route: Route, id = ""): NavItem | null {
  const find = (r: Route, page: string) => NAV.find((n) => n.route === r && n.page === page) ?? null;
  if (route === "meetings") return find("scheduling", "upcoming");
  if (route === "routing") return find("scheduling", "types");
  if (route === "workflows") return find("emails", "automations");
  if (route === "scheduling") return find("scheduling", schedulingPage(id).page);
  if (route === "emails") {
    const p = emailsPage(id);
    // A workflow's emails (wf:<id>) and the System emails open on the canvas but belong to Workflows.
    if (p.page === "campaigns" && p.group && (p.group.startsWith("wf:") || p.group === "system")) return find("emails", "automations");
    return find("emails", p.page);
  }
  return NAV.find((n) => n.route === route) ?? null;
}

/**
 * Routing's amber dot: the default policy has something to fix (a rep who gets leads has no calendar, or a rule's
 * team has nobody; `routing_action` from 094, reading teams from 096). Before 094 there's no count, so no dot.
 */
export function inboundDots(r: { routing_action?: number }): { routing: boolean } {
  return { routing: (r.routing_action ?? 0) > 0 };
}

// Tabs inside a route -----------------------------------------------------------------------------------------------

export type Tab<T extends string = string> = { value: T; label: string };



/** One meeting (<id>); the list of upcoming meetings lives in Meetings › Upcoming. Anything else opens the list. */
export function meetingsPage(id: string): { page: "list" | "meeting"; id: string } {
  const [a = ""] = id.split("/");
  return isUuid(a) ? { page: "meeting", id: a } : { page: "list", id: "" };
}

export type RoutingPageKey = "" | "teams" | "activity";
export const ROUTING_TABS: Tab<RoutingPageKey>[] = [
  { value: "", label: "Policies" },
  { value: "teams", label: "Teams" },
  { value: "activity", label: "Activity" },
];

/**
 * Routing's tabs (docs/routing-workflow.md Section 3): Policies ("", one policy's editor at "policies/<id>"), Teams
 * ("teams", one team at "teams/<id>", the working-hours editor at "teams/availability" and its views
 * "teams/availability/calendars"...) and Activity ("activity", one run at "activity/<run>", the review list at
 * "activity/review" and errors at "activity/errors"). Older addresses forward: Assignment and its pages (setup,
 * rules, versions/<n>, flow...) to Policies; Sales reps (reps, team, teams) and its availability editor to Teams;
 * History (history, leads, log, held, review) to Activity.
 */
export function routingPage(id: string): { page: RoutingPageKey; sub: string; id: string } {
  const [raw = "", b = "", c = ""] = id.split("/");
  const a = ({ reps: "teams", team: "teams", history: "activity", leads: "activity", log: "activity", held: "review", review: "review" } as Record<string, string>)[raw] ?? raw;
  if (a === "policies" && isUuid(b)) return { page: "", sub: b, id: `policies/${b}` };
  if (a === "teams") {
    if (b === "availability") {
      const tab = (["calendars", "team", "days-off"] as string[]).includes(c) ? c : "";
      return { page: "teams", sub: tab ? `availability/${tab}` : "availability", id: tab ? `teams/availability/${tab}` : "teams/availability" };
    }
    return isUuid(b) ? { page: "teams", sub: b, id: `teams/${b}` } : { page: "teams", sub: "", id: "teams" };
  }
  if (a === "review" || (a === "activity" && b === "review")) return { page: "activity", sub: "review", id: "activity/review" };
  if (a === "activity" && b === "errors") return { page: "activity", sub: "errors", id: "activity/errors" };
  if (a === "activity") return isUuid(b) ? { page: "activity", sub: b, id: `activity/${b}` } : { page: "activity", sub: "", id: "activity" };
  return { page: "", sub: "", id: "" };
}

/** Teams: the list (""), one team (<id>) and the working-hours editor with its views ("availability", "availability/team"...). */
export function teamsPage(sub: string): { page: "list" | "team" | "availability"; sub: string } {
  const [a = "", b = ""] = sub.split("/");
  if (isUuid(a)) return { page: "team", sub: a };
  if (a !== "availability") return { page: "list", sub: "" };
  const tab = (["calendars", "team", "days-off"] as string[]).includes(b) ? b : "";
  return { page: "availability", sub: tab };
}

export type SchedulingPageKey = "types" | "upcoming" | "availability" | "booking" | "links";
export type AvailabilityTab = "schedules" | "calendars" | "team" | "days-off";
/** The icon beside each Meetings tab (the screen draws it, from src/components/Icons.tsx). */
export type SchedulingTabIcon = "grid" | "monitor" | "calendar" | "link";
export const SCHEDULING_TABS: (Tab<SchedulingPageKey> & { icon: SchedulingTabIcon })[] = [
  { value: "types", label: "Meeting types", icon: "grid" },
  { value: "upcoming", label: "Upcoming", icon: "calendar" },
  { value: "availability", label: "Availability", icon: "calendar" },
  { value: "booking", label: "Booking page", icon: "monitor" },
  { value: "links", label: "Links and polls", icon: "link" },
];

export type EmailsPageKey = "campaigns" | "automations" | "newsletters" | "transactional" | "audiences" | "analytics" | "brand";
/** The emails route's pages and their names (docs/conversion-layout-plan.md Part 1). Analytics is called Performance. */
export const EMAILS_TABS: Tab<EmailsPageKey>[] = [
  { value: "campaigns", label: "Campaigns" },
  { value: "analytics", label: "Performance" },
  { value: "newsletters", label: "Newsletters" },
  { value: "transactional", label: "Transactional" },
  { value: "brand", label: "Brand" },
  { value: "automations", label: "Workflows" },
  { value: "audiences", label: "Audiences" },
];

/**
 * Emails' page from its address: "" or "campaigns" is Campaigns, "campaigns/<id>" one email in the studio,
 * "campaigns/group/<id>" a group, "automations/<id>" one workflow open beside its folders, "automations/new" the
 * templates, the rest by name. The old tabs forward: Journeys to Automations. Templates and Library are gone (Tia writes each new email): they open Workflows, as does anything else.
 */
export type NewsletterTab = "home" | "posts" | "subscribers" | "stats" | "grow" | "website" | "settings" | "write" | "publish" | "live" | "welcome";
const NEWSLETTER_TABS = new Set<string>(["posts", "subscribers", "stats", "grow", "website", "settings", "welcome"]);
const NEWSLETTER_POST_TABS = new Set<string>(["write", "publish", "live"]);

export function emailsPage(id: string): { page: EmailsPageKey; id: string; open?: string; group?: string; wf?: string; pub?: string; issue?: string; tx?: string; tab?: NewsletterTab; post?: string; sub?: "snippets" } {
  const [raw = "", b = "", c = "", d = ""] = id.split("/");
  // Email › Brand › Snippets (docs/transactional-newsletter-v4-plan.md K2): brand/snippets.
  if (raw === "brand" && b === "snippets") return { page: "brand", id: "brand/snippets", sub: "snippets" };
  // One newsletter (docs/newsletter-plan.md): newsletters/<topic id>, and one issue's report (docs/newsletter-v2-plan.md
  // W2.4): newsletters/<topic id>/issues/<email id>.
  if (raw === "newsletters" && isUuid(b) && c === "issues" && isUuid(d)) return { page: "newsletters", id: `newsletters/${b}/issues/${d}`, pub: b, issue: d };
  // Newsletters v3 (docs/newsletter-v3-plan.md): the newsletter's own menu, newsletters/<topic id>/<tab>, and one post
  // in the writer, the publish step or its live page: newsletters/<topic id>/<write | publish | live>/<email id>.
  if (raw === "newsletters" && isUuid(b) && NEWSLETTER_POST_TABS.has(c) && isUuid(d)) return { page: "newsletters", id: `newsletters/${b}/${c}/${d}`, pub: b, tab: c as NewsletterTab, post: d };
  if (raw === "newsletters" && isUuid(b) && NEWSLETTER_TABS.has(c)) return { page: "newsletters", id: `newsletters/${b}/${c}`, pub: b, tab: c as NewsletterTab };
  if (raw === "newsletters" && isUuid(b)) return { page: "newsletters", id: `newsletters/${b}`, pub: b };
  // One transactional email (docs/audienceful-gaps-plan.md G6): transactional/<email id>, and its sends: transactional/logs.
  // One send in Logs (transactional/logs/<send id>), the API requests tab, and an MCP approval link (206, T7, T12).
  if (raw === "transactional" && b === "logs" && isUuid(c)) return { page: "transactional", id: `transactional/logs/${c}`, tx: "logs", open: c };
  if (raw === "transactional" && b === "approve" && /^[A-Za-z0-9_-]{20,100}$/.test(c)) return { page: "transactional", id: `transactional/approve/${c}`, tx: "approve", open: c };
  if (raw === "transactional" && b === "requests") return { page: "transactional", id: "transactional/requests", tx: "requests" };
  if (raw === "transactional" && (isUuid(b) || b === "logs")) return { page: "transactional", id: `transactional/${b}`, tx: b };
  if ((raw === "automations" || raw === "journeys") && (b === "new" || isUuid(b))) return { page: "automations", id: `automations/${b}`, wf: b };
  // One folder of workflows (docs/workflows.md): automations/folder/<id>, or "none" for workflows in no folder.
  if (raw === "automations" && b === "folder" && (isUuid(c) || c === "none")) return { page: "automations", id: `automations/folder/${c}`, wf: `folder/${c}` };
  // An automation's emails open as their own group: campaigns/group/wf:<workflow id> (docs/email-unify-plan.md, E3);
  // the System emails as campaigns/group/system (docs/system-emails.md).
  if (raw === "campaigns" && b === "group" && (isUuid(c) || c === "ungrouped" || c === "system" || c === "transactional" || (c.startsWith("wf:") && isUuid(c.slice(3))))) return { page: "campaigns", id: `campaigns/group/${c}`, group: c };
  if (raw === "campaigns" && isUuid(b)) return { page: "campaigns", id: `campaigns/${b}`, open: b };
  // Email › Campaigns: every one-off email, as groups or a list (docs/conversion-layout-plan.md Part 3).
  if (raw === "campaigns" && !b) return { page: "campaigns", id: "campaigns" };
  if (raw === "performance") return { page: "analytics", id: "analytics" };
  const a = ({ journeys: "automations" } as Record<string, string>)[raw] ?? raw;
  if (a === "automations" || a === "newsletters" || a === "transactional" || a === "audiences" || a === "analytics" || a === "brand") return { page: a, id: a };
  // There's no Emails page: every email is edited in its workflow. Its old address opens Workflows.
  return { page: "automations", id: "automations" };
}


/**
 * Meetings' tabs (route "scheduling", once Calendar): Meetings with one type open in the panel ("types/<id>" or
 * "types/new") or in the full editor ("types/<id>/all"), Upcoming (the meetings on the calendar, once CRM ›
 * Meetings), Availability (everyone's hours, calendars and who's away, read by forms and booking pages alike:
 * "availability", "availability/team"...), Booking page, and Links and polls. Meeting settings is gone: its old
 * addresses open Settings › Integrations (Stripe) and Settings › Webhooks (see resolveRoute); Routing › Teams' old
 * availability addresses open here.
 * Anything else opens Meetings.
 */
export function schedulingPage(id: string): { page: SchedulingPageKey; sub: string; id: string } {
  const [a = "", b = "", c = ""] = id.split("/");
  if (a === "types") {
    if (isUuid(b) && c === "all") return { page: "types", sub: `${b}/all`, id: `types/${b}/all` };
    return isUuid(b) || b === "new" ? { page: "types", sub: b, id: `types/${b}` } : { page: "types", sub: "", id: "types" };
  }
  if (a === "availability") {
    const tab = (["calendars", "team", "days-off"] as string[]).includes(b) ? b : "";
    return { page: "availability", sub: tab, id: tab ? `availability/${tab}` : "availability" };
  }
  if (a === "booking" || a === "links" || a === "upcoming") return { page: a, sub: "", id: a };
  return { page: "types", sub: "", id: "types" };
}

/** Availability's view from its address part ("" is Schedules). */
export const availabilityPage = (sub: string): AvailabilityTab => (sub === "calendars" || sub === "team" || sub === "days-off" ? sub : "schedules");

// Old addresses ---------------------------------------------------------------------------------------------------

/** Old first parts of an address and where they open now: the route, and the page inside it. */
const MOVED: Record<string, { route: Route; id?: string; keepId?: boolean }> = {
  journeys: { route: "emails", id: "automations" },
  nurture: { route: "emails", id: "automations" },
  templates: { route: "emails", id: "automations" },
  analytics: { route: "emails", id: "analytics" },
  performance: { route: "emails", id: "analytics" },
  audiences: { route: "emails", id: "audiences" },
  campaigns: { route: "emails", id: "campaigns" },
  contacts: { route: "emails", id: "audiences" },
  integrations: { route: "apps" },
  "landing-pages": { route: "pages" },
};


/** Reports' old pages, now inside the sections they're about. */
const REPORTS: Record<string, { route: Route; id: string }> = {
  "": { route: "emails", id: "campaigns" },
  reps: { route: "forms", id: "" },
  speed: { route: "scheduling", id: "upcoming" },
  forms: { route: "forms", id: "" },
  email: { route: "emails", id: "" },
};

/** Settings and Scheduling pages that moved. */
const SETTINGS_MOVED: Record<string, { route: Route; id: string }> = {
  calendar: { route: "scheduling", id: "availability/calendars" },
  calendars: { route: "scheduling", id: "availability/team" },
  payments: { route: "apps", id: "" },
  sources: { route: "apps", id: "" },
  integrations: { route: "apps", id: "" },
  suite: { route: "apps", id: "" },
};

/**
 * The screen for an address's first part and the rest. Unknown and removed addresses (the CRM, Enrichment, Scoring,
 * Visitors and the old testing screens) open Email › Campaigns; moved ones open their new home.
 */
export function resolveRoute(first: string, id: string): { route: Route; id: string } {
  const [a = "", ...rest] = id.split("/");
  // Meeting types lived under Meetings; booking forms under Scheduling. The list of meetings is Meetings › Upcoming;
  // one meeting keeps its own page. Availability lives in Meetings (it was Routing › Teams'); the old Reps page is
  // Routing › Teams.
  if (first === "meetings" && a === "types") return { route: "scheduling", id: ["types", ...rest].join("/") };
  if (first === "meetings") return isUuid(a) ? { route: "meetings", id: a } : { route: "scheduling", id: "upcoming" };
  if (first === "scheduling" && a === "forms") return { route: "forms", id: "" };
  const availability = (tab: string | undefined) => ({ route: "scheduling" as Route, id: schedulingPage(["availability", ...(tab ? [tab] : [])].join("/")).id });
  if (first === "availability") return availability(a);
  if (first === "routing" && a === "teams" && rest[0] === "availability") return availability(rest[1]);
  if (first === "reps" && a === "availability") return availability(rest[0]);
  // Routing's parts moved (docs/on-submission.md): its policies are meetings now, its teams and reps are in
  // Availability › Team. One policy's page and the activity log still open where they were.
  if (first === "reps" || (first === "routing" && (routingPage(id).page === "teams" || ["reps", "team"].includes(a)))) return availability("team");
  if (first === "routing" && routingPage(id).page === "" && !routingPage(id).sub) return { route: "scheduling", id: "types" };
  if (first === "settings" && SETTINGS_MOVED[a]) return SETTINGS_MOVED[a];
  // Meeting reminders are a workflow now.
  if (first === "scheduling" && (a === "reminders" || (a === "settings" && rest[0] === "reminders"))) return { route: "emails", id: "automations" };
  // Meeting settings is gone: Stripe is a card in Settings › Integrations, webhooks are Settings › Webhooks.
  if (first === "scheduling" && (a === "webhooks" || (a === "settings" && rest[0] === "webhooks"))) return { route: "settings", id: "webhooks" };
  if (first === "scheduling" && (a === "settings" || a === "payments")) return { route: "apps", id: "" };
  if (first === "reports") return REPORTS[a] ?? REPORTS[""]!;
  // Workflows live in Emails › Automations: folders of workflows, one open beside them (/emails/automations/<id>);
  // /emails/automations/new picks a template. Old /workflows addresses, and links made with the "workflows" route,
  // open there.
  if (first === "workflows") return { route: "emails", id: emailsPage(["automations", a, ...rest].join("/")).id };
  if (first === "emails") return { route: "emails", id: emailsPage(id).id };
  if (ROUTES.has(first)) return { route: first as Route, id };
  const m = MOVED[first];
  if (!m) return { ...START };
  if (m.keepId && id) return { route: m.route, id: m.id ? `${m.id}/${id}` : id };
  return { route: m.route, id: m.id && !m.keepId ? m.id : "" };
}
