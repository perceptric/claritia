import { readFile } from "node:fs/promises";
import { join } from "node:path";

// /pages/inter.woff2: Inter for the landing pages' plain copy (scripts/build-pages-css.mts), from
// public/newsletter-fonts (OFL). A font from another site needs CORS, which public files don't send.
let kept: Uint8Array | null = null;
const NOT_FOUND = 404;

export async function GET() {
  try {
    kept ??= new Uint8Array(await readFile(join(process.cwd(), "public", "newsletter-fonts", "inter.woff2")));
  } catch {
    return new Response("Not found", { status: NOT_FOUND });
  }
  return new Response(kept as BodyInit, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" } });
}
