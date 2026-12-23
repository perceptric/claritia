// Finding a gallery email (docs/email-templates-plan.md): the Use case and Industry menus with their counts, the
// search, and the three to suggest for a business. Runs in the browser and on the server.

import { INDUSTRIES, type Industry } from "../../../forms/gallery/types.ts";
import type { BrandProfile, IndustryKey } from "../../../studio/industries.ts";
import { EMAIL_TEMPLATES, templatesIn } from "./catalog.ts";
import { USE_CASES, type EmailTemplate, type UseCaseId } from "./types.ts";

export type EmailPicks = { useCase: UseCaseId[]; industry: Industry[] };
export const NO_PICKS: EmailPicks = { useCase: [], industry: [] };

/** From the names alone: the form gallery's own catalog is far bigger. */
export const industryLabel = (id: Industry): string => INDUSTRIES.find((i) => i.value === id)?.label ?? id;
export const caseLabel = (id: UseCaseId): string => USE_CASES.find((u) => u.id === id)!.label;

const HAYSTACK = new Map(EMAIL_TEMPLATES.map((t) => [t.slug, `${t.name} ${caseLabel(t.useCase)} ${industryLabel(t.industry)} ${t.subject} ${t.blurb}`.toLowerCase()]));
const matches = (t: EmailTemplate, text: string) => {
  const hay = HAYSTACK.get(t.slug)!;
  return text.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
};
const inMenu = (picked: string[], v: string) => !picked.length || picked.includes(v);

/** The templates that fit the menus and the search. Several picks in one menu mean any of them. */
export const browse = (p: EmailPicks, text = ""): EmailTemplate[] => EMAIL_TEMPLATES.filter((t) => inMenu(p.useCase, t.useCase) && inMenu(p.industry, t.industry) && matches(t, text));

/** Each menu's choices with how many a pick would show, given the other menu and the search. Empty ones are left out. */
export function menuChoices(p: EmailPicks, text = ""): { useCase: { value: UseCaseId; label: string; count: number }[]; industry: { value: Industry; label: string; count: number }[] } {
  const forUse = browse({ ...p, useCase: [] }, text);
  const forIndustry = browse({ ...p, industry: [] }, text);
  return {
    useCase: USE_CASES.map((u) => ({ value: u.id, label: u.label, count: forUse.filter((t) => t.useCase === u.id).length })).filter((x) => x.count || p.useCase.includes(x.value)),
    industry: INDUSTRIES.map((i) => ({ value: i.value, label: i.label, count: forIndustry.filter((t) => t.industry === i.value).length })).filter((x) => x.count || p.industry.includes(x.value)),
  };
}

/** The gallery's industry for the 12 broad groups a brand is read as. "events" also holds restaurants and hotels, so it says nothing sure. */
const FROM_BROAD: Record<IndustryKey, Industry> = { saas: "saas", agency: "agency", health: "healthcare", legal: "legal", realestate: "real_estate", finance: "finance", education: "education", homeservices: "construction", events: "general", recruiting: "hr", retail: "ecommerce", nonprofit: "nonprofit", general: "general" };
export const galleryIndustry = (p: Pick<BrandProfile, "industry" | "sector"> | null): Industry => p?.sector ?? FROM_BROAD[p?.industry ?? "general"];

const HOW_MANY = 3;
/** The ones that answer something a person just did, for a transactional email (docs/transactional-workflows.md). */
const TX_FIRST = ["thanks-for-your-order", "booking-confirmed", "payment-reminder"];
const GENERAL_FIRST = ["monthly-newsletter", "announcement", "sale"];

/** Three to start from: the industry's own, those that fit how it will be sent first, filled up from Any business. */
export function suggest(industry: Industry, sends: EmailTemplate["sends"] | "tx"): EmailTemplate[] {
  if (sends === "tx") return TX_FIRST.map((s) => EMAIL_TEMPLATES.find((t) => t.slug === s)).filter((t): t is EmailTemplate => !!t);
  const own = industry === "general" ? [] : templatesIn({ industry });
  const general = templatesIn({ industry: "general" });
  const firstOfEach = general.filter((t, i) => general.findIndex((x) => x.useCase === t.useCase && x.sends === t.sends) === i);
  const lead = GENERAL_FIRST.map((s) => general.find((t) => t.slug === s)).filter((t): t is EmailTemplate => !!t);
  const list = [...own.filter((t) => t.sends === sends), ...own, ...(sends === "you" ? lead : []), ...firstOfEach.filter((t) => t.sends === sends)];
  return [...new Set(list)].slice(0, HOW_MANY);
}
