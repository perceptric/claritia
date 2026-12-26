"use client";

// A sending domain's DNS records, each with Copy and its state: Emails › Domains and setup's Send from your own
// domain step (docs/audienceful-gaps-plan.md G1).

import { CopyButton } from "../CopyButton";
import { NetworkLogo } from "../NetworkLogo";
import { Badge, Td, Th } from "../ui";
import { dnsTip } from "@/lib/email/dnsTips";
import type { Registrar } from "@/lib/pages/siteWords";

export type DnsRecord = { key: string; type: string; name: string; value: string; priority?: string; status: "verified" | "waiting" | "wrong"; seen?: string };
type Tone = "green" | "amber" | "red";
const RECORD: Record<DnsRecord["status"], [string, Tone]> = { verified: ["Verified", "green"], waiting: ["Waiting", "amber"], wrong: ["Incorrect", "red"] };

const FIELD = { name: "Name", value: "Value", priority: "Priority" };

function CopyText({ text }: { text: string }) {
  return (
    <span className="flex max-w-full items-center gap-1">
      <span className="min-w-0 font-mono break-all">{text}</span>
      <CopyButton text={text} label="Copy" size={13} />
    </span>
  );
}

const LOGO = 20;

/** What people miss at the domain's DNS provider, with its logo; nothing when there's nothing to miss. */
export function DnsTip({ records, dns }: { records: Parameters<typeof dnsTip>[0]; dns: Registrar | null | undefined }) {
  const tip = dnsTip(records, dns);
  if (!tip) return null;
  return (
    <div role="note" className="flex min-w-0 items-start gap-2.5 rounded-lg bg-paper px-3 py-2.5">
      <NetworkLogo id={dns!.dnsKey} name={dns!.name} size={LOGO} />
      <span className="min-w-0 text-[13px] leading-5 break-words text-ink">{tip}</span>
    </div>
  );
}

/** The records as a list, for setup: each with its type, then its name and value to copy. `checked`: a check has run, so the ones it hasn't found say so. */
export function RecordList({ records, campaignsOnly, checked }: { records: DnsRecord[]; campaignsOnly?: string; checked: boolean }) {
  return (
    <ul aria-label="DNS records" className="divide-y divide-line overflow-hidden rounded-xl bg-card shadow-rest">
      {records.map((r) => (
        <li key={r.key} className="flex min-w-0 flex-col gap-2 px-4 py-3.5">
          <span className="flex flex-wrap items-center gap-2">
            <Badge>{r.type}</Badge>
            {campaignsOnly === r.key && r.status !== "verified" ? <span className="text-[13px] text-muted">For campaigns</span> : null}
            <span className="flex-1" />
            {checked || r.status !== "waiting" ? (
              <Badge tone={RECORD[r.status][1]} dot>
                {RECORD[r.status][0]}
              </Badge>
            ) : null}
          </span>
          {(["name", "value", "priority"] as const).map((k) =>
            r[k] ? (
              <span key={k} className="flex min-w-0 items-start gap-3 text-[13px] leading-5">
                <span className="w-12 shrink-0 text-muted">{FIELD[k]}</span>
                <span className="min-w-0 flex-1 font-mono text-[13px] break-all text-ink">{r[k]}</span>
                <span className="-my-1 shrink-0">
                  <CopyButton text={r[k]} label={`Copy ${k}`} size={14} />
                </span>
              </span>
            ) : null,
          )}
          {r.status === "wrong" && r.seen ? <span className="pl-[60px] font-mono text-[12px] break-all text-rose">{r.seen}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** `campaignsOnly`: the key of the record only campaigns and workflows need, which says so until it checks out. */
export function Records({ records, campaignsOnly }: { records: DnsRecord[]; campaignsOnly?: string }) {
  return (
        <div className="overflow-x-auto rounded-lg bg-card shadow-rest">
          <table className="w-full text-[13px] [&_td]:py-2.5 [&_td]:whitespace-normal [&_tbody_tr:last-child_td]:border-b-0">
            <thead>
              <tr>
                <Th>Type</Th>
                <Th>Name</Th>
                <Th>Value</Th>
                <Th className="w-24">State</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {records.map((r) => (
                <tr key={r.key}>
                  <Td className="font-mono">{r.type}</Td>
                  <Td className="min-w-44">
                    <CopyText text={r.name} />
                  </Td>
                  <Td className="min-w-52">
                    <CopyText text={r.value} />
                    {r.priority ? <p className="mt-1 text-[12px] text-muted">Priority {r.priority}</p> : null}
                    {r.status === "wrong" && r.seen ? <p className="mt-1 font-mono text-[11px] text-rose">{r.seen}</p> : null}
                  </Td>
                  <Td>
                    <Badge tone={RECORD[r.status][1]} dot>{RECORD[r.status][0]}</Badge>
                    {campaignsOnly === r.key && r.status !== "verified" ? <p className="mt-1 text-[12px] text-muted">For campaigns</p> : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
  );
}
