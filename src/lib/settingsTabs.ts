// Settings pages, grouped the way the Settings sidebar shows them (same layout as Arrowsterr). Calendar, Calendars and
// Payments went with Scheduling (src/lib/nav.ts forwards them); Integrations is the Apps page
// (docs/audienceful-gaps-plan.md G2), and its old addresses open there. The CRM's pages (imports, sync log, data model), Visitors'
// (sites, identity, account alerts) and Scoring's are gone; their old addresses open Workspace, the first page.

export type SettingsTab = "sources" | "webhooks" | "sender" | "team" | "workspace" | "keys" | "profile" | "brand" | "business" | "link_domain" | "billing" | "fields" | "tags";
/** `line` sits under the page title: one short line, like Twenty. */
export type SettingsGroup = { label: string; tabs: { id: SettingsTab; label: string; line: string }[] };

// The order of the demo's Settings list (docs/redesign-plan.md R2): Workspace, Team, Fields, Tags, Sender, Brand,
// Business (the business map, docs/tia-business-map-plan.md), Billing, Developers, with Link domain beside its kin and Profile last. Sending domains are Emails › Domains.
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    label: "Workspace",
    tabs: [
      { id: "workspace", label: "Workspace", line: "Workspace name and region" },
      { id: "team", label: "Team", line: "Members and roles" },
    ],
  },
  {
    label: "Contacts",
    tabs: [
      { id: "fields", label: "Fields", line: "Contact fields" },
      { id: "tags", label: "Tags", line: "Contact labels" },
    ],
  },
  {
    label: "Email",
    tabs: [
      { id: "sender", label: "Sender", line: "Default sender name and address" },
    ],
  },
  {
    label: "Brand",
    tabs: [
      { id: "brand", label: "Brand", line: "Logo, colors, fonts and voice for your forms, pages and emails" },
      { id: "business", label: "Business", line: "Offers, audiences and goals Tia works from" },
      { id: "link_domain", label: "Link domain", line: "Custom domain for forms and pages" },
    ],
  },
  { label: "Billing", tabs: [{ id: "billing", label: "Billing", line: "Plan and monthly usage" }] },
  {
    label: "Developers",
    tabs: [
      { id: "keys", label: "API keys", line: "Keys for your applications and the CLI" },
      { id: "webhooks", label: "Webhooks", line: "Send contact events to your endpoint" },
    ],
  },
  { label: "Account", tabs: [{ id: "profile", label: "Profile", line: "Sign-in and personal details" }] },
];

/** The page for an address: old names land on their new pages, unknown ones on the first. */
export function settingsTab(id: string): SettingsTab {
  const moved: Record<string, SettingsTab> = { sending: "sender", api: "keys", developers: "keys", general: "workspace", members: "team" };
  const all = SETTINGS_GROUPS.flatMap((g) => g.tabs.map((t) => t.id));
  return (all as string[]).includes(id) ? (id as SettingsTab) : (moved[id] ?? "workspace");
}
