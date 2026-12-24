"use client";

// Small parts the landing page screens share for publishing (docs/landing-sites-plan.md section 9): the icon of a
// page's place, a block of code with Copy code, the domain chip in the list's header, and the DNS record to add.

import { useState } from "react";
import { Check, Code, Copy, Globe, Link } from "../../Icons";
import { Mark } from "../../Logo";
import { copyText, CopyButton } from "../CopyButton";
import { NetworkLogo } from "../NetworkLogo";
import { toast } from "../Toaster";
import { Badge, Button, Td, Th } from "../ui";
import { BUILDER_NAME, dnsName, domainWords, type WhereIcon } from "@/lib/pages/siteWords";

/** Icon sizes in px. */
export const ICON = 14;
const COPIED_MS = 1400;

/** The icon beside a page's place: the globe, a link, a builder's logo, code, or Claritia's mark. */
export function WhereMark({ icon, size = ICON }: { icon: WhereIcon; size?: number }) {
  const marks: Record<WhereIcon, React.ReactNode> = {
    claritia: <Mark size={size} className="shrink-0" />,
    globe: <Globe size={size} />,
    link: <Link size={size} />,
    wordpress: <NetworkLogo id="wordpress" name={BUILDER_NAME.wordpress} size={size} />,
    shopify: <NetworkLogo id="shopify" name={BUILDER_NAME.shopify} size={size} />,
    code: <Code size={size} />,
    none: null,
  };
  return <span className="flex shrink-0 items-center text-muted">{marks[icon]}</span>;
}

/** Code to copy: a gray box in mono, and Copy code under it. */
export function CodeBlock({ code, label = "Code" }: { code: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    if (!(await copyText(code))) return toast({ text: "Copy failed. Select the text and copy it manually.", tone: "error" });
    setDone(true);
    setTimeout(() => setDone(false), COPIED_MS);
  };
  return (
    <div className="flex min-w-0 flex-col items-start gap-2.5">
      <pre aria-label={label} className="w-full min-w-0 overflow-x-auto rounded-lg bg-paper p-3 font-mono text-[12px] leading-[18px] break-all whitespace-pre-wrap text-text shadow-rest">
        {code}
      </pre>
      <Button variant="ghost" size="sm" onClick={() => void copy()}>
        {done ? <Check size={ICON} className="text-sage" /> : <Copy size={ICON} />}
        {done ? "Copied" : "Copy code"}
      </Button>
    </div>
  );
}

/** The list header's chip: the domain with its state, or Connect domain. Both open Publishing. */
export function DomainChip({ hostname, status, onOpen }: { hostname: string | null; status: string; onOpen: () => void }) {
  if (!hostname)
    return (
      <Button variant="ghost" onClick={onOpen}>
        <Globe size={ICON} /> Connect domain
      </Button>
    );
  const w = domainWords(status);
  return (
    <button type="button" onClick={onOpen} title="Publishing" className="press inline-flex h-8 max-w-full min-w-0 items-center gap-2 rounded-sm px-2 text-[13px] text-body transition-colors duration-[150ms] hover:bg-hover hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
      <Globe size={ICON} className="shrink-0 text-muted" />
      <span className="min-w-0 truncate" title={hostname}>
        {hostname}
      </span>
      <Badge tone={w.tone} dot>
        {w.label}
      </Badge>
    </button>
  );
}

/** The one DNS record a custom domain needs, with copy buttons, and whether it's found once the domain is saved. */
export function DnsRecord({ hostname, target, found }: { hostname: string; target: string; found?: boolean }) {
  const name = dnsName(hostname);
  return (
    <div className="min-w-0 overflow-x-auto">
      <table aria-label="DNS record" className="w-full border-separate border-spacing-0">
        <thead>
          <tr>
            <Th>Type</Th>
            <Th>Name</Th>
            <Th>Value</Th>
            {found === undefined ? null : (
              <Th className="text-right">
                <span className="sr-only">State</span>
              </Th>
            )}
          </tr>
        </thead>
        <tbody>
          <tr>
            <Td className="font-mono text-[12px]">CNAME</Td>
            <Td>
              <span className="inline-flex items-center gap-1 font-mono text-[12px]">
                {name}
                <CopyButton text={name} label="Copy name" size={13} />
              </span>
            </Td>
            <Td>
              <span className="inline-flex items-center gap-1 font-mono text-[12px]">
                {target}
                <CopyButton text={target} label="Copy value" size={13} />
              </span>
            </Td>
            {found === undefined ? null : (
              <Td className="text-right">
                <Badge tone={found ? "green" : "amber"} dot>
                  {found ? "Found" : "Not detected"}
                </Badge>
              </Td>
            )}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
