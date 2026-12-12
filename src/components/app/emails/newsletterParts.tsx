"use client";

// What the Newsletters page and an issue's report share (docs/newsletter-v2-plan.md).

import { toast } from "../Toaster";

export type After = { kind: "message"; text?: string } | { kind: "redirect"; url: string };
export type Pub = {
  topic_id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  archive_on: boolean;
  double_opt_in: boolean;
  noindex: boolean;
  rss_on: boolean;
  after_signup: After;
  confirm_subject: string | null;
  confirm_text: string | null;
  on_preferences: boolean;
  group_id: string | null;
  list_id: string | null;
  welcome_workflow: string | null;
  welcome_status: string | null;
  subscribers: number;
  unconfirmed: number;
  can_resend: number;
  issues: number;
  drafts: number;
  last_issue_at: string | null;
};

export const n = (x: number) => x.toLocaleString("en-US");
export const rate = (part: number, whole: number) => (whole ? part / whole : 0);
export const pct = (part: number, whole: number) => (whole ? `${Math.round(rate(part, whole) * 1000) / 10}%` : "–");
export const shortDay = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
export const origin = () => (typeof window === "undefined" ? "https://app.tryclaritia.com" : window.location.origin);
export const overviewKey = (ws: string) => `publications:${ws}`;

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied");
  } catch {
    toast({ text: "Couldn't copy", tone: "error" });
  }
}

export function Logo({ pub, size = 32 }: { pub: { name: string; logo_url: string | null }; size?: number }) {
  // A logo from the workspace's uploads or any address the owner gave: next/image would need each host listed.
  // eslint-disable-next-line @next/next/no-img-element
  if (pub.logo_url) return <img src={pub.logo_url} alt="" width={size} height={size} className="shrink-0 rounded-lg object-cover shadow-chip" style={{ width: size, height: size }} />;
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-lg bg-paper-deep font-medium text-muted shadow-chip" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}>
      {pub.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Card({ title, aside, children }: { title: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-5 shadow-rest">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13.5px] font-medium text-ink">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

