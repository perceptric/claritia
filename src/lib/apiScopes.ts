// The scopes an API key can have (docs/transactional-newsletter-v4-plan.md T2). No server code, so Settings reads it.

/** Every scope a key can have (api_scopes() in 199_transactional_v2.sql), in the groups Settings shows. */
export const SCOPE_GROUPS = [
  { label: "Emails", scopes: ["emails:send", "emails:read"] },
  { label: "People", scopes: ["people:read", "people:write"] },
  { label: "Lists", scopes: ["lists:read", "lists:write"] },
  { label: "Fields", scopes: ["fields:read", "fields:write"] },
  { label: "Events", scopes: ["events:write"] },
  { label: "Newsletters", scopes: ["newsletters:read", "newsletters:write"] },
  { label: "Reports", scopes: ["reports:read"] },
  { label: "Webhooks", scopes: ["webhooks:read", "webhooks:write"] },
] as const;
export type Scope = (typeof SCOPE_GROUPS)[number]["scopes"][number];
export const SCOPES: readonly Scope[] = SCOPE_GROUPS.flatMap((g) => g.scopes);
export const isScope = (s: unknown): s is Scope => typeof s === "string" && (SCOPES as readonly string[]).includes(s);
