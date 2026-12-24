// The scopes an API key can have (docs/transactional-build.md). No server code, so Settings reads it.

/** Every scope a key can have, in the groups Settings shows. api_scopes() in 199_transactional_v2.sql also has
 * newsletters:*, which went with Newsletters: no route reads them now. */
export const SCOPE_GROUPS = [
  { label: "Emails", scopes: ["emails:send", "emails:read"] },
  { label: "Contacts", scopes: ["people:read", "people:write"] },
  { label: "Lists", scopes: ["lists:read", "lists:write"] },
  { label: "Fields", scopes: ["fields:read", "fields:write"] },
  { label: "Events", scopes: ["events:write"] },
  { label: "Reports", scopes: ["reports:read"] },
  { label: "Webhooks", scopes: ["webhooks:read", "webhooks:write"] },
] as const;
export type Scope = (typeof SCOPE_GROUPS)[number]["scopes"][number];
export const SCOPES: readonly Scope[] = SCOPE_GROUPS.flatMap((g) => g.scopes);
export const isScope = (s: unknown): s is Scope => typeof s === "string" && (SCOPES as readonly string[]).includes(s);
