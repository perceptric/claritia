"use client";

// Sending limits (docs/transactional-build.md): this month against the plan, today for a new workspace, and whether
// transactional emails and campaigns are sending. Each pauses on its own; the owner resumes it here.

import { useState } from "react";
import { planById } from "@/lib/plans";
import { dayLine, monthLine, num, type TxUsage } from "@/lib/emails/txWords";
import { askConfirm } from "../../Dialogs";
import { Sheet } from "../../Sheet";
import { Badge, Button, ErrorNote, errorText, invalidate, must, type ViewProps } from "../../ui";
import { CARD, Group, Line, useCampaignPause } from "./shared";

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  const full = value >= max;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-hover" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)}>
      <div className={`h-full rounded-full ${full ? "bg-warning" : "bg-ink"}`} style={{ width: `${max ? Math.min(100, Math.max((value / max) * 100, value ? 2 : 0)) : 100}%` }} />
    </div>
  );
}

export function LimitsSheet({ sb, ws, role, usage, navigate, onClose }: Pick<ViewProps, "sb" | "ws" | "role" | "navigate"> & { usage: TxUsage; onClose: () => void }) {
  const campaigns = useCampaignPause(sb, ws.id);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const owner = role === "owner";
  const resume = async (what: "tx" | "campaigns") => {
    if (!(await askConfirm(what === "tx" ? "Resume transactional emails?" : "Resume campaigns?", { ok: "Resume" }))) return;
    setBusy(what);
    setError("");
    try {
      must(await sb.rpc(what === "tx" ? "transactional_resume" : "send_resume", { p_ws: ws.id }));
      invalidate(`tx_usage:${ws.id}`);
      invalidate(`send_pause:${ws.id}`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };
  const health = (what: "tx" | "campaigns", label: string, paused: boolean, why: string | null) => (
    <Line label={label} sub={paused ? (why ?? undefined) : undefined}>
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        {paused ? <Badge tone="red">Paused</Badge> : <Badge tone="green">Sending</Badge>}
        {paused && owner ? (
          <Button size="sm" variant="ghost" busy={busy === what} onClick={() => void resume(what)}>
            Resume
          </Button>
        ) : null}
      </span>
    </Line>
  );
  return (
    <Sheet title="Sending limits" onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-6 p-5">
        <ErrorNote message={error} />
        <div className={CARD}>
          <div className="pb-3">
            <Line label="This month" sub={monthLine(usage, planById(usage.plan).name)}>
              <span className="tabular-nums">
                {num(usage.sends)} / {num(usage.cap)}
              </span>
            </Line>
            <div className="px-4">
              <Bar label="This month" value={usage.sends} max={usage.cap} />
            </div>
          </div>
          {usage.day_cap !== null ? (
            <div className="pb-3">
              <Line label="Today" sub={dayLine(usage) || undefined}>
                <span className="tabular-nums">
                  {num(usage.today)} / {num(usage.day_cap)}
                </span>
              </Line>
              <div className="px-4">
                <Bar label="Today" value={usage.today} max={usage.day_cap} />
              </div>
            </div>
          ) : null}
        </div>
        {usage.sends >= usage.cap || !usage.open ? (
          <div>
            <Button size="sm" variant="ghost" onClick={() => navigate("settings", "billing")}>
              Open Billing
            </Button>
          </div>
        ) : null}
        <Group title="Health">
          <div className={CARD}>
            {health("tx", "Transactional", usage.paused, usage.paused_reason)}
            {health("campaigns", "Campaigns and workflows", !!campaigns.data?.paused, campaigns.data?.paused_reason ?? null)}
          </div>
        </Group>
      </div>
    </Sheet>
  );
}
