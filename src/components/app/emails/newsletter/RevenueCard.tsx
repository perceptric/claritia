"use client";

// Revenue in Stats (docs/v4-ke.md, K15): monthly recurring revenue, paying readers, the free-to-paid rate, and by
// month what came in from plans, tips and products, with new paid readers, moves up a tier and cancels.

import { ErrorNote, Loading, must, Td, Th, useQuery } from "../../ui";
import { n } from "../newsletterParts";
import { money } from "./data";
import type { ShellProps } from "./Shell";

type Month = { month: string; paid_cents: number; new_paid: number; upgrades: number; cancels: number; tips_cents: number; products_cents: number };
type Revenue = { currency: string; mrr_cents: number; paying: number; subscribers: number; rate: number; months: Month[] };
const MONTHS = 12;
const SHOWN = 6;

const monthWords = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

export function RevenueCard({ sb, pub }: Pick<ShellProps, "sb" | "pub">) {
  const r = useQuery(`publication_revenue:${pub.topic_id}`, async () => must(await sb.rpc("publication_revenue", { p_topic: pub.topic_id, p_months: MONTHS })) as Revenue);
  const d = r.data;
  if (r.error) return <ErrorNote message={r.error} onRetry={r.reload} />;
  if (!d) return <Loading />;
  const months = d.months.slice(-SHOWN).reverse();
  const any = d.paying || months.some((m) => m.paid_cents || m.tips_cents || m.products_cents);
  if (!any) return null;
  const cur = (c: number) => money(c, d.currency);
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
      <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1 px-5 pt-4 pb-2">
        <h3 className="text-[14px] font-semibold text-ink">Revenue</h3>
        <span className="flex-1" />
        <span className="text-[13px] text-muted tabular-nums">{cur(d.mrr_cents)} a month</span>
        <span className="text-[13px] text-muted tabular-nums">{n(d.paying)} paying</span>
        <span className="text-[13px] text-muted tabular-nums">{d.rate}% of readers</span>
      </div>
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse [&_tbody_tr:last-child_td]:border-b-0">
          <thead>
            <tr>
              <Th className="pl-5">Month</Th>
              <Th>Plans</Th>
              <Th>Tips</Th>
              <Th>Products</Th>
              <Th>New paid</Th>
              <Th>Upgrades</Th>
              <Th className="pr-5">Cancels</Th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <Td className="pl-5 text-[13px] text-ink">{monthWords(m.month)}</Td>
                <Td className="text-[13px] text-ink tabular-nums">{cur(m.paid_cents)}</Td>
                <Td className="text-[13px] text-ink tabular-nums">{cur(m.tips_cents)}</Td>
                <Td className="text-[13px] text-ink tabular-nums">{cur(m.products_cents)}</Td>
                <Td className="text-[13px] text-ink tabular-nums">{n(m.new_paid)}</Td>
                <Td className="text-[13px] text-ink tabular-nums">{n(m.upgrades)}</Td>
                <Td className="pr-5 text-[13px] text-ink tabular-nums">{n(m.cancels)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
