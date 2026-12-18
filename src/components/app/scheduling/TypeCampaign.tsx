"use client";

// A meeting type's Salesforce Campaign under its Workflows (docs/salesforce-hygiene-plan.md H3, 222): each booking
// joins the Campaign as Booked, then Attended, No-show or Canceled. Shown only with a Salesforce sync on.

import { useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { campaignLink, setCampaign, sfCampaigns, type SfCampaign } from "../crmCampaign";
import { Select } from "../Select";
import { ErrorNote, errorText, useQuery } from "../ui";

const NONE = "";

export function TypeCampaign({ sb, session, ws, type }: { sb: SupabaseClient; session: Session; ws: string; type: string }) {
  const link = useQuery(`crm_campaign:${type}`, () => campaignLink(sb, "meeting_type", type));
  const source = link.data?.source_id ?? null;
  const list = useQuery(source ? `sf_campaigns:${source}` : null, () => sfCampaigns(session, ws, source ?? ""));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!source) return null;
  const current = link.data?.link ?? null;

  const pick = async (c: SfCampaign | null) => {
    setError("");
    setBusy(true);
    try {
      if (await setCampaign(session, ws, source, "meeting_type", type, c)) link.reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const options = [{ value: NONE, label: "None" }, ...(list.data ?? []).map((c) => ({ value: c.id, label: c.name }))];
  return (
    <div className="flex min-w-0 flex-col gap-1.5 pt-2">
      <span className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink">
        <span>Salesforce Campaign</span>
        <Select<string>
          ariaLabel="Salesforce Campaign"
          value={current?.campaign_id ?? NONE}
          disabled={busy || !list.data}
          placeholder={current?.campaign_name ?? "None"}
          options={current && !list.data ? [{ value: current.campaign_id, label: current.campaign_name }] : options}
          onChange={(id) => void pick(id === NONE ? null : (list.data?.find((c) => c.id === id) ?? null))}
        />
      </span>
      <ErrorNote message={list.error ?? ""} onRetry={list.error ? list.reload : undefined} />
      <ErrorNote message={error} />
    </div>
  );
}
