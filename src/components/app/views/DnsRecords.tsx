"use client";

// A sending domain's DNS records, each with Copy and its state: Settings › Sending and setup's Send from your own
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

export function Records({ records }: { records: DnsRecord[] }) {
  return (
        <div className="overflow-x-auto rounded-lg bg-card shadow-rest">
          <table className="w-full text-[12.5px] [&_tbody_tr:last-child_td]:border-b-0">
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
                <tr key={r.key} className="align-top">
                  <Td className="font-mono">{r.type}</Td>
                  <Td>
                    <CopyText text={r.name} />
                  </Td>
                  <Td>
                    <CopyText text={r.value} />
                    {r.status === "wrong" && r.seen ? <p className="mt-1 font-mono text-[11px] text-rose">{r.seen}</p> : null}
                  </Td>
                  <Td>
                    <Badge tone={RECORD[r.status][1]} dot>{RECORD[r.status][0]}</Badge>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
  );
}
