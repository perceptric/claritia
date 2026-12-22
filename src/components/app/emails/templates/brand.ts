"use client";

// The brand the email templates show in (docs/email-templates-plan.md, "In the app"): the workspace's own look and
// industry, and a template's HTML in it. Browser only.

import type { SupabaseClient } from "@supabase/supabase-js";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import { compileEmail } from "@/lib/design/email/compile";
import type { EmailDoc } from "@/lib/design/email/doc";
import { galleryIndustry } from "@/lib/design/email/gallery/filter";
import { emailTokens } from "@/lib/design/email/look";
import { designFonts, fontUrl, tokenFonts } from "@/lib/design/fonts";
import { readSystem } from "@/lib/design/model";
import type { Industry } from "@/lib/forms/gallery/types";
import { readProfile } from "@/lib/studio/industries";
import { filled, type CanvasKit } from "../canvas/preview";
import { useQuery } from "../../ui";

export type TemplateBrand = { kit: CanvasKit | null; name: string; industry: Industry };

/** The workspace's brand, or null while it's read. When it can't be read, the templates show in a plain look. */
export function useTemplateBrand(sb: SupabaseClient, ws: string, team: string): TemplateBrand | null {
  const q = useQuery(`email_template_brand:${ws}`, async () => {
    const { data } = await kitsBrandFirst(sb, ws, "id, tokens, logo_url, design, studio_profile, book_name:book->>name");
    const kit = (data?.[0] ?? null) as (CanvasKit & { studio_profile: unknown; book_name: string | null }) | null;
    return { kit, name: kit?.book_name?.trim() || team, industry: galleryIndustry(readProfile(kit?.studio_profile)) };
  });
  if (q.data) return q.data;
  return q.error ? { kit: null, name: team, industry: "general" } : null;
}

/** An email in the brand as it would arrive, light or dark. */
export function brandHtml(doc: EmailDoc, brand: TemplateBrand, dark = false): string {
  const tokens = emailTokens(brand.kit?.tokens);
  const system = readSystem(brand.kit?.design ?? {}, tokens);
  try {
    return filled(compileEmail(system, doc, { tokens, logo: brand.kit?.logo_url ?? null, brandName: brand.name, fontUrl: fontUrl([...designFonts(system, doc.styles ?? null), ...tokenFonts(tokens)]), ...(dark ? { forceDark: true } : {}) }).html);
  } catch {
    return "";
  }
}
