// The Apps page's shelves (docs/apps-page.md): the groups its list shows, each app's one short line, and its search. Fewer and wider
// than CATS, which setup and Form › Sync still sort by. Data only, so the browser and tests can load it.

import type { Cat } from "./appGroups.ts";

export const SHELVES = [
  { id: "crm", label: "CRM" },
  { id: "email", label: "Email and messaging" },
  { id: "forms", label: "Forms and websites" },
  { id: "commerce", label: "Payments and sign-in" },
  { id: "data", label: "Sheets and databases" },
  { id: "tasks", label: "Tasks and tickets" },
  { id: "files", label: "Documents and files" },
  { id: "analytics", label: "Analytics and ads" },
  { id: "ai", label: "AI and automation" },
] as const;
export type Shelf = (typeof SHELVES)[number]["id"];

const SHELF_OF: Record<Cat, Shelf> = {
  crm: "crm",
  email: "email",
  chat: "email",
  form: "forms",
  site: "forms",
  content: "forms",
  pay: "commerce",
  shop: "commerce",
  auth: "commerce",
  sheets: "data",
  warehouse: "data",
  work: "tasks",
  docs: "files",
  growth: "analytics",
  automation: "ai",
  other: "ai",
};
export const shelfOf = (c: Cat): Shelf => SHELF_OF[c];

/** The page's list: every app, the short ways in, a shelf, or Migrate. */
export type AppsPick = "all" | "recommended" | "connected" | "migrate" | Shelf;
const PICKS: readonly string[] = ["all", "recommended", "connected", "migrate", ...SHELVES.map((s) => s.id)];
/** What /apps/<id> opens. "move" is Migrate's old address; anything else is every app. */
export const appsPick = (id: string | undefined): AppsPick => (id === "move" ? "migrate" : id && PICKS.includes(id) ? (id as AppsPick) : "all");

/** The part's address inside /apps. */
export const appsId = (p: AppsPick): string => (p === "all" ? "" : p);

/** Each app in a few words, never its own name again: the page shows the name right above. Longer words are on the app's own page. */
export const APP_LINES: Record<string, string> = {
  hubspot: "Marketing, sales and service",
  salesforce: "Leads, opportunities and accounts",
  omniscient: "Contacts, deals and deal rooms",
  pipedrive: "Simple deal pipeline",
  attio: "Flexible records and workflows",
  close: "Calling, email and texting",
  zoho: "Leads, contacts and deals",
  dynamics: "Microsoft's sales and service",
  gohighlevel: "Marketing for agencies",
  freshsales: "Phone, email and lead scoring",
  copper: "Works inside Google Workspace",
  keap: "Made for small businesses",
  monday: "Pipelines and contacts",
  mailchimp: "Newsletters and campaigns",
  klaviyo: "Email and SMS for stores",
  activecampaign: "Email and automations",
  brevo: "Email, SMS and chat",
  kit: "Newsletters for creators",
  mailerlite: "Newsletters and automations",
  teams: "Work chat and meetings",
  discord: "Chat for communities",
  twilio: "Text messages from workflows",
  typeform: "One-question-at-a-time forms",
  tally: "Document-style forms",
  webflow: "Forms on your Webflow site",
  framer: "Add form submissions to lists",
  wix: "Add form submissions to lists",
  ghost: "Add members to lists",
  wordpress: "Add your forms to pages",
  squarespace: "Add your forms to pages",
  stripe_pay: "Payments on your forms",
  stripe: "Add customers to lists",
  paypal: "Payments on your forms",
  square: "Payments on your forms",
  shopify: "Customers, orders and checkouts",
  clerk: "Add sign-ups to lists",
  auth0: "Add sign-ups to lists",
  supabase_auth: "Add sign-ups to lists",
  postgres: "Open-source database",
  mysql: "Open-source database",
  google_sheets: "Shared spreadsheets",
  airtable: "Spreadsheet and database in one",
  excel: "Microsoft's spreadsheets",
  notion: "Notes, docs and databases",
  intercom: "Support and sales chats",
  linear: "Issues for software teams",
  trello: "Boards, lists and cards",
  clickup: "Tasks, docs and projects",
  monday_work: "Projects, tasks and boards",
  smartsuite: "Projects and processes",
  zendesk: "Customer support tickets",
  freshdesk: "Customer support tickets",
  google_docs: "Shared documents",
  docusign: "E-signatures",
  pandadoc: "Proposals, quotes and contracts",
  google_drive: "File storage",
  onedrive: "Microsoft's file storage",
  dropbox: "File storage and sharing",
  box: "File storage for businesses",
  s3: "Amazon's file storage",
  segment: "Customer data for other tools",
  posthog: "Product analytics and replays",
  mixpanel: "Product analytics",
  amplitude: "Product analytics",
  meta_ads: "Facebook and Instagram",
  google_ads: "Google Search and YouTube",
  linkedin_ads: "Campaign spend and leads",
  zapier: "Workflows between your apps",
  make: "Visual automations",
  claude: "Use Claritia from your chats",
  chatgpt: "Use Claritia from your chats",
  claude_code: "Use Claritia from your terminal",
  cursor: "Use Claritia from your editor",
  codex: "OpenAI's coding agent",
  api: "Send and read your own data",
};

/** The apps shown first on their shelf, and under Recommended (docs/audienceful-gaps-plan.md G2). */
export const RECOMMENDED: ReadonlySet<string> = new Set(["hubspot", "attio", "stripe", "stripe_pay", "shopify", "mailchimp", "kit", "google_sheets", "typeform", "tally", "webflow", "zapier", "make", "clerk", "framer"]);

export type Findable = { key: string; name: string; shelf: Shelf };
const shelfLabel = (s: Shelf) => SHELVES.find((x) => x.id === s)!.label;

/** Search over every app: names that start with the words, then names that hold them, then kinds of app ("crm", "tickets"). */
export function findApps<T extends Findable>(apps: T[], q: string): T[] {
  const words = q.trim().toLowerCase();
  if (!words) return apps;
  const rank = (a: T) => {
    const name = a.name.toLowerCase();
    if (name.startsWith(words)) return 0;
    if (name.includes(words)) return 1;
    return `${shelfLabel(a.shelf)} ${APP_LINES[a.key] ?? ""}`.toLowerCase().includes(words) ? 2 : -1;
  };
  return apps
    .map((a) => ({ a, r: rank(a) }))
    .filter((x) => x.r >= 0)
    .sort((x, y) => x.r - y.r)
    .map((x) => x.a);
}

/** Recommended apps first, the rest in the catalog's order. */
export const shelfOrder = <T extends Findable>(apps: T[]): T[] => [...apps].sort((a, b) => Number(RECOMMENDED.has(b.key)) - Number(RECOMMENDED.has(a.key)));
