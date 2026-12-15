import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { cache } from "react";
import { PageBody, type RenderCtx } from "@/components/app/pages/render";
import { looksLikeScanner } from "@/lib/email/track";
import { formsScriptPath } from "@/lib/forms/script";
import { readDoc, type PageDoc } from "@/lib/pages/blocks";
import { dayOf, ipOf, isPrefetch, visitorHash } from "@/lib/pages/visit";
import { serviceClient } from "@/lib/serviceClient";
import { dbError } from "@/lib/errors";

// /l/<slug> (docs/conversion-layout-plan.md Part 5): a Live landing page, drawn on the server from its published
// copy (landing_page_public, 197). A missing or draft page is a 404. Each visit counts once a visitor a day, after the
// page is sent (landing_page_visit); scanners and prefetches don't count. Forms on the page are the team's own
// <claritia-form>, so a fill here counts as a sign-up (the trigger on submissions reads the fill's page address).

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };
type Public = { id: string; name: string; slug: string; team: string; doc: PageDoc; forms: string[]; booking: string | null; meetings: Record<string, string>; signups: string[] };

// The theme before the first paint: the computer's.
const THEME = `try{document.documentElement.dataset.theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){}`;
const DESCRIPTION_MAX = 200;

const load = cache(async (slug: string): Promise<Public | null> => {
  const db = serviceClient();
  if (!db) return null;
  const { data, error } = await db.rpc("landing_page_public", { p_slug: slug.toLowerCase() });
  // The error page (error.tsx) shows people a plain line; the server log keeps the database's words.
  if (error) throw dbError(error);
  if (!data) return null;
  const p = data as Omit<Public, "doc" | "signups"> & { doc: unknown };
  const doc = readDoc(p.doc);
  // Newsletter signup blocks (docs/v4-kd.md): only the workspace's own forms that aren't archived.
  const signups = doc.blocks.some((b) => b.type === "newsletter") ? ((await db.rpc("newsletter_forms_on_page", { p_slug: slug.toLowerCase() })).data ?? []) : [];
  return { ...p, doc, forms: (p.forms ?? []).map(String), meetings: p.meetings ?? {}, signups: (signups as unknown[]).map(String) };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).slug);
  if (!p) return { title: "Page not found", robots: { index: false } };
  const hero = p.doc.blocks.find((b) => b.type === "hero");
  const title = hero?.type === "hero" && hero.heading.trim() ? hero.heading.trim() : p.name;
  const description = hero?.type === "hero" ? hero.line.trim().slice(0, DESCRIPTION_MAX) : "";
  return { title: p.team ? `${title} | ${p.team}` : title, description: description || undefined };
}

export default async function LandingPage({ params }: Props) {
  const { slug } = await params;
  const p = await load(slug);
  if (!p) notFound();
  const h = await headers();
  const ua = h.get("user-agent") ?? "";
  if (!looksLikeScanner("GET", ua) && !isPrefetch(h)) {
    const visitor = visitorHash(ipOf(h), ua, p.slug, dayOf(new Date()));
    after(async () => {
      const db = serviceClient();
      if (db) await db.rpc("landing_page_visit", { p_slug: p.slug, p_visitor: visitor });
    });
  }
  const forms = new Set(p.forms);
  const signups = new Set(p.signups);
  const ctx: RenderCtx = {
    mode: "live",
    team: p.team,
    year: new Date().getFullYear(),
    form: (b) => (forms.has(b.formId) ? <div dangerouslySetInnerHTML={{ __html: `<claritia-form form-id="${b.formId}"></claritia-form>` }} /> : null),
    // The id is a uuid (readDoc keeps only those) and one of the page's own forms, so it's safe in the attribute.
    newsletter: (b) => (signups.has(b.formId) ? <div dangerouslySetInnerHTML={{ __html: `<claritia-newsletter form="${b.formId}"></claritia-newsletter>` }} /> : null),
    bookingHref: (b) => {
      const type = p.meetings[b.meetingTypeId];
      return p.booking && type ? `/book/${encodeURIComponent(p.booking)}/${encodeURIComponent(type)}` : "";
    },
  };
  const hasForm = p.doc.blocks.some((b) => b.type === "form" && forms.has(b.formId));
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME }} />
      <main className="min-h-screen bg-card text-text">
        <PageBody doc={p.doc} ctx={ctx} />
      </main>
      {hasForm ? <script src={await formsScriptPath()} async /> : null}
      {p.signups.length ? <script src="/api/newsletter-forms/script" async /> : null}
    </>
  );
}
