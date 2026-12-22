"use client";

// Connecting an app, as a setup page (docs/brand.md, Setup pages): what it is and what it may do, then its sign-in or
// what it needs typed, beside a picture of the team and the app joined up. Once it's connected, its side sheet takes
// over (ToolSheet.tsx). Apps and Settings, Integrations open it (SourcesSettings.tsx).

import type { ToolDetail } from "@/lib/sources/details";
import { FieldName } from "./fieldIcons";
import { Check } from "../Icons";
import { BrandLogo } from "./BrandLogo";
import { ErrorNote } from "./ui";
import { Wizard } from "./Wizard";
import { ConnectPicture } from "./WizardPictures";

export function ConnectApp({ name, domain, detail, step, of, error = "", form, footer, onClose, onBack }: { name: string; domain: string; detail: Pick<ToolDetail, "about" | "permissions">; step?: number; of?: number; error?: string; /** What the app needs typed, with its own button. */ form?: React.ReactNode; footer?: React.ReactNode; onClose: () => void; onBack?: () => void }) {
  return (
    <Wizard name="Connect app" title={`Connect ${name}`} label={name} sub={detail.about} step={step} of={of} stage={<ConnectPicture apps={[{ key: name, logo: <BrandLogo domain={domain} name={name} size={48} />, name }]} />} onClose={onClose} onBack={onBack} footer={footer}>
      <div className="flex min-w-0 flex-col gap-7">
        <ErrorNote message={error} />
        {form}
        <section aria-label="Permissions" className="flex min-w-0 flex-col gap-3">
          <h3>
            <FieldName>Permissions</FieldName>
          </h3>
          <ul className="flex min-w-0 flex-col gap-2.5">
            {detail.permissions.map((p) => (
              <li key={p} className="flex min-w-0 gap-2.5 text-[14px] leading-[1.5] text-body">
                <Check size={14} className="mt-[3.5px] shrink-0 text-ink" />
                <span className="min-w-0 wrap-break-word">{p}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Wizard>
  );
}

/** The last step for an app that sends to us: the address to paste into it. */
export function PasteAddress({ name, domain, address, onClose }: { name: string; domain: string; address: React.ReactNode; onClose: () => void }) {
  return (
    <Wizard name="Connect app" step={2} of={2} title={`Paste this address in ${name}`} label={name} stage={<ConnectPicture apps={[{ key: name, logo: <BrandLogo domain={domain} name={name} size={48} />, name, line: "Connected" }]} />} onClose={onClose}>
      {address}
    </Wizard>
  );
}
