// The brand reader on the runner (docs/brand-reader.md, docs/ai-build-plan.md Part 1). After the browser scan has read
// the pages (step 1), code turns what it saw into colors and fonts by role (step 2) and part styles (step 3), saves the
// logo and site photos to Assets (step 4), and Opus writes the two guides from the screenshots and those fixed facts
// (step 5). Each step's state is saved as it goes. A step that fails is marked and the read goes on with what it has,
// so nobody is ever left on a spinner.

import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedStep, hashKey, usageOf } from "../src/lib/ai/cache.ts";
import { GUIDE_MODEL, type GuideWriter, type Guides } from "../src/lib/brand/guides.ts";
import { factsFrom, type BrandFacts } from "../src/lib/brand/readFacts.ts";
import type { ReadStepId, ReadStepState } from "../src/lib/brand/readSteps.ts";
import type { SiteRead } from "../src/lib/brand/scan.ts";
import type { BusinessReader } from "../src/lib/business/fromSite.ts";
import type { SaveAsset } from "./brandAssets.ts";
import { readBusiness } from "./businessRead.ts";

export type ReaderOpts = { guideWriter?: GuideWriter; businessReader?: BusinessReader; saveAsset?: SaveAsset; log?: (...a: unknown[]) => void };
export type SavedPhoto = { id: string; url: string; width: number; height: number; alt: string };

/** At most this many site photos go to Assets. */
const MAX_SAVED_PHOTOS = 10;

export const stepSaver = (sb: SupabaseClient, kit: string) => async (step: ReadStepId, state: ReadStepState, note?: string) => {
  const { error } = await sb.rpc("brand_read_step", { p_kit: kit, p_step: step, p_state: state, p_note: note ?? null });
  if (error) throw new Error(error.message);
};

/** Steps 2 to 5. Step 1 (the browser read) is done by the caller, which marks it. */
export async function runBrandReader(sb: SupabaseClient, ws: string, kit: string, url: string, read: SiteRead, o: ReaderOpts): Promise<{ facts: BrandFacts; guides: Guides | null }> {
  const step = stepSaver(sb, kit);
  // The business map reads the same visit at the same time (docs/tia-business-map-plan.md). It never fails the brand read, and
  // it's done before the last step is marked, so Settings › Business has everything when the read ends.
  const business = readBusiness(sb, ws, kit, url, read, o.businessReader).then(() => undefined, (e: Error) => o.log?.(`Business read skipped: ${e.message}`));
  await step("colors", "running");
  const facts = factsFrom(read.pages);
  await step("colors", facts.colors.length ? "done" : "failed", facts.colors.length ? undefined : "No colors found on the site.");
  await step("parts", "running");
  const partsFound = Object.values(facts.parts).filter(Boolean).length;
  await step("parts", partsFound ? "done" : "failed", partsFound ? undefined : "No buttons or fields found on the site.");

  await step("assets", "running");
  const photos = await savePhotos(facts, o);
  const logo = await saveLogo(facts, o);
  const saved = { ...facts, savedLogo: logo };
  const { error } = await sb.rpc("brand_read_facts", { p_kit: kit, p_facts: saved, p_photos: photos });
  if (error) throw new Error(error.message);
  await step("assets", "done");

  await step("voice", "running");
  const guides = await writeGuides(sb, ws, url, facts, read, o).catch((e: Error) => {
    o.log?.(`Brand guides skipped: ${e.message}`);
    return null;
  });
  await business;
  if (!guides) {
    await step("voice", "failed", o.guideWriter ? "The guides didn't finish. Read again in a moment." : "AI is not set up on this server.");
    return { facts, guides: null };
  }
  const g = await sb.rpc("brand_read_guides", { p_kit: kit, p_design: guides.design, p_image: guides.image, p_voice: guides.voice });
  if (g.error) throw new Error(g.error.message);
  await step("voice", "done");
  return { facts, guides };
}

async function savePhotos(facts: BrandFacts, o: ReaderOpts): Promise<SavedPhoto[]> {
  if (!o.saveAsset) return [];
  const save = o.saveAsset;
  const tries = await Promise.all(facts.photos.slice(0, MAX_SAVED_PHOTOS).map(async (p) => ({ p, a: await save(p.src, "image", p.alt || "From your site").catch(() => null) })));
  return tries.flatMap(({ p, a }) => (a ? [{ ...a, alt: p.alt }] : []));
}

/** The logo in light and dark versions: the header's, then the footer's on a dark band. Inline SVG stays in the facts. */
async function saveLogo(facts: BrandFacts, o: ReaderOpts): Promise<{ light: string | null; dark: string | null }> {
  if (!o.saveAsset) return { light: null, dark: null };
  const save = o.saveAsset;
  const light = facts.logos.img ?? facts.logos.touch;
  const [l, d] = await Promise.all([light ? save(light, "logo", "Logo").catch(() => null) : null, facts.logos.darkImg ? save(facts.logos.darkImg, "logo", "Logo on dark").catch(() => null) : null]);
  return { light: l?.url ?? null, dark: d?.url ?? null };
}

/** Step 5 through the step cache: the same site, facts and screenshots replay the saved guides and never call the model. */
async function writeGuides(sb: SupabaseClient, ws: string, url: string, facts: BrandFacts, read: SiteRead, o: ReaderOpts): Promise<Guides | null> {
  if (!o.guideWriter) return null;
  const writer = o.guideWriter;
  const rpc = (fn: string, args: Record<string, unknown>) => sb.rpc(fn, args);
  const key = hashKey(GUIDE_MODEL, "brand_guides_v1", url, facts, read.text, read.shots.map((s) => s.data));
  const r = await cachedStep(rpc, ws, "brand_guides", key, async () => {
    const out = await writer({ url, facts, text: read.text, shots: read.shots });
    return { result: out.guides, model: GUIDE_MODEL, usage: usageOf(out.usage), keep: !!out.guides };
  });
  return r.result;
}
