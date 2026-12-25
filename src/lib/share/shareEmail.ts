// Share › Email › Send the link (docs/sharing-plan.md): the addresses it goes to. The email is
// shareMail.ts. Runs anywhere.

const EMAIL = /^[^\s@<>()",;:]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/** The most people one send goes to. */
export const MAX_TO = 200;

/** The addresses to send to: cleaned, each once. Null when one isn't an address or there are too many. */
export function addressesOf(raw: unknown): string[] | null {
  const list = (Array.isArray(raw) ? raw : []).filter((x): x is string => typeof x === "string").map((x) => x.trim().toLowerCase()).filter(Boolean);
  const out = [...new Set(list)];
  if (!out.length || out.length > MAX_TO || out.some((a) => !EMAIL.test(a))) return null;
  return out;
}
