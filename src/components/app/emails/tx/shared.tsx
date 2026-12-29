"use client";

// What the Transactional screens share (docs/transactional-build.md): their reads, the email as it looks filled with
// data, and the usage tag.

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useMemo, useRef, useState } from "react";
import { kitsBrandFirst } from "@/lib/brand/workspaceKit";
import type { DomainsView } from "@/lib/email/domainWords";
import { asWords, num, usageTone, type SenderState, type TxUsage } from "@/lib/emails/txWords";
import { Gauge } from "../../../Icons";
import { must, useQuery } from "../../ui";
import { previewHtml, shownParts, type CanvasKit, type CanvasRow } from "../canvas/preview";

export type TxEmail = {
  id: string;
  name: string;
  slug: string;
  subject: string;
  created_at: string;
  updated_at: string;
  marketing: boolean;
  hide_data: boolean;
  from_name: string | null;
  from_email: string | null;
  reply_to: string | null;
  sender_state: SenderState;
  sends: number;
  delivered: number;
  opened: number;
  clicked: number;
  failed: number;
};
export type TxRow = CanvasRow & { sample_data: Record<string, unknown> | null };
export const ROW_COLS = "id, name, subject, preheader, status, doc, html, group_id, group_position, updated_at, sample_data";

export const useTxEmails = (sb: SupabaseClient, ws: string) => useQuery(`tx_emails:${ws}`, async () => (must(await sb.rpc("transactional_overview", { p_ws: ws })) ?? []) as TxEmail[]);
export const useTxUsage = (sb: SupabaseClient, ws: string) => useQuery(`tx_usage:${ws}`, async () => must(await sb.rpc("transactional_usage", { p_ws: ws })) as TxUsage);
export const useSendingDomains = (sb: SupabaseClient, ws: string) => useQuery(`sending_domains:${ws}`, async () => must(await sb.rpc("sending_domains_overview", { p_ws: ws })) as DomainsView);
export const useKits = (sb: SupabaseClient, ws: string) => useQuery(`tx_kits:${ws}`, async () => (must(await kitsBrandFirst(sb, ws, "id, name, tokens, logo_url, design, design_live, design_rev")) ?? []) as CanvasKit[]);
/** Whether campaigns and workflows are paused; transactional emails pause on their own (232). */
export const useCampaignPause = (sb: SupabaseClient, ws: string) =>
  useQuery(`send_pause:${ws}`, async () => (must(await sb.from("send_settings").select("paused, paused_reason").eq("workspace_id", ws).maybeSingle()) ?? { paused: false, paused_reason: null }) as { paused: boolean; paused_reason: string | null });
/** One email with its blocks and sample data. */
export const useTxRow = (sb: SupabaseClient, ws: string, id: string | null) =>
  useQuery(id ? `tx_row:${ws}:${id}` : null, async () => must(await sb.from("emails").select(ROW_COLS).eq("workspace_id", ws).eq("id", id!).maybeSingle()) as unknown as TxRow | null);

/** Who an email is from: its own address and name, else the workspace's. */
export const senderOf = (e: Pick<TxEmail, "from_name" | "from_email" | "reply_to">, u: TxUsage | null) => ({ name: e.from_name || u?.from_name || "", email: e.from_email || u?.from_email || "", reply: e.reply_to || u?.reply_to || "" });

const FIRST_HEIGHT = 420;
/** The email filled with `data`, at the width there is, as tall as it is. */
export function Mail({ row, kits, data, title }: { row: Pick<TxRow, "doc" | "status" | "html">; kits: CanvasKit[]; data: Record<string, unknown> | null; title: string }) {
  const words = JSON.stringify(asWords(data));
  const html = useMemo(() => {
    const sample = JSON.parse(words) as Record<string, string>;
    return shownParts(previewHtml({ doc: row.doc, status: row.status, html: row.html, sample_data: sample }, kits), sample);
  }, [row.doc, row.status, row.html, kits, words]);
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(FIRST_HEIGHT);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let watch: ResizeObserver | null = null;
    const fit = () => {
      const body = el.contentDocument?.body;
      if (body) setHeight(Math.max(120, Math.ceil(body.scrollHeight)));
    };
    const loaded = () => {
      fit();
      watch?.disconnect();
      const body = el.contentDocument?.body;
      if (body) (watch = new ResizeObserver(fit)).observe(body);
    };
    el.addEventListener("load", loaded);
    if (el.contentDocument?.readyState === "complete") loaded();
    return () => {
      el.removeEventListener("load", loaded);
      watch?.disconnect();
    };
  }, [html]);
  // No scripts run in it; same-origin only lets its height be read.
  return (
    <div className="overflow-hidden rounded-[10px] bg-white shadow-rest">
      <iframe ref={frame} title={title} srcDoc={html} sandbox="allow-same-origin" tabIndex={-1} className="pointer-events-none block w-full border-0 bg-white" style={{ height }} />
    </div>
  );
}

const TONE = { gray: "bg-chip text-text", amber: "bg-butter-wash text-butter", red: "bg-rose-wash text-rose" };
/** This month's sends against the plan's; opens Sending limits. */
export function UsageTag({ usage, onClick }: { usage: TxUsage; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Sending limits: ${num(usage.sends)} of ${num(usage.cap)} this month`} title="Sending limits" className={`press inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-[13px] whitespace-nowrap tabular-nums ${TONE[usageTone(usage)]}`}>
      <Gauge size={13} />
      {num(usage.sends)} of {num(usage.cap)} sent <span className="max-sm:hidden">this month</span>
    </button>
  );
}

/** A line across the top of a page with something to do about it. */
export function Notice({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-butter-wash px-4 py-2.5 text-[13px] text-ink">
      <p className="m-0 min-w-0 [overflow-wrap:anywhere]">{children}</p>
      {action}
    </div>
  );
}

/** A labeled row in a card: words on the left, what it is on the right. */
export function Line({ label, sub, children }: { label: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3 text-[13px]">
      <span className="flex min-w-0 flex-col">
        <span className="text-ink [overflow-wrap:anywhere]">{label}</span>
        {sub ? <span className="text-[12px] text-muted [overflow-wrap:anywhere]">{sub}</span> : null}
      </span>
      {children}
    </div>
  );
}

export function Group({ title, side, children }: { title: string; side?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 min-w-0 text-[13px] font-medium break-words text-ink">{title}</h3>
        {side}
      </div>
      {children}
    </section>
  );
}
export const CARD = "divide-y divide-line rounded-xl bg-card shadow-rest";
