"use client";

// Email template cards (docs/email-templates-plan.md, "In the app"): the top of each email in the person's own brand,
// drawn when it comes near the view, with its name and what it's for.

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { industryLabel, suggest, caseLabel } from "@/lib/design/email/gallery/filter";
import { templateDoc } from "@/lib/design/email/gallery/kit";
import type { EmailTemplate } from "@/lib/design/email/gallery/types";
import { FieldName } from "../../fieldIcons";
import { Button } from "../../ui";
import { brandHtml, type TemplateBrand } from "./brand";

const EMAIL_WIDTH = 600;
const NEAR = "400px";
/** How tall a card's picture is for its width. */
const SHAPE = 1.05;

/** The top of an email, as wide as its box. It only shows: clicks go to the card. */
const EmailThumb = memo(function EmailThumb({ t, brand }: { t: EmailTemplate; brand: TemplateBrand | null }) {
  const box = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const size = new ResizeObserver(() => setWidth(el.clientWidth));
    const seen = new IntersectionObserver((xs) => xs.some((x) => x.isIntersecting) && setNear(true), { rootMargin: NEAR });
    size.observe(el);
    seen.observe(el);
    return () => {
      size.disconnect();
      seen.disconnect();
    };
  }, []);
  const html = useMemo(() => (near && brand ? brandHtml(templateDoc(t), brand) : ""), [near, brand, t]);
  const scale = width / EMAIL_WIDTH;
  return (
    <span ref={box} aria-hidden="true" className="keep-light relative block w-full overflow-hidden border-b border-line bg-white" style={{ aspectRatio: `1 / ${SHAPE}` }}>
      {html && width ? <iframe title="" tabIndex={-1} sandbox="" srcDoc={html} className="pointer-events-none absolute top-0 left-0 border-0" style={{ width: EMAIL_WIDTH, height: EMAIL_WIDTH * SHAPE, transform: `scale(${scale})`, transformOrigin: "0 0" }} /> : null}
    </span>
  );
});

export function TemplateCard({ t, brand, onPick, small = false }: { t: EmailTemplate; brand: TemplateBrand | null; onPick: () => void; small?: boolean }) {
  return (
    <button type="button" onClick={onPick} aria-label={`Preview ${t.name}`} className="press flex min-w-0 flex-col overflow-hidden rounded-[10px] bg-card text-left shadow-rest hover:shadow-input-hover focus-visible:shadow-focus">
      <EmailThumb t={t} brand={brand} />
      <span className={`flex flex-1 flex-col gap-1 ${small ? "p-2.5" : "p-3.5"}`}>
        <span className={`font-medium text-ink ${small ? "text-[13px]" : "text-[14px]"}`}>{t.name}</span>
        {small ? null : (
          <>
            <span className="text-[13px] text-muted">{t.blurb}</span>
            <span className="mt-auto pt-1.5 text-[12px] text-faint">
              {caseLabel(t.useCase)}, {t.industry === "general" ? "any business" : industryLabel(t.industry)}
            </span>
          </>
        )}
      </span>
    </button>
  );
}

/** "Start from a template": three that suit the business, and the way to all of them. It goes under a setup page's
    buttons, in its footer, so the next step stays in view. */
export function Suggested({ brand, sends, onPick, onAll }: { brand: TemplateBrand | null; sends: EmailTemplate["sends"]; onPick: (slug: string) => void; onAll: () => void }) {
  const list = useMemo(() => suggest(brand?.industry ?? "general", sends), [brand?.industry, sends]);
  return (
    <section aria-label="Start from a template" className="flex min-w-0 basis-full flex-col gap-2 pt-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <FieldName>Start from a template</FieldName>
        <Button type="button" variant="plain" size="sm" onClick={onAll}>
          See all
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {brand ? list.map((t, i) => <div key={t.slug} className={`grid ${i === 2 ? "max-sm:hidden" : ""}`}><TemplateCard t={t} brand={brand} onPick={() => onPick(t.slug)} small /></div>) : [0, 1, 2].map((i) => <span key={i} className={`h-[180px] animate-pulse rounded-[10px] bg-paper ${i === 2 ? "max-sm:hidden" : ""}`} />)}
      </div>
    </section>
  );
}
