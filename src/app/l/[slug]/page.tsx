import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { PageBody, type RenderCtx } from "@/components/app/pages/render";
import { looksLikeScanner } from "@/lib/email/track";
import { formsScriptPath } from "@/lib/forms/script";
import { heightScript } from "@/lib/pages/embed";
import { PAGE_META, pageTitle } from "@/lib/pages/plain";
import { loadPublicPage as load } from "@/lib/pages/public";
import { dayOf, ipOf, isPrefetch, visitorHash } from "@/lib/pages/visit";
import { serviceClient } from "@/lib/serviceClient";

// /l/<slug> (docs/conversion-layout-plan.md Part 5): a Live landing page, drawn on the server from its published
// copy (landing_page_public, 197). A missing or draft page is a 404. Each visit counts once a visitor a day, after the
// page is sent (landing_page_visit); scanners and prefetches don't count. Forms on the page are the team's own
// <claritia-form>, so a fill here counts as a sign-up (the trigger on submissions reads the fill's page address).
// ?embed=1 is the page inside /pages/embed.js's iframe (docs/landing-sites-plan.md section 2): light, no full-screen
// height, and it posts its height to the site around it (src/lib/pages/embed.ts).

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

// The theme before the first paint: the computer's. An embedded page stays light, like most sites around it.
const THEME = `try{document.documentElement.dataset.theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){}`;
const LIGHT = `document.documentElement.dataset.theme="light"`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).slug);
  if (!p) return { title: "Page not found", robots: { index: false } };
  const { title, description } = pageTitle(p.doc, p.name, p.team);
  return { title, description: description || undefined, other: { [PAGE_META]: p.id } };
}

export default async function LandingPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const embed = (await searchParams).embed === "1";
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
  const ctx: RenderCtx = {
    mode: "live",
    team: p.team,
    year: new Date().getFullYear(),
    // The id is a uuid (readDoc keeps only those) and one of the page's own forms, so it's safe in the attribute.
    form: (b) => (forms.has(b.formId) ? <div dangerouslySetInnerHTML={{ __html: `<claritia-form form-id="${b.formId}"></claritia-form>` }} /> : null),
    bookingHref: (b) => {
      const type = p.meetings[b.meetingTypeId];
      return p.booking && type ? `/book/${encodeURIComponent(p.booking)}/${encodeURIComponent(type)}` : "";
    },
  };
  const hasForm = p.doc.blocks.some((b) => b.type === "form" && forms.has(b.formId));
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: embed ? LIGHT : THEME }} />
      <main className={embed ? "bg-card text-text" : "min-h-screen bg-card text-text"}>
        <PageBody doc={p.doc} ctx={ctx} />
      </main>
      {hasForm ? <script src={await formsScriptPath()} async /> : null}
      {embed ? <script dangerouslySetInnerHTML={{ __html: heightScript(p.slug) }} /> : null}
    </>
  );
}
