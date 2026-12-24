import { isReady } from "./emails/audienceWords.ts";
import { isUuid } from "./uuid.ts";
// The sidebar (docs/conversion-layout-plan.md Part 1, laid out like Conversion's): Chat at the top, then Marketing:
// Campaigns, Forms, Emails (Workflows, Performance, Domains; docs/email-workflows-plan.md, docs/transactional-build.md),
// Identity, Social, Blog, Audiences and Templates (Forms and Emails; docs/templates-page.md), with Ads hidden, and Apps
// and Settings at the very bottom. Each item is a route and a page, with its own address; the pages have no tab rows.
// The app opens on Emails › Workflows. Old addresses keep working: they forward to their new page, and the removed
// CRM, Enrichment, Scoring and Scheduling open Workflows. Identity (docs/visitors-plan.md) was called Visitors: /visitors opens it.

export type Route = "chat" | "skills" | "campaigns" | "social" | "workflows" | "forms" | "emails" | "pages" | "blog" | "ads" | "identity" | "templates" | "apps" | "settings";

/** "top": Chat, above everything. "main": the Marketing items. "settings": Apps and Settings, at the bottom. */
export type GroupKey = "top" | "main" | "settings";
export const GROUPS: { key: GroupKey }[] = [{ key: "top" }, { key: "main" }, { key: "settings" }];
/** The small label over the main items. */
export const MAIN_LABEL = "Marketing";

export type NavSection = "social" | "emails";
export const SECTION_LABEL: Record<NavSection, string> = { social: "Social", emails: "Emails" };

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
 * Forms; Emails' pages (docs/email-studio-plan.md). Workflows live in Emails › Automations (folders of workflows;
 * docs/workflows.md), and their old addresses open there. Scheduling (meetings, booking pages, availability, routing
 * to people) was removed: its old addresses open Workflows (resolveRoute).
 */
export const NAV: NavItem[] = [
  item("top", "chat", "Chat"),
  // Tia's skills (docs/tia-skills-plan.md Part 5): each a page at /skills/<slug>.
  item("top", "skills", "Skills"),
  // The six parts in the order a team uses them: Campaigns, Forms, Emails, Identity, Social, Blog. Then what they share:
  // Audiences and Templates.
  // Campaigns that Tia plans with everything on one calendar (docs/tia-campaigns-plan.md); one-off emails are Email › Emails.
  item("main", "campaigns", "Campaigns"),
  item("main", "forms", "Forms"),
  // Emails (docs/email-workflows-plan.md): every email lives in a workflow, and a one-time send is a workflow of one
  // email, so Workflows is the one list of them; its old Campaigns page and canvas addresses still open.
  pageItem("emails", "emails", "automations", "Workflows"),
  // Transactional emails are in it too (docs/transactional-workflows.md): their old addresses light Workflows.
  pageItem("emails", "emails", "analytics", "Performance"),
  // The domains every email goes from (docs/transactional-build.md).
  pageItem("emails", "emails", "domains", "Domains"),
  // Identity (docs/visitors-plan.md): who's on the team's site, as Visitors and Accounts.
  item("main", "identity", "Identity"),
  // Social (docs/social-plan.md): posts in Capybaroar through its partner API, run from here.
  pageItem("social", "social", "", "Calendar"),
  pageItem("social", "social", "posts", "Posts"),
  pageItem("social", "social", "inbox", "Inbox"),
  pageItem("social", "social", "analytics", "Analytics"),
  pageItem("social", "social", "accounts", "Accounts"),
  // Blog (docs/blog-plan.md): posts Tia writes in the brand's voice, published to the team's own CMS. It took Landing
  // pages' place; /pages still opens them until they're removed.
  item("main", "blog", "Blog"),
  mainPage("audiences", "emails", "audiences", "Audiences"),
  // Every form and email template on one page with two sections (docs/templates-page.md): /templates/forms and
  // /templates/emails.
  item("main", "templates", "Templates"),
  // Ads is hidden from the sidebar for now; /ads still opens it.
  item("settings", "apps", "Apps"),
  item("settings", "settings", "Settings"),
];

const ROUTES = new Set<string>([...NAV.map((n) => n.route), "ads", "pages"]);

export const defaultRoute: Route = "chat";
/** Where the app opens, always: Chat, a new chat with Tia. Unknown addresses open there too. */
export const START = { route: "chat" as Route, id: "" };
export const START_PATH = "/chat";
/** Workflows (Emails › Automations): the new home of removed Scheduling and Newsletters addresses. */
const WORKFLOWS = { route: "emails" as Route, id: "automations" };

/**
 * Pages that sit beside Chat's own sidebar of chats (ChatsBar.tsx): on wider screens their items live in that
 * sidebar, and the main sidebar lights Chat for them. Phones have no chats sidebar and keep them in the top row.
 */
export const IN_CHATS: readonly Route[] = ["chat", "skills"];
export const inChats = (route: Route) => IN_CHATS.includes(route);

/**
 * The sidebar item an address belongs to: the route and its page. A workflow and its emails light Workflows, a
 * campaign or a group of campaigns lights Campaigns.
 */
export function activeItem(route: Route, id = ""): NavItem | null {
  const find = (r: Route, page: string) => NAV.find((n) => n.route === r && n.page === page) ?? null;
  if (route === "workflows") return find("emails", "automations");
  // Landing pages still open at /pages until they're removed; Blog took their place in the sidebar.
  if (route === "pages" || route === "blog") return find("blog", "");
  if (route === "social") {
    const p = socialPage(id).page;
    return find("social", p === "calendar" || p === "post" || p === "review" ? "" : p);
  }
  if (route === "emails") {
    const p = emailsPage(id);
    // One-time sends, their canvas and every workflow's emails are part of Workflows.
    if (p.page === "campaigns" || p.page === "transactional") return find("emails", "automations");
    return find("emails", p.page);
  }
  return NAV.find((n) => n.route === route) ?? null;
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

export type SocialPageKey = "calendar" | "review" | "posts" | "inbox" | "analytics" | "accounts" | "post";
/**
 * Social (docs/social-plan.md): the Calendar (""), Approve posts ("review"), Posts, Inbox, Analytics, Accounts, a new post ("post/new") and
 * one post ("post/<id>"). Capybaroar's ids are uuids. Anything else opens the Calendar.
 */
export function socialPage(id: string): { page: SocialPageKey; post: string; id: string } {
  const [a = "", b = ""] = id.split("/");
  if (a === "post" && (b === "new" || isUuid(b))) return { page: "post", post: b, id: `post/${b}` };
  if (a === "review" || a === "posts" || a === "inbox" || a === "analytics" || a === "accounts") return { page: a, post: "", id: a };
  return { page: "calendar", post: "", id: "" };
}

export type EmailsPageKey = "campaigns" | "automations" | "audiences" | "analytics" | "transactional" | "domains";
/** The emails route's pages and their names (docs/conversion-layout-plan.md Part 1). Analytics is called Performance. */
export const EMAILS_TABS: Tab<EmailsPageKey>[] = [
  { value: "campaigns", label: "Campaigns" },
  { value: "analytics", label: "Performance" },
  { value: "automations", label: "Workflows" },
  { value: "audiences", label: "Audiences" },
  { value: "transactional", label: "Logs" },
  { value: "domains", label: "Domains" },
];

/**
 * Emails' page from its address: "" or "campaigns" is Campaigns, "campaigns/<id>" one email in the studio,
 * "campaigns/group/<id>" a group, "automations/<id>" one workflow open beside its folders, "automations/new" the
 * templates, the rest by name. The old tabs forward: Journeys to Automations. Library is gone: it opens Workflows, as
 * does anything else.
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

const TEMPLATE_SLUG = /^[a-z0-9-]{3,80}$/;
export type TemplatesSection = "forms" | "emails";
/** Templates' address (docs/templates-page.md): a section, and the template open in it: forms, emails/<template>. */
export function templatesPage(id: string): { section: TemplatesSection; id: string; open?: string } {
  const [a = "", b = ""] = id.split("/");
  const section = a === "emails" ? "emails" : "forms";
  return TEMPLATE_SLUG.test(b) ? { section, id: `${section}/${b}`, open: b } : { section, id: section };
}

/** Transactional addresses: one email's editor (transactional/<id>), the logs and one send in them. The old list opens Workflows, which holds them all. */
function transactionalPage(b: string, c: string): { page: "transactional" | "automations"; id: string; open?: string; logs?: true; send?: string } {
  if (b === "logs") return isUuid(c) ? { page: "transactional", id: `transactional/logs/${c}`, logs: true, send: c } : { page: "transactional", id: "transactional/logs", logs: true };
  return isUuid(b) ? { page: "transactional", id: `transactional/${b}`, open: b } : { page: "automations", id: "automations" };
}

export function emailsPage(id: string): { page: EmailsPageKey; id: string; open?: string; group?: string; wf?: string; tab?: CampaignTab; view?: AudienceView; logs?: true; send?: string; adding?: true } {
  const [raw = "", b = "", c = ""] = id.split("/");
  if (raw === "audiences") return audiencesPage(b, c);
  if (raw === "transactional") return transactionalPage(b, c);
  // Adding one is a setup (AddDomain.tsx): domains/new, then domains/new/<id> for its records.
  if (raw === "domains" && b === "new") return isUuid(c) ? { page: "domains", id: `domains/new/${c}`, open: c, adding: true } : { page: "domains", id: "domains/new", adding: true };
  if (raw === "domains") return isUuid(b) ? { page: "domains", id: `domains/${b}`, open: b } : { page: "domains", id: "domains" };
  if ((raw === "automations" || raw === "journeys") && (b === "new" || isUuid(b))) return { page: "automations", id: `automations/${b}`, wf: b };
  // One folder of workflows (docs/workflows.md): automations/folder/<id>, or "none" for workflows in no folder.
  if (raw === "automations" && b === "folder" && (isUuid(c) || c === "none")) return { page: "automations", id: `automations/folder/${c}`, wf: `folder/${c}` };
  // An automation's emails open as their own group: campaigns/group/wf:<workflow id> (docs/email-unify-plan.md, E3);
  // the old System emails' address (campaigns/group/system) opens as an empty group.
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
 * Landing pages' screens (route "pages", docs/landing-sites-plan.md): the list (""), Where pages live ("sites") and one
 * page's editor (<id>). Anything else opens the list. Each lights Landing pages.
 */
export function pagesPage(id: string): { page: "list" | "sites" | "page"; id: string } {
  const [a = ""] = id.split("/");
  if (a === "sites") return { page: "sites", id: "sites" };
  return isUuid(a) ? { page: "page", id: a } : { page: "list", id: "" };
}

/** Identity's two tabs (docs/visitors-plan.md): Visitors (""), and Accounts ("accounts"). Anything else opens Visitors. */
export type IdentityTab = "visitors" | "accounts";
export function identityPage(id: string): { tab: IdentityTab; id: string } {
  return id.split("/")[0] === "accounts" ? { tab: "accounts", id: "accounts" } : { tab: "visitors", id: "" };
}

// Old addresses ---------------------------------------------------------------------------------------------------

/** Old first parts of an address and where they open now: the route, and the page inside it. */
const MOVED: Record<string, { route: Route; id?: string; keepId?: boolean }> = {
  journeys: { route: "emails", id: "automations" },
  nurture: { route: "emails", id: "automations" },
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
  forms: { route: "forms", id: "" },
  email: { route: "emails", id: "" },
};

/** Settings pages that moved. Calendar sign-ins went with Scheduling. */
const SETTINGS_MOVED: Record<string, { route: Route; id: string }> = {
  calendar: WORKFLOWS,
  calendars: WORKFLOWS,
  payments: { route: "apps", id: "" },
  sources: { route: "apps", id: "" },
  integrations: { route: "apps", id: "" },
  suite: { route: "apps", id: "" },
  // Sending domains are a page of Emails (docs/transactional-build.md); who emails come from stays at Settings › Sender.
  sending: { route: "emails", id: "domains" },
  domains: { route: "emails", id: "domains" },
};

/** Scheduling's old first parts (removed). */
const REMOVED = new Set(["scheduling", "meetings", "routing", "reps", "availability", "book", "booking"]);

/**
 * The screen for an address's first part and the rest. Unknown and removed addresses (the CRM, Enrichment, Scoring
 * and the old testing screens) open Email › Campaigns; moved ones open their new home. /visitors, Identity's
 * old name, opens Identity.
 */
export function resolveRoute(first: string, id: string): { route: Route; id: string } {
  const [a = "", ...rest] = id.split("/");
  // Social accounts moved from Campaigns to Social (docs/social-plan.md).
  if (first === "campaigns" && a === "accounts") return { route: "social", id: "accounts" };
  if (first === "campaigns") return { route: "campaigns", id: campaignsPage(id).id };
  // Templates: its own addresses, and the old ones inside Forms, Emails and Workflows (the website links to those).
  if (first === "templates") return { route: "templates", id: templatesPage(id).id };
  if ((first === "forms" || first === "emails") && a === "templates") return { route: "templates", id: templatesPage(`${first}/${rest[0] ?? ""}`).id };
  if (first === "workflows" && a === "templates") return { route: "templates", id: templatesPage(`emails/${rest[0] ?? ""}`).id };
  if (first === "emails" && a === "automations" && rest[0] === "templates") return { route: "templates", id: templatesPage(`emails/${rest[1] ?? ""}`).id };
  if (first === "social") return { route: "social", id: socialPage(id).id };
  // Scheduling was removed (meetings, meeting types, availability, routing to people, the old Reps page): its
  // addresses open Workflows. Its old Webhooks page is Settings › Webhooks.
  if (first === "scheduling" && (a === "webhooks" || (a === "settings" && rest[0] === "webhooks"))) return { route: "settings", id: "webhooks" };
  if (REMOVED.has(first)) return { ...WORKFLOWS };
  if (first === "identity" || first === "visitors") return { route: "identity", id: identityPage(id).id };
  if (first === "settings" && SETTINGS_MOVED[a]) return { ...SETTINGS_MOVED[a] };
  if (first === "reports") return REPORTS[a] ?? REPORTS[""]!;
  // Workflows live in Emails › Automations: folders of workflows, one open beside them (/emails/automations/<id>);
  // /emails/automations/new picks a template. Old /workflows addresses, and links made with the "workflows" route,
  // open there.
  if (first === "workflows") return { route: "emails", id: emailsPage(["automations", a, ...rest].join("/")).id };
  // Newsletters were removed: their old addresses open Workflows. Email › Brand went too: its
  // addresses (Brand, Brand › Snippets) open Settings › Brand.
  if (first === "emails" && a === "newsletters") return { ...WORKFLOWS };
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
const HUES: Record<string, Hue> = { chat: "lilac", skills: "lilac", campaigns: "pink", social: "sky", audiences: "teal", emails: "amber", workflows: "indigo", forms: "sage", pages: "orange", blog: "orange", ads: "cyan", identity: "rose", templates: "cyan" };

/** A sidebar item's hue: its section's, else its own key's, else its route's. */
export const hueOf = (n: Pick<NavItem, "key" | "route" | "section">): Hue => HUES[n.section ?? ""] ?? HUES[n.key] ?? HUES[n.route] ?? "gray";
