"use client";

// Small parts the landing page screens share for where pages live (docs/landing-sites-plan.md section 4): the icon
// of a page's place, a block of code with Copy code, and the domain chip in the list's header.

import { useState } from "react";
import { Check, Code, Copy, Globe, Link } from "../../Icons";
import { Mark } from "../../Logo";
import { BrandLogo } from "../BrandLogo";
import { copyText } from "../CopyButton";
import { toast } from "../Toaster";
import { Badge, Button } from "../ui";
import { BUILDER_DOMAIN, BUILDER_NAME, domainWords, type Builder, type WhereIcon } from "@/lib/pages/siteWords";

/** Icon sizes in px. */
export const ICON = 14;
const COPIED_MS = 1400;

/** The icon beside a page's place: the globe, a link, a builder's logo, code, or Claritia's mark. */
export function WhereMark({ icon, size = ICON }: { icon: WhereIcon; size?: number }) {
  const marks: Record<WhereIcon, React.ReactNode> = {
    claritia: <Mark size={size} className="shrink-0" />,
    globe: <Globe size={size} />,
    link: <Link size={size} />,
    wordpress: <BrandLogo domain={BUILDER_DOMAIN.wordpress} name="WordPress" size={size} />,
    shopify: <BrandLogo domain={BUILDER_DOMAIN.shopify} name="Shopify" size={size} />,
    code: <Code size={size} />,
    none: null,
  };
  return <span className="flex shrink-0 items-center text-muted">{marks[icon]}</span>;
}

/** WordPress's or Shopify's logo with its name for screen readers. */
export const BuilderLogo = ({ kind, size = ICON }: { kind: Builder; size?: number }) => <BrandLogo domain={BUILDER_DOMAIN[kind]} name={BUILDER_NAME[kind]} size={size} />;

/** Code to copy: a gray box in mono, and Copy code under it. */
export function CodeBlock({ code, label = "Code" }: { code: string; label?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    if (!(await copyText(code))) return toast({ text: "Couldn't copy. Select it and copy it yourself.", tone: "error" });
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

/** The list header's chip: the domain with its state, or Connect a domain. Both open Where pages live. */
export function DomainChip({ hostname, status, onOpen }: { hostname: string | null; status: string; onOpen: () => void }) {
  if (!hostname)
    return (
      <Button variant="ghost" onClick={onOpen}>
        <Globe size={ICON} /> Connect a domain
      </Button>
    );
  const w = domainWords(status);
  return (
    <button type="button" onClick={onOpen} title="Where pages live" className="press inline-flex h-8 max-w-full min-w-0 items-center gap-2 rounded-sm px-2 text-[13px] text-body transition-colors duration-[150ms] hover:bg-hover hover:text-ink focus-visible:shadow-focus focus-visible:outline-none">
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
