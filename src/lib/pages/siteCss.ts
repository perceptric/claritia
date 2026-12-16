import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// The plain copy's stylesheet (docs/landing-sites-plan.md section 2), built by scripts/build-pages-css.mts after next
// build (into .next/static/pages) and by `npm run build:pages` while developing (into .forms). Served at
// /pages/site.css: with ?v=<its hash> cached for good, the plain address for 5 minutes.

export type SiteCss = { code: Uint8Array; hash: string };

const HASH_CHARS = 12;
let kept: SiteCss | null = null;

/** The built stylesheet and its hash, or null when it isn't built. Kept in production; read again while developing. */
export async function siteCss(): Promise<SiteCss | null> {
  if (kept) return kept;
  const tries = [join(process.cwd(), ".next", "static", "pages", "site.css"), join(process.cwd(), ".forms", "site.css")];
  const found = await tries.reduce<Promise<SiteCss | null>>(async (acc, path) => {
    const got = await acc;
    if (got) return got;
    try {
      const code = new Uint8Array(await readFile(path));
      return { code, hash: createHash("sha256").update(code).digest("hex").slice(0, HASH_CHARS) };
    } catch {
      return null;
    }
  }, Promise.resolve(null));
  if (found && process.env.NODE_ENV === "production") kept = found;
  return found;
}

/** The stylesheet's address on this server: versioned when built. */
export async function siteCssPath(): Promise<string> {
  const s = await siteCss();
  return s ? `/pages/site.css?v=${s.hash}` : "/pages/site.css";
}
