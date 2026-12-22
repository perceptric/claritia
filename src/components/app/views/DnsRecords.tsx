"use client";

// A sending domain's DNS records, each with Copy and its state: Emails › Domains and setup's Send from your own
// domain step (docs/audienceful-gaps-plan.md G1).

import { CopyButton } from "../CopyButton";
import { Badge, Td, Th } from "../ui";

export type DnsRecord = { key: string; type: string; name: string; value: string; status: "verified" | "waiting" | "wrong"; seen?: string };
type Tone = "green" | "amber" | "red";
const RECORD: Record<DnsRecord["status"], [string, Tone]> = { verified: ["Verified", "green"], waiting: ["Waiting", "amber"], wrong: ["Wrong", "red"] };

function CopyText({ text }: { text: string }) {
  return (
    <span className="flex max-w-full items-center gap-1">
      <span className="min-w-0 font-mono break-all">{text}</span>
      <CopyButton text={text} label="Copy" size={13} />
    </span>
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
            {campaignsOnly === r.key && r.status !== "verified" ? <span className="text-[12.5px] text-muted">For campaigns</span> : null}
            <span className="flex-1" />
            {checked || r.status !== "waiting" ? (
              <Badge tone={RECORD[r.status][1]} dot>
                {RECORD[r.status][0]}
              </Badge>
            ) : null}
          </span>
          {(["name", "value"] as const).map((k) => (
            <span key={k} className="flex min-w-0 items-start gap-3 text-[13px] leading-5">
              <span className="w-10 shrink-0 text-muted">{k === "name" ? "Name" : "Value"}</span>
              <span className="min-w-0 flex-1 font-mono text-[12.5px] break-all text-ink">{r[k]}</span>
              <span className="-my-1 shrink-0">
                <CopyButton text={r[k]} label={`Copy ${k}`} size={14} />
              </span>
            </span>
          ))}
          {r.status === "wrong" && r.seen ? <span className="pl-[52px] font-mono text-[12px] break-all text-rose">{r.seen}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** `campaignsOnly`: the key of the record only campaigns and workflows need, which says so until it checks out. */
export function Records({ records, campaignsOnly }: { records: DnsRecord[]; campaignsOnly?: string }) {
  return (
        <div className="overflow-x-auto rounded-lg bg-card shadow-rest">
          <table className="w-full text-[12.5px] [&_td]:py-2.5 [&_td]:whitespace-normal [&_tbody_tr:last-child_td]:border-b-0">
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
