"use client";

// How clean the synced people are (docs/salesforce-hygiene-plan.md H4, 223): four numbers from source_health, each a
// link to where it gets fixed, with a check mark at zero.

import { CheckCircle } from "../../Icons";
import { ErrorNote, must, useQuery, type ViewProps } from "../ui";

type Sb = ViewProps["sb"];
export type Health = { no_company: number; duplicates: number; failures: number; waiting: boolean; blocked: number; daily_cap: number; api: { used: number; max: number } | null };
type Card = { key: string; label: string; value: number; open?: () => void };

function Number({ label, value, open }: Card) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[22px] font-semibold text-ink tabular-nums">
        {value.toLocaleString()}
        {value === 0 ? <CheckCircle size={16} className="text-success" /> : null}
      </span>
      <span className="text-[12px] text-muted">{label}</span>
    </>
  );
  if (!open || value === 0) return <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-card p-3 shadow-rest">{body}</div>;
  return (
    <button type="button" onClick={open} className="flex min-w-0 flex-col gap-1 rounded-lg bg-card p-3 text-left shadow-rest hover:bg-hover focus-visible:shadow-focus">
      {body}
    </button>
  );
}

export function SalesforceHealth({ sb, sourceId, onDuplicates, onFailures }: { sb: Sb; sourceId: string; onDuplicates: () => void; onFailures: () => void }) {
  const q = useQuery(`sf_health:${sourceId}`, async () => must(await sb.rpc("source_health", { p_id: sourceId })) as Health);
  const h = q.data;
  if (!h) return <ErrorNote message={q.error ?? ""} onRetry={q.error ? q.reload : undefined} />;
  const cards: Card[] = [
    { key: "duplicates", label: "Possible duplicates", value: h.duplicates, open: onDuplicates },
    { key: "failures", label: "Failed in 7 days", value: h.failures, open: onFailures },
    { key: "no_company", label: "No company", value: h.no_company },
    { key: "blocked", label: "Do not sync", value: h.blocked },
  ];
  return (
    <div className="grid min-w-0 grid-cols-2 gap-2">
      {cards.map((c) => (
        <Number {...c} key={c.key} />
      ))}
    </div>
  );
}
