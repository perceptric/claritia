"use client";

// Audiences' start screen (docs/audiences-clean-plan.md): whenever the workspace has no one yet, even with lists, the
// table area holds the drawing, "Add your first people" and four ways in: Import a file, Connect a form, Connect an
// app (Shopify and Stripe) and Add by hand.

import { HueBox } from "../Hue";
import { BrandLogo } from "../BrandLogo";
import { Drawing } from "../Drawing";
import { FileText, Store, Upload, UserPlus } from "../../Icons";

/** Sizes in px: the drawing, the app logos and the icons. */
const DRAWING = 200;
const LOGO = 18;
const ICON = 16;

function Way({ icon, title, line, extra, onClick }: { icon: React.ReactNode; title: string; line: string; extra?: React.ReactNode; onClick: (el: HTMLElement) => void }) {
  return (
    <button type="button" onClick={(e) => onClick(e.currentTarget)} className="press flex min-w-0 items-start gap-3 rounded-xl bg-card p-3.5 text-left shadow-rest lift focus-visible:shadow-focus">
      <HueBox>{icon}</HueBox>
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
    <section aria-label="Add your first contacts" className="anim-rise flex flex-1 flex-col items-center justify-center px-6 pt-10 pb-20 text-center">
      <Drawing kind="audience" size={DRAWING} />
      <h2 className="mt-3 text-[22px] leading-[1.25] font-bold tracking-[-0.028em] text-ink">Add your first contacts</h2>
      <div className="mt-6 grid w-full max-w-[620px] grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Way icon={<Upload size={ICON} />} title="Import a file" line="Upload a CSV file with up to one million rows" onClick={onImport} />
        <Way icon={<FileText size={ICON} />} title="Connect a form" line="Submissions are added to a list" onClick={onForms} />
        <Way
          icon={<Store size={ICON} />}
          title="Connect an app"
          line="Sync customers from your store or billing system"
          onClick={onApps}
          extra={
            <span className="mt-2 flex flex-wrap gap-1.5">
              <BrandLogo domain="shopify.com" name="Shopify" size={LOGO} />
              <BrandLogo domain="stripe.com" name="Stripe" size={LOGO} />
            </span>
          }
        />
        <Way icon={<UserPlus size={ICON} />} title="Add manually" line="Add one contact at a time" onClick={onAdd} />
      </div>
    </section>
  );
}
