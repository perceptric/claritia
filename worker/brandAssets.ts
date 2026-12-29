// The brand reader's step 4 on the runner (docs/brand-reader.md): the logo and site photos fetched, checked by their
// bytes (PNG, JPEG, GIF or WebP, up to 5 MB, photo metadata taken out) and saved to the workspace's Assets, the same
// way an upload is (src/app/api/assets/route.ts). A picture that fails is left out; the read goes on.

import { safeFetch } from "../src/lib/safeFetch.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MAX_ASSET_BYTES, sniffImage, stripImageMeta } from "../src/lib/design/assets.ts";
import { hostIsPrivate } from "../src/lib/privateNet.ts";
import { readUpTo } from "../src/lib/readUpTo.ts";

export type SavedAsset = { id: string; url: string; width: number; height: number };
export type SaveAsset = (src: string, kind: "image" | "logo", name: string) => Promise<SavedAsset | null>;

const FETCH_MS = 8000;
/** Hex characters of the address hash in a saved file's name. */
const NAME_HASH = 32;
const UA = "Mozilla/5.0 (compatible; ClaritiaBrandScan/1; +https://tryclaritia.com)";

/** Bytes of a public https picture, or null. Never follows into a private network. */
async function fetchPicture(src: string): Promise<Uint8Array | null> {
  try {
    const u = new URL(src);
    if (u.protocol !== "https:" || (await hostIsPrivate(u.hostname))) return null;
    const res = await safeFetch(u, { redirect: "follow", signal: AbortSignal.timeout(FETCH_MS), headers: { "user-agent": UA, accept: "image/*" } });
    if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_ASSET_BYTES) return null;
    const { bytes, cut } = await readUpTo(res, MAX_ASSET_BYTES);
    return bytes.length && !cut ? bytes : null;
  } catch {
    return null;
  }
}

/** Saves into the public "assets" bucket under the workspace, keyed by the picture's address so a second read reuses it. */
export function storageSaver(sb: SupabaseClient, ws: string, kit: string): SaveAsset {
  return async (src, kind, name) => {
    const raw = await fetchPicture(src);
    const sniffed = raw ? sniffImage(raw) : null;
    if (!raw || !sniffed) return null;
    const bytes = stripImageMeta(raw);
    const { createHash } = await import("node:crypto");
    const path = `${ws}/site-${createHash("sha256").update(src).digest("hex").slice(0, NAME_HASH)}.${sniffed.ext}`;
    const up = await sb.storage.from("assets").upload(path, bytes, { contentType: sniffed.type, cacheControl: "31536000", upsert: true });
    if (up.error) return null;
    const url = sb.storage.from("assets").getPublicUrl(path).data.publicUrl;
    const { data, error } = await sb.rpc("brand_read_asset", { p_kit: kit, p_path: path, p_url: url, p_name: name, p_kind: kind, p_type: sniffed.type, p_width: sniffed.width, p_height: sniffed.height, p_bytes: bytes.length });
    if (error || !data) return null;
    return { id: String(data), url, width: sniffed.width, height: sniffed.height };
  };
}
