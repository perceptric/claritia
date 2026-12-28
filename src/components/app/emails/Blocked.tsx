"use client";

// Audiences › Blocked (docs/transactional-newsletter-v4-plan.md T8): every address that gets no email at all,
// transactional included: hard bounces, spam complaints, three soft bounces in a row, and addresses blocked by hand.
// Add takes one address or a pasted list; Remove unblocks one. An unsubscribe is the person's own choice: it shows,
// and stays.

import { useState } from "react";
import { Plus, Trash, X } from "../../Icons";
import { SearchBox } from "./ListBar";
import { whenWords } from "@/lib/emails/audienceWords";
import { askConfirm, askLines } from "../Dialogs";
import { toast } from "../Toaster";
import { Badge, Button, Empty, ErrorNote, errorText, IconButton, Loading, must, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";

type Row = { email_clean: string; reason: string; source: string | null; at: string };
const REASON: Record<string, { label: string; tone: Tone }> = {
  bounced: { label: "Bounced", tone: "red" },
  complained: { label: "Marked as spam", tone: "red" },
  cleaned: { label: "Cleaned", tone: "amber" },
  manual: { label: "Blocked", tone: "gray" },
  unsubscribed: { label: "Unsubscribed", tone: "gray" },
};
const SHOWN = 200;
// Addresses in pasted text, split on commas, semicolons, spaces and new lines. Matches the gaps in "a@x.com, b@y.com";
// rejects nothing else. https://regex101.com/?regex=%5B%5Cs%2C%3B%5D%2B
const SPLIT = /[\s,;]+/;

export function Blocked({ sb, ws }: Pick<ViewProps, "sb" | "ws">) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const rows = useQuery(`blocked:${ws.id}:${term}`, async () => {
    let query = sb.from("suppressions").select("email_clean, reason, source, at").eq("workspace_id", ws.id);
    if (term) query = query.ilike("email_clean", `%${term.replace(/[\\%_]/g, "\\$&")}%`);
    return (must(await query.order("at", { ascending: false }).limit(SHOWN)) ?? []) as Row[];
  });
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      rows.reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const add = () =>
    run(async () => {
      const text = await askLines("Block addresses", { picture: "people", placeholder: "ana@example.com\nben@example.com", ok: "Block" });
      const typed = text ?? "";
      if (!typed) return;
      // Names around an address ("Ana Diaz <ana@example.com>") are left out.
      const list = [...new Set(typed.toLowerCase().split(SPLIT).filter((x) => x.includes("@")))];
      if (!list.length) return setError("Enter at least one email address.");
      const n = must(await sb.rpc("suppressions_add", { p_ws: ws.id, p_emails: list })) as number;
      const left = list.length - n;
      toast(`Blocked ${n.toLocaleString("en-US")}${left ? `. ${left.toLocaleString("en-US")} already blocked or invalid.` : ""}`);
    });
  const remove = (r: Row) =>
    run(async () => {
      if (!(await askConfirm(`Unblock ${r.email_clean}`, { body: "This address can receive emails again.", ok: "Unblock" }))) return;
      must(await sb.rpc("suppressions_remove", { p_ws: ws.id, p_email: r.email_clean }));
    });

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex min-h-[48px] flex-wrap items-center gap-2 border-b border-line px-4 py-2 md:px-6">
        <SearchBox value={q} onChange={setQ} placeholder="Search blocked addresses" />
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={() => void add()}>
          <Plus size={13} />
          Block addresses
        </Button>
      </div>
      <ErrorNote message={error || rows.error} onRetry={rows.error ? rows.reload : undefined} className="m-4" />
      {!rows.data ? (
        <Loading />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse">
            <thead>
              <tr>
                <Th>Email</Th>
                <Th>Reason</Th>
                <Th>Since</Th>
                <Th className="pr-4 text-right">{""}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.data.map((r) => {
                const why = REASON[r.reason] ?? { label: r.reason, tone: "gray" as Tone };
                return (
                  <tr key={r.email_clean}>
                    <Td className="whitespace-normal">
                      <span className="wrap-anywhere text-ink">{r.email_clean}</span>
                    </Td>
                    <Td>
                      <Badge tone={why.tone}>{why.label}</Badge>
                    </Td>
                    <Td className="text-muted!">{whenWords(r.at)}</Td>
                    <Td className="pr-4">
                      <div className="flex justify-end">
                        {r.reason === "unsubscribed" ? null : (
                          <IconButton label={`Unblock ${r.email_clean}`} onClick={() => void remove(r)}>
                            <Trash size={13} />
                          </IconButton>
                        )}
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.data.length && term ? (
            <Empty
              drawing="nomatch"
              title="No matches"
              action={
                <Button variant="ghost" onClick={() => setQ("")}>
                  <X size={14} /> Clear search
                </Button>
              }
            />
          ) : null}
          {!rows.data.length && !term ? <p className="px-4 py-6 text-center text-[13px] text-muted">No blocked addresses</p> : null}
        </div>
      )}
    </div>
  );
}
