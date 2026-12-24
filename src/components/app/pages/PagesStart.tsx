"use client";

// Landing pages' first screen, before there are pages (docs/landing-sites-plan.md section 9): the drawing, "Make your
// first page", one line, and the three ways a page is published. Each card opens Publishing (at its sheet); New page
// is the one primary.

import { HueBox } from "../Hue";
import { FileText, Globe, Monitor } from "../../Icons";
import { Drawing } from "../Drawing";
import type { SitesCard } from "@/lib/pages/siteWords";

export type { SitesCard };

/** Sizes in px: the drawing and the icons. */
const DRAWING = 220;
const ICON = 16;

function Way({ icon, title, line, onClick }: { icon: React.ReactNode; title: string; line: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press flex min-w-0 items-start gap-3 rounded-xl bg-card p-3.5 text-left shadow-rest transition-shadow duration-[150ms] hover:shadow-hover focus-visible:shadow-focus focus-visible:outline-none">
      <HueBox>{icon}</HueBox>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold break-words text-ink">{title}</span>
        <span className="text-[13px] break-words text-muted">{line}</span>
      </span>
    </button>
  );
}

export function PagesStart({ action, onWay }: { action: React.ReactNode; onWay: (card: SitesCard) => void }) {
  return (
    <section aria-label="Create your first page" className="anim-rise flex min-h-[calc(100dvh-180px)] flex-col items-center justify-center px-6 pt-10 pb-20 text-center">
      <Drawing kind="pages" size={DRAWING} />
      <h2 className="mt-3 text-[22px] leading-[1.25] font-bold tracking-[-0.028em] text-ink">Create your first page</h2>
      <p className="mt-2 max-w-md text-[14px] leading-[1.55] break-words text-body">Publish a landing page with a sign-up form on your own domain.</p>
      <div className="mt-6 grid w-full max-w-[720px] grid-cols-1 gap-2.5 sm:grid-cols-3">
        <Way icon={<FileText size={ICON} />} title="Claritia domain" line="Default. Hosted and secured by Claritia." onClick={() => onWay("claritia")} />
        <Way icon={<Globe size={ICON} />} title="Custom domain" line="Publish on a domain you own, such as go.acme.com" onClick={() => onWay("domain")} />
        <Way icon={<Monitor size={ICON} />} title="Website integration" line="Publish pages directly to your existing website" onClick={() => onWay("integration")} />
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{action}</div>
    </section>
  );
}
