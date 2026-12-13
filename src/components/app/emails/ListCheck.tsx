"use client";

// List checks in Audiences (docs/optimize-plan.md O2): each person's Email check tag, and Check list on a list with
// its last run's counts and, for an owner, Leave out invalid.

import type { SupabaseClient } from "@supabase/supabase-js";
import { useState } from "react";
import { CHECK_LABEL, REASON_TEXT, type Check, type CheckReason } from "@/lib/email/checkWords";
import { askConfirm } from "../Dialogs";
import { toast } from "../Toaster";
import { Badge, Button, ErrorNote, errorText, must, type Tone, usePoll, useQuery } from "../ui";

const CHECK_TONE: Readonly<Record<Check, Tone>> = { valid: "green", risky: "amber", invalid: "red" };
/** How often a running check is read again while the list is open. */
const POLL_MS = 3000;

type Run = { id: string; status: "queued" | "running" | "done"; total: number; valid: number; risky: number; invalid: number; unknown: number; cleaned: number | null; finished_at: string | null };

const n = (x: number) => x.toLocaleString("en-US");
const plural = (x: number, one: string, many: string) => `${n(x)} ${x === 1 ? one : many}`;

/** One person's check: a tag, with the reason on hover; nothing until they're checked. */
export function CheckTag({ check, reason }: { check: string | null; reason: string | null }) {
  if (!check || !(check in CHECK_LABEL)) return <span className="text-faint" aria-label="Not checked">–</span>;
  const c = check as Check;
  return (
    <span title={reason && reason in REASON_TEXT ? REASON_TEXT[reason as CheckReason] : undefined}>
      <Badge tone={CHECK_TONE[c]}>{CHECK_LABEL[c]}</Badge>
    </span>
  );
}

/** The counts of a finished run, as one line. */
const summary = (r: Run) =>
  [plural(r.valid, "valid", "valid"), plural(r.risky, "risky", "risky"), plural(r.invalid, "invalid", "invalid"), r.unknown ? `${n(r.unknown)} couldn't be checked` : ""]
    .filter(Boolean)
    .join(" · ");

/** Check list, its progress and its result, under the list's buttons. */
export function ListCheckBar({ sb, ws, list, owner, onChanged }: { sb: SupabaseClient; ws: string; list: { id: string; name: string }; owner: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const last = useQuery(`list_check:${list.id}`, async () => (must(await sb.from("list_checks").select("id, status, total, valid, risky, invalid, unknown, cleaned, finished_at").eq("list_id", list.id).order("created_at", { ascending: false }).limit(1)) as Run[])[0] ?? null, { staleMs: 0 });
  const run = last.data ?? null;
  const going = run?.status === "queued" || run?.status === "running";
  usePoll(
    () => {
      void last.reload();
      onChanged();
    },
    going,
    { every: POLL_MS },
  );
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const start = () =>
    act(async () => {
      must(await sb.rpc("list_check_start", { p_ws: ws, p_list: list.id }));
      await last.reload();
    });
  const clean = (r: Run) =>
    act(async () => {
      if (!(await askConfirm(`Leave out ${plural(r.invalid, "invalid address", "invalid addresses")}?`, { body: "They won't get marketing email from any list.", ok: "Leave out", danger: true }))) return;
      const left = must(await sb.rpc("list_check_clean", { p_ws: ws, p_check: r.id })) as number;
      toast(`Left out ${n(left)}`);
      await last.reload();
      onChanged();
    });
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-card px-4 py-2.5 shadow-rest">
      <span className="min-w-0 flex-1 text-[13px] break-words text-ink">
        {going ? `Checking ${plural(run!.total, "address", "addresses")}…` : null}
        {run?.status === "done" ? summary(run) : null}
        {!run ? "Not checked yet" : null}
      </span>
      <span className="flex flex-wrap items-center gap-1">
        {owner && run?.status === "done" && run.invalid > 0 && run.cleaned === null ? (
          <Button size="sm" variant="plain" disabled={busy} onClick={() => void clean(run)}>
            Leave out invalid
          </Button>
        ) : null}
        {run?.status === "done" && run.cleaned !== null ? <span className="text-[12.5px] text-muted">{plural(run.cleaned, "left out", "left out")}</span> : null}
        <Button size="sm" variant="ghost" disabled={busy || going} busy={busy && !going} onClick={() => void start()}>
          {run ? "Check again" : "Check list"}
        </Button>
      </span>
      <ErrorNote message={error} className="w-full" />
    </div>
  );
}
