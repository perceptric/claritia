"use client";

// Audiences' start screen (docs/audiences-clean-plan.md): whenever the workspace has no one yet, even with lists, the
// table area holds the drawing, "Add your first people" and four ways in: Import a file, Connect a form, Connect an
// app (Shopify and Stripe) and Add by hand.

import { BrandLogo } from "../BrandLogo";
import { Drawing } from "../Drawing";
import { FileText, Store, Upload, UserPlus } from "../../Icons";

/** Sizes in px: the drawing, the app logos and the icons. */
const DRAWING = 200;
const LOGO = 18;
const ICON = 16;

function Way({ icon, title, line, extra, onClick }: { icon: React.ReactNode; title: string; line: string; extra?: React.ReactNode; onClick: (el: HTMLElement) => void }) {
  return (
    <button type="button" onClick={(e) => onClick(e.currentTarget)} className="press flex min-w-0 items-start gap-3 rounded-xl bg-card p-3.5 text-left shadow-rest transition-shadow duration-[120ms] hover:shadow-hover focus-visible:shadow-focus">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-paper-deep text-ink">{icon}</span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold break-words text-ink">{title}</span>
        <span className="text-[13px] break-words text-muted">{line}</span>
        {extra}
      </span>
    </button>
  );
}

export function AudienceStart({ onImport, onForms, onApps, onAdd }: { onImport: (el: HTMLElement) => void; onForms: () => void; onApps: () => void; onAdd: () => void }) {
  return (
    <section aria-label="Add your first people" className="anim-rise flex flex-1 flex-col items-center justify-center px-6 pt-10 pb-20 text-center">
      <Drawing kind="audience" mini="target" size={DRAWING} />
      <h2 className="mt-5 text-[16px] leading-6 font-medium tracking-[-0.01em] text-ink">Add your first people</h2>
      <div className="mt-6 grid w-full max-w-[620px] grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Way icon={<Upload size={ICON} />} title="Import a file" line="A CSV from another tool, up to a million rows" onClick={onImport} />
        <Way icon={<FileText size={ICON} />} title="Connect a form" line="Everyone who fills it joins a list" onClick={onForms} />
        <Way
          icon={<Store size={ICON} />}
          title="Connect an app"
          line="Customers from your store or billing"
          onClick={onApps}
          extra={
            <span className="mt-2 flex flex-wrap gap-1.5">
              <BrandLogo domain="shopify.com" name="Shopify" size={LOGO} />
              <BrandLogo domain="stripe.com" name="Stripe" size={LOGO} />
            </span>
          }
        />
        <Way icon={<UserPlus size={ICON} />} title="Add by hand" line="One person at a time" onClick={onAdd} />
      </div>
    </section>
  );
}
