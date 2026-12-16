"use client";

// Landing pages' first screen, before there are pages (docs/landing-sites-plan.md section 4): the drawing, "Make your
// first page", one line, and the four places a page can live. Each card opens Where pages live at its card; New page
// is the one primary.

import { Code, Globe, Link } from "../../Icons";
import { Drawing } from "../Drawing";
import { BuilderLogo } from "./SiteParts";

/** Sizes in px: the drawing and the icons. */
const DRAWING = 220;
const ICON = 16;

/** The card on Where pages live each way opens at (?card=). */
export type SitesCard = "domain" | "path" | "builders";

function Way({ icon, title, line, onClick }: { icon: React.ReactNode; title: string; line: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press flex min-w-0 items-start gap-3 rounded-xl bg-card p-3.5 text-left shadow-rest transition-shadow duration-[150ms] hover:shadow-hover focus-visible:shadow-focus focus-visible:outline-none">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-paper-deep text-ink">{icon}</span>
      <span className="flex min-w-0 flex-col">
        <span className="font-medium break-words text-ink">{title}</span>
        <span className="text-[13px] break-words text-muted">{line}</span>
      </span>
    </button>
  );
}

export function PagesStart({ action, onWay }: { action: React.ReactNode; onWay: (card: SitesCard) => void }) {
  return (
    <section aria-label="Make your first page" className="anim-rise flex min-h-[calc(100dvh-180px)] flex-col items-center justify-center px-6 pt-10 pb-20 text-center">
      <Drawing kind="pages" size={DRAWING} />
      <h2 className="mt-5 text-[16px] leading-6 font-medium tracking-[-0.01em] text-ink">Make your first page</h2>
      <p className="mt-1 max-w-sm text-[13px] leading-5 break-words text-muted">A page with a sign-up form, live on your own site.</p>
      <div className="mt-6 grid w-full max-w-[620px] grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Way icon={<Globe size={ICON} />} title="Your own domain" line="go.acme.com, with one DNS record" onClick={() => onWay("domain")} />
        <Way icon={<Link size={ICON} />} title="A path on your site" line="acme.com/offer, through Cloudflare or Vercel" onClick={() => onWay("path")} />
        <Way
          icon={
            <span className="flex gap-0.5">
              <BuilderLogo kind="wordpress" />
              <BuilderLogo kind="shopify" />
            </span>
          }
          title="Your web builder"
          line="A real page in WordPress or Shopify"
          onClick={() => onWay("builders")}
        />
        <Way icon={<Code size={ICON} />} title="Embed" line="One snippet for Webflow, Framer, Wix or any site" onClick={() => onWay("builders")} />
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{action}</div>
    </section>
  );
}
