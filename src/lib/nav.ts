import { isReady } from "./emails/audienceWords.ts";
import { isUuid } from "./uuid.ts";
// The sidebar (docs/conversion-layout-plan.md Part 1, laid out like Conversion's): Chat at the top, then Marketing:
// Audiences, Emails (Workflows, Performance; docs/email-workflows-plan.md), Forms, Scheduling (each meeting page), Landing pages and Ads,
// with Apps and Settings at the very bottom. Each item is a route and a page,
// with its own address; the pages have no tab rows. The app opens on Forms. Old addresses keep working: they forward
// to their new page, and the removed CRM, Enrichment, Scoring and Visitors open Forms.

export type Route = "chat" | "campaigns" | "social" | "meetings" | "workflows" | "routing" | "forms" | "scheduling" | "emails" | "pages" | "ads" | "apps" | "settings";

/** "top": Chat, above everything. "main": the Marketing items. "settings": Apps and Settings, at the bottom. */
export type GroupKey = "top" | "main" | "settings";
export const GROUPS: { key: GroupKey }[] = [{ key: "top" }, { key: "main" }, { key: "settings" }];
/** The small label over the main items. */
export const MAIN_LABEL = "Marketing";

export type NavSection = "social" | "meetings" | "emails";
export const SECTION_LABEL: Record<NavSection, string> = { social: "Social", meetings: "Scheduling", emails: "Emails" };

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
  // Campaigns that Tia plans with everything on one calendar (docs/tia-campaigns-plan.md); one-off emails are Email › Emails.
  item("main", "campaigns", "Campaigns"),
  // Social (docs/social-plan.md): posts in Capybaroar through its partner API, run from here.
  pageItem("social", "social", "", "Calendar"),
  pageItem("social", "social", "posts", "Posts"),
  pageItem("social", "social", "inbox", "Inbox"),
  pageItem("social", "social", "analytics", "Analytics"),
  pageItem("social", "social", "accounts", "Accounts"),
  mainPage("audiences", "emails", "audiences", "Audiences"),
  // Emails (docs/email-workflows-plan.md): every email lives in a workflow, and a one-time send is a workflow of one
  // email, so Workflows is the one list of them; its old Campaigns page and canvas addresses still open.
  pageItem("emails", "emails", "automations", "Workflows"),
  pageItem("emails", "emails", "analytics", "Performance"),
  item("main", "forms", "Forms"),
  // Scheduling in three pages (docs/scheduling-simplify-plan.md Part B).
  pageItem("meetings", "scheduling", "upcoming", "Meetings"),
  pageItem("meetings", "scheduling", "types", "Meeting types"),
  pageItem("meetings", "scheduling", "availability", "Availability"),
  item("main", "pages", "Landing pages"),
  // Ads is hidden from the sidebar for now; /ads still opens it.
  item("settings", "apps", "Apps"),
  item("settings", "settings", "Settings"),
];

const ROUTES = new Set<string>([...NAV.map((n) => n.route), "meetings", "routing", "ads"]);

export const defaultRoute: Route = "emails";
/** Where the app opens: Emails › Workflows. */
export const START = { route: "emails" as Route, id: "automations" };
export const START_PATH = "/emails/automations";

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
  if (route === "social") {
    const p = socialPage(id).page;
    return find("social", p === "calendar" || p === "post" ? "" : p);
  }
  if (route === "emails") {
    const p = emailsPage(id);
    // One-time sends, their canvas and every workflow's emails are part of Workflows.
    if (p.page === "campaigns") return find("emails", "automations");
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



export const PLAN_TABS = ["overview", "tasks", "pieces", "calendar", "docs", "results", "activity"] as const;
export type PlanTab = (typeof PLAN_TABS)[number];
export type CampaignsPage = {
  page: "home" | "tasks" | "templates" | "notes" | "plan" | "piece";
  plan: string;
  piece: string;
  /** A saved view's id on the home or All tasks, or "" for the first. */
  view: string;
  tab: PlanTab;
  /** A task or doc open over the campaign page. */
  task: string;
  doc: string;
  id: string;
};
const isPlanTab = (t: string): t is PlanTab => (PLAN_TABS as readonly string[]).includes(t);

/**
 * Campaigns (docs/campaigns-notion-plan.md, Addresses): the home ("", or "v/<view>"), every task ("tasks",
 * "tasks/<view>"), templates, Tia's notes, one campaign ("<id>", "<id>/<tab>"), a task or doc over it
 * ("<id>/task/<task>", "<id>/doc/<doc>"), and a social or blog piece in its editor ("<id>/piece/<piece>").
 * Anything else opens the home.
 */
export function campaignsPage(id: string): CampaignsPage {
  const [a = "", b = "", c = ""] = id.split("/");
  const base: CampaignsPage = { page: "home", plan: "", piece: "", view: "", tab: "overview", task: "", doc: "", id: "" };
  if (a === "notes") return { ...base, page: "notes", id: "notes" };
  if (a === "templates") return { ...base, page: "templates", id: "templates" };
  if (a === "tasks") return isUuid(b) ? { ...base, page: "tasks", view: b, id: `tasks/${b}` } : { ...base, page: "tasks", id: "tasks" };
  if (a === "v" && isUuid(b)) return { ...base, view: b, id: `v/${b}` };
  if (!isUuid(a)) return base;
  const plan = { ...base, page: "plan" as const, plan: a, id: a };
  if (b === "piece" && isUuid(c)) return { ...plan, page: "piece", piece: c, id: `${a}/piece/${c}` };
  if (b === "task" && isUuid(c)) return { ...plan, tab: "tasks", task: c, id: `${a}/task/${c}` };
  if (b === "doc" && isUuid(c)) return { ...plan, tab: "docs", doc: c, id: `${a}/doc/${c}` };
  if (isPlanTab(b) && b !== "overview") return { ...plan, tab: b, id: `${a}/${b}` };
  return plan;
}

export type SocialPageKey = "calendar" | "posts" | "inbox" | "analytics" | "accounts" | "post";
/**
 * Social (docs/social-plan.md): the Calendar (""), Posts, Inbox, Analytics, Accounts, a new post ("post/new") and
 * one post ("post/<id>"). Capybaroar's ids are uuids. Anything else opens the Calendar.
 */
export function socialPage(id: string): { page: SocialPageKey; post: string; id: string } {
  const [a = "", b = ""] = id.split("/");
  if (a === "post" && (b === "new" || isUuid(b))) return { page: "post", post: b, id: `post/${b}` };
  if (a === "posts" || a === "inbox" || a === "analytics" || a === "accounts") return { page: a, post: "", id: a };
  return { page: "calendar", post: "", id: "" };
}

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

export type SchedulingPageKey = "types" | "upcoming" | "availability";
export type AvailabilityTab = "schedules" | "calendars" | "team" | "days-off";
/** The icon beside each Meetings tab (the screen draws it, from src/components/Icons.tsx). */
export type SchedulingTabIcon = "grid" | "monitor" | "calendar" | "link";
export const SCHEDULING_TABS: (Tab<SchedulingPageKey> & { icon: SchedulingTabIcon })[] = [
  { value: "upcoming", label: "Meetings", icon: "calendar" },
  { value: "types", label: "Meeting types", icon: "grid" },
  { value: "availability", label: "Availability", icon: "calendar" },
];

export type EmailsPageKey = "campaigns" | "automations" | "audiences" | "analytics";
/** The emails route's pages and their names (docs/conversion-layout-plan.md Part 1). Analytics is called Performance. */
export const EMAILS_TABS: Tab<EmailsPageKey>[] = [
  { value: "campaigns", label: "Campaigns" },
  { value: "analytics", label: "Performance" },
  { value: "automations", label: "Workflows" },
  { value: "audiences", label: "Audiences" },
];

/**
 * Emails' page from its address: "" or "campaigns" is Campaigns, "campaigns/<id>" one email in the studio,
 * "campaigns/group/<id>" a group, "automations/<id>" one workflow open beside its folders, "automations/new" the
 * templates, the rest by name. The old tabs forward: Journeys to Automations. Templates and Library are gone (Tia writes each new email): they open Workflows, as does anything else.
 */
/** A campaign's tabs (docs/campaign-page-plan.md): campaigns/<id>/<tab>. */
export const CAMPAIGN_TABS = ["overview", "design", "performance", "recipients"] as const;
export type CampaignTab = (typeof CAMPAIGN_TABS)[number];

/**
 * The view open in Audiences (docs/audiences-table-plan.md): the table of every audience (`home`), Everyone, a list
 * (`list:<id>`), a segment (`seg:<id>`), a ready-made view (`ready:<key>`), Imports or Blocked addresses.
 */
export type AudienceView = "home" | "everyone" | "imports" | "blocked" | `list:${string}` | `seg:${string}` | `ready:${string}`;
/** A workflow's group of emails: wf:<id>. */
const WF = "wf:";
/** Each view's address part after "audiences/", by its prefix. */
const AUDIENCE_PART: Record<string, string> = { list: "list", seg: "segment", ready: "ready" };
const AUDIENCE_PREFIX: Record<string, string> = { list: "list", segment: "seg", ready: "ready" };

/** A view's address inside Emails: audiences, audiences/everyone, audiences/list/<id>, audiences/segment/<id>... */
export function audienceViewId(view: AudienceView): string {
  if (view === "home") return "audiences";
  if (view === "everyone" || view === "imports" || view === "blocked") return `audiences/${view}`;
  const [kind = "", rest = ""] = view.split(":");
  return `audiences/${AUDIENCE_PART[kind] ?? kind}/${rest}`;
}

/** The view an Audiences address opens; anything unknown opens the table. */
function audiencesPage(b: string, c: string): { page: "audiences"; id: string; view?: AudienceView } {
  if (b === "everyone" || b === "imports" || b === "blocked") return { page: "audiences", id: `audiences/${b}`, view: b };
  const prefix = AUDIENCE_PREFIX[b];
  const fits = prefix === "ready" ? isReady(c) : isUuid(c);
  if (!prefix || !fits) return { page: "audiences", id: "audiences" };
  const view = `${prefix}:${c}` as AudienceView;
  return { page: "audiences", id: audienceViewId(view), view };
}

export function emailsPage(id: string): { page: EmailsPageKey; id: string; open?: string; group?: string; wf?: string; tab?: CampaignTab; view?: AudienceView } {
  const [raw = "", b = "", c = ""] = id.split("/");
  if (raw === "audiences") return audiencesPage(b, c);
  if ((raw === "automations" || raw === "journeys") && (b === "new" || isUuid(b))) return { page: "automations", id: `automations/${b}`, wf: b };
  // One folder of workflows (docs/workflows.md): automations/folder/<id>, or "none" for workflows in no folder.
  if (raw === "automations" && b === "folder" && (isUuid(c) || c === "none")) return { page: "automations", id: `automations/folder/${c}`, wf: `folder/${c}` };
  // An automation's emails open as their own group: campaigns/group/wf:<workflow id> (docs/email-unify-plan.md, E3);
  // the System emails as campaigns/group/system (docs/system-emails.md).
  if (raw === "campaigns" && b === "group" && (isUuid(c) || c === "ungrouped" || c === "system" || (c.startsWith(WF) && isUuid(c.slice(WF.length))))) return { page: "campaigns", id: `campaigns/group/${c}`, group: c };
  if (raw === "campaigns" && isUuid(b)) {
    const tab = (CAMPAIGN_TABS as readonly string[]).includes(c) ? (c as CampaignTab) : undefined;
    return { page: "campaigns", id: tab ? `campaigns/${b}/${tab}` : `campaigns/${b}`, open: b, ...(tab ? { tab } : {}) };
  }
  // One-time sends live in Workflows now (docs/email-workflows-plan.md): the old Campaigns list opens there.
  if (raw === "performance") return { page: "analytics", id: "analytics" };
  const a = ({ journeys: "automations" } as Record<string, string>)[raw] ?? raw;
  if (a === "automations" || a === "audiences" || a === "analytics") return { page: a, id: a };
  // There's no Emails page: every email is edited in its workflow. Its old address opens Workflows.
  return { page: "automations", id: "automations" };
}


/**
 * Scheduling's three pages (route "scheduling", docs/scheduling-simplify-plan.md Part B): Meetings ("upcoming"), Meeting
 * types with one type open in the panel ("types/<id>", "types/new"), the booking page sheet ("types/booking") or links
 * and polls shown ("types/links"), and Availability, one page ("availability/<section>" scrolls to a section). Old
 * addresses: "booking" and "links" open Meeting types with the sheet or the links, a type's "all" editor opens its
 * panel, and Availability's old tabs open their section.
 * Anything else opens Meeting types.
 */
export function schedulingPage(id: string): { page: SchedulingPageKey; sub: string; id: string } {
  const [a = "", b = ""] = id.split("/");
  if (a === "types") {
    if (isUuid(b) || b === "new" || b === "booking" || b === "links") return { page: "types", sub: b, id: `types/${b}` };
    return { page: "types", sub: "", id: "types" };
  }
  if (a === "booking" || a === "links") return { page: "types", sub: a, id: `types/${a}` };
  if (a === "availability") {
    const section = (["calendars", "days-off"] as string[]).includes(b) ? b : "";
    return { page: "availability", sub: section, id: section ? `availability/${section}` : "availability" };
  }
  if (a === "upcoming") return { page: "upcoming", sub: "", id: a };
  return { page: "types", sub: "", id: "types" };
}

/**
 * Landing pages' screens (route "pages", docs/landing-sites-plan.md): the list (""), Where pages live ("sites") and one
 * page's editor (<id>). Anything else opens the list. Each lights Landing pages.
 */
export function pagesPage(id: string): { page: "list" | "sites" | "page"; id: string } {
  const [a = ""] = id.split("/");
  if (a === "sites") return { page: "sites", id: "sites" };
  return isUuid(a) ? { page: "page", id: a } : { page: "list", id: "" };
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
  contacts: { route: "emails", id: "audiences" },
  integrations: { route: "apps" },
  "landing-pages": { route: "pages" },
};


/** Reports' old pages, now inside the sections they're about. */
const REPORTS: Record<string, { route: Route; id: string }> = {
  "": { route: "emails", id: "automations" },
  reps: { route: "forms", id: "" },
  speed: { route: "scheduling", id: "upcoming" },
  forms: { route: "forms", id: "" },
  email: { route: "emails", id: "" },
};

/** Settings and Scheduling pages that moved. */
const SETTINGS_MOVED: Record<string, { route: Route; id: string }> = {
  calendar: { route: "scheduling", id: "availability/calendars" },
  calendars: { route: "settings", id: "team" },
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
  // Social accounts moved from Campaigns to Social (docs/social-plan.md).
  if (first === "campaigns" && a === "accounts") return { route: "social", id: "accounts" };
  if (first === "campaigns") return { route: "campaigns", id: campaignsPage(id).id };
  if (first === "social") return { route: "social", id: socialPage(id).id };
  // Meeting types lived under Meetings; booking forms under Scheduling. The list of meetings is Meetings › Upcoming;
  // one meeting keeps its own page. Availability lives in Meetings (it was Routing › Teams'); the old Reps page is
  // Routing › Teams.
  if (first === "meetings" && a === "types") return { route: "scheduling", id: ["types", ...rest].join("/") };
  if (first === "meetings") return isUuid(a) ? { route: "meetings", id: a } : { route: "scheduling", id: "upcoming" };
  if (first === "scheduling" && a === "forms") return { route: "forms", id: "" };
  // Teams moved to Settings › Team (docs/scheduling-simplify-plan.md Part B); the other old tabs are sections of Availability.
  const availability = (tab: string | undefined) => (tab === "team" ? { route: "settings" as Route, id: "team" } : { route: "scheduling" as Route, id: schedulingPage(["availability", ...(tab ? [tab] : [])].join("/")).id });
  if (first === "scheduling" && a === "availability" && rest[0] === "team") return availability("team");
  if (first === "availability") return availability(a);
  if (first === "routing" && a === "teams" && rest[0] === "availability") return availability(rest[1]);
  if (first === "reps" && a === "availability") return availability(rest[0]);
  // Routing's parts moved (docs/on-submission.md): its policies are meetings now, its teams and reps are in
  // Settings › Team. One policy's page and the activity log still open where they were.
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
  // Newsletters and Transactional were removed: their old addresses open Email › Campaigns. Email › Brand went too: its
  // addresses (Brand, Brand › Snippets) open Settings › Brand.
  if (first === "emails" && (a === "newsletters" || a === "transactional")) return { ...START };
  if (first === "emails" && a === "brand") return { route: "settings", id: "brand" };
  if (first === "emails") return { route: "emails", id: emailsPage(id).id };
  if (ROUTES.has(first)) return { route: first as Route, id };
  const m = MOVED[first];
  if (!m) return { ...START };
  if (m.keepId && id) return { route: m.route, id: m.id ? `${m.id}/${id}` : id };
  return { route: m.route, id: m.id && !m.keepId ? m.id : "" };
}

// Color by section (docs/brand.md) -----------------------------------------------------------------------------------

/** The hues a sidebar item's icon tile can take. Gray is for Apps and Settings. */
export type Hue = "lilac" | "pink" | "sky" | "teal" | "amber" | "indigo" | "sage" | "rose" | "orange" | "cyan" | "gray";

/** Each part of the app's hue: Chat is Tia's lilac, each Marketing item its own, Apps and Settings gray. */
const HUES: Record<string, Hue> = { chat: "lilac", campaigns: "pink", social: "sky", audiences: "teal", emails: "amber", workflows: "indigo", forms: "sage", meetings: "rose", scheduling: "rose", pages: "orange", ads: "cyan" };

/** A sidebar item's hue: its section's, else its own key's, else its route's. */
export const hueOf = (n: Pick<NavItem, "key" | "route" | "section">): Hue => HUES[n.section ?? ""] ?? HUES[n.key] ?? HUES[n.route] ?? "gray";
