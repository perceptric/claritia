// Values cleaned the same way wherever people come in (docs/salesforce-hygiene-plan.md H2 and H4).

// A scheme, then "www.", at the start of an address: "https://www.acme.com" matches, "acme.com" doesn't.
const PREFIX = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:www\.)?/i;
// A path, query, fragment or port after the host: "/about" in "acme.com/about" matches, "acme.com" doesn't.
const TAIL = /[:/?#].*$/;
// A plain host name: "acme.co.uk" matches, "acme" and "ac me.com" don't.
const HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

/** "https://www.Acme.com/about" to "acme.com". Null when it isn't a web address. */
export function domainOf(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const host = url.trim().replace(PREFIX, "").replace(TAIL, "").toLowerCase().replace(/\.$/, "");
  return HOST.test(host) ? host : null;
}

// Names are cleaned by nameCase (src/lib/contacts/clean.ts) on imports, form fills and the sync (through
// prepareImport): ALL CAPS or all lowercase to Title Case, mixed case kept as typed.
