// The business map's website read on the runner (docs/tia-business-map-plan.md Part 2), beside the brand reader and from the
// same visit to the site: the site's own schema.org data, then one Claude call through the step cache. What it finds is
// saved as suggestions, and what a person already confirmed, edited or dismissed is never touched.

import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedStep, hashKey, usageOf } from "../src/lib/ai/cache.ts";
import type { SiteRead } from "../src/lib/brand/scan.ts";
import { cleanFound, pagesOf, READER_MODEL, READER_VERSION, type BusinessReader, type Known } from "../src/lib/business/fromSite.ts";
import { foundInData } from "../src/lib/business/schemaOrg.ts";
import { linkRows, type Found } from "../src/lib/business/types.ts";

/** Reads the business and saves what's new. Answers how many suggestions were added. */
export async function readBusiness(sb: SupabaseClient, ws: string, kit: string, url: string, read: SiteRead, reader?: BusinessReader): Promise<number> {
  const save = async (f: Found) => {
    if (!f.items.length && !f.links.length) return 0;
    const { data, error } = await sb.rpc("business_suggest", { p_ws: ws, p_source: "website", p_items: f.items, p_links: linkRows(f.links), p_kit: kit });
    if (error) throw new Error(error.message);
    return Number(data) || 0;
  };
  // Saved first, so a model that fails still leaves what the site says about itself.
  const data = foundInData(read.data ?? []);
  const added = await save(data);
  if (!reader || !read.text.trim()) return added;
  const k = await sb.rpc("business_known", { p_ws: ws });
  if (k.error) throw new Error(k.error.message);
  const known: Known[] = [...(k.data as Known[]), ...data.items.map(({ kind, name }) => ({ kind, name }))];
  const rpc = (fn: string, args: Record<string, unknown>) => sb.rpc(fn, args);
  const step = await cachedStep(rpc, ws, "business_read", hashKey(READER_MODEL, READER_VERSION, url, read.text, known), async () => {
    const r = await reader({ url, text: read.text, known });
    return { result: r.raw, model: READER_MODEL, usage: usageOf(r.usage), keep: r.raw !== null };
  });
  return added + (await save(cleanFound(step.result, pagesOf(read.text, read.pages.map((p) => p.url)), known)));
}
