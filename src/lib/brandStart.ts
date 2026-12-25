// Build it in your brand (docs/signup.md): a template opened from the website, and the website address typed there. The
// template is the address itself (/emails/automations/new?use=…, /templates/forms/…, /templates/emails/…), which sign-in
// already keeps; `site` rides along on it. A new workspace then gets one setup screen, its brand, and lands on that
// template (Welcome.tsx). Runs in the browser and in tests/brandStart.test.ts.

import { cleanDomain } from "./setup.ts";

export type StartKind = "workflow" | "form" | "email";
export type BrandStart = { kind: StartKind; /** Their website's host, or "". */ site: string; /** Where the template opens. */ path: string };

const SLUG = /^[a-z0-9][a-z0-9-]{0,120}$/;

/** The look of the workspace's own brand, in a template's address (?style=own, ?theme=own). */
export const OWN_LOOK = "own";

/** The template an address opens, or null when it opens anything else. */
export function brandStart(address: string): BrandStart | null {
  const cut = address.indexOf("?");
  const pathname = (cut < 0 ? address : address.slice(0, cut)).replace(/\/+$/, "");
  const q = new URLSearchParams(cut < 0 ? "" : address.slice(cut));
  const [, area, page, last, ...more] = pathname.split("/");
  const kind: StartKind | null =
    more.length || !last ? null : pathname === "/emails/automations/new" ? (SLUG.test(q.get("use") ?? "") ? "workflow" : null) : area !== "templates" || !SLUG.test(last) ? null : page === "forms" ? "form" : page === "emails" ? "email" : null;
  return kind && { kind, site: cleanDomain(q.get("site") ?? ""), path: address };
}
