// Settings pages, grouped the way the Settings sidebar shows them (same layout as Arrowsterr). Calendar and Calendars
// live in Meetings › Availability (src/lib/nav.ts forwards them); Integrations is the Apps page (docs/audienceful-gaps-plan.md
// G2), and its old addresses open there; and meeting
// webhooks are Settings › Webhooks (Meeting settings is gone). The CRM's pages (imports, sync log, data model), Visitors'
// (sites, identity, account alerts) and Scoring's are gone; their old addresses open Workspace, the first page.

export type SettingsTab = "sources" | "webhooks" | "sending" | "sender" | "team" | "calendars" | "workspace" | "payments" | "keys" | "profile" | "calendar" | "brand" | "link_domain" | "billing" | "fields" | "tags";
/** `line` sits under the page title: one short line, like Twenty. */
export type SettingsGroup = { label: string; tabs: { id: SettingsTab; label: string; line: string }[] };

// The order of the demo's Settings list (docs/redesign-plan.md R2): Workspace, Team, Fields, Tags, Sending, Brand,
// Billing, Developers, with Sender and Link domain beside their kin and Profile last.
export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    label: "Workspace",
    tabs: [
      { id: "workspace", label: "Workspace", line: "Your workspace's name" },
      { id: "team", label: "Team", line: "Who works in this workspace and their role" },
    ],
  },
  {
    label: "People",
    tabs: [
      { id: "fields", label: "Fields", line: "The details you keep on each person" },
      { id: "tags", label: "Tags", line: "The labels you put on people" },
    ],
  },
  {
    label: "Email",
    tabs: [
      { id: "sending", label: "Sending", line: "The domains your emails send from" },
      { id: "sender", label: "Sender", line: "The name and address people see" },
    ],
  },
  {
    label: "Brand",
    tabs: [
      { id: "brand", label: "Brand", line: "Your logo, colors, fonts and voice, used by your forms, booking pages and emails" },
      { id: "link_domain", label: "Link domain", line: "Your own address for forms and booking pages" },
    ],
  },
  { label: "Billing", tabs: [{ id: "billing", label: "Billing", line: "Your plan and this month's use" }] },
  {
    label: "Developers",
    tabs: [
      { id: "keys", label: "API keys", line: "Keys for your own code and the CLI" },
      { id: "webhooks", label: "Webhooks", line: "Send each meeting to your own address" },
    ],
  },
  { label: "Account", tabs: [{ id: "profile", label: "Profile", line: "Your sign-in" }] },
];

/** The page for an address: old names land on their new pages, unknown ones on the first. */
export function settingsTab(id: string): SettingsTab {
  const moved: Record<string, SettingsTab> = { domains: "sending", api: "keys", developers: "keys", general: "workspace", members: "team" };
  const all = SETTINGS_GROUPS.flatMap((g) => g.tabs.map((t) => t.id));
  return (all as string[]).includes(id) ? (id as SettingsTab) : (moved[id] ?? "workspace");
}
