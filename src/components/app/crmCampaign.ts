// A form's or meeting type's Salesforce Campaign (docs/salesforce-hygiene-plan.md H3, 222), for a form's On
// Submission and a meeting type's Workflows. The link: crm_campaign_get. The Campaigns: /api/sources/salesforce-campaigns.
// Linking asks before adding the statuses the Campaign doesn't have yet.

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { askConfirm } from "./Dialogs";
import { getJson, must, postJson } from "./ui";

export type CampaignKind = "form" | "meeting_type";
export type CampaignLink = { source_id: string | null; statuses?: Record<string, string>; link: { campaign_id: string; campaign_name: string } | null };
export type SfCampaign = { id: string; name: string };

const ROUTE = "/api/sources/salesforce-campaigns";

/** The link, or a null source when there's no Salesforce sync to link to. */
export async function campaignLink(sb: SupabaseClient, kind: CampaignKind, thing: string): Promise<CampaignLink> {
  return must(await sb.rpc("crm_campaign_get", { p_kind: kind, p_thing: thing })) as CampaignLink;
}

export async function sfCampaigns(session: Session, ws: string, source: string): Promise<SfCampaign[]> {
  const r = await getJson<{ campaigns?: SfCampaign[]; error?: string }>(session, `${ROUTE}?workspaceId=${encodeURIComponent(ws)}&sourceId=${encodeURIComponent(source)}`);
  if (r.error) throw new Error(r.error);
  return r.campaigns ?? [];
}

/** Links (or unlinks, with null). False when the person said no to adding missing statuses. */
export async function setCampaign(session: Session, ws: string, source: string, kind: CampaignKind, thing: string, c: SfCampaign | null): Promise<boolean> {
  const body = { workspaceId: ws, sourceId: source, kind, thingId: thing, campaignId: c?.id ?? null, campaignName: c?.name ?? null };
  const r = await postJson<{ missing?: string[]; error?: string }>(session, ROUTE, body);
  if (r.error) throw new Error(r.error);
  if (!r.missing?.length) return true;
  const ok = await askConfirm(`Add ${r.missing.join(", ")} to ${c?.name ?? "the Campaign"}?`, { body: "The Campaign needs these member statuses.", ok: "Add them" });
  if (!ok) return false;
  const again = await postJson<{ missing?: string[]; error?: string }>(session, ROUTE, { ...body, add: true });
  if (again.error) throw new Error(again.error);
  return true;
}
