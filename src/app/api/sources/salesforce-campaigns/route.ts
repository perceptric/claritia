import { isMember } from "@/lib/contacts/server";
import { deps } from "@/lib/sources/run";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { publicMessage } from "@/lib/http";

// Salesforce Campaigns for a form's On Submission or a meeting type's Workflows tab (docs/salesforce-hygiene-plan.md
// H3, 222). Read live from the org.
//   GET ?workspaceId=&sourceId=                → { campaigns: [{ id, name }] }
//   GET ?workspaceId=&sourceId=&campaignId=    → { statuses: [label] }
//   POST { workspaceId, sourceId, kind, thingId, campaignId, campaignName, add? }
//        Links the form or meeting type to the Campaign, or unlinks it with campaignId null. The Campaign must have
//        every status the link uses; `add` adds the missing ones first. Missing and not added: { missing: [label] }.

const TIMEOUT_MS = 10_000;
// A Salesforce id: 15 or 18 letters and digits. "701000000000001" matches, "701-1" doesn't.
const SF_ID = /^[A-Za-z0-9]{15,18}$/;
const STATUSES: Record<string, string[]> = { form: ["Submitted"], meeting_type: ["Booked", "Attended", "No-show", "Canceled"] };
const MAX_NAME = 255;

type Db = NonNullable<ReturnType<typeof serviceClient>>;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

async function connectorFor(db: Db, ws: string, sourceId: string) {
  const { data: src } = await db.from("sources").select("id, kind, status").eq("id", sourceId).eq("workspace_id", ws).maybeSingle();
  if (!src || src.kind !== "salesforce" || src.status === "disconnected") return null;
  return deps({ rpc: (fn, args) => db.rpc(fn, args), clean: async () => ({ custom: [] }), signal: AbortSignal.timeout(TIMEOUT_MS) }, src.id);
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const url = new URL(request.url);
  const ws = url.searchParams.get("workspaceId") ?? "";
  const sourceId = url.searchParams.get("sourceId") ?? "";
  const campaignId = url.searchParams.get("campaignId");
  if (!(await isMember(auth, ws))) return json({ error: "Workspace not found." }, 404);
  if (!isUuid(sourceId) || (campaignId !== null && !SF_ID.test(campaignId))) return json({ error: "Not found." }, 404);
  const db = serviceClient();
  if (!db) return json({ error: "The server is not set up for this." }, 500);
  try {
    const d = await connectorFor(db, ws, sourceId);
    if (!d?.connector.campaigns || !d.connector.campaignStatuses) return json({ error: "Connect Salesforce again to read its Campaigns." }, 409);
    if (campaignId) return json({ statuses: await d.connector.campaignStatuses(d.ctx, campaignId) });
    return json({ campaigns: await d.connector.campaigns(d.ctx) });
  } catch (e) {
    // A failed read is an answer the picker shows.
    return json({ error: publicMessage(e) });
  }
}

type Body = { workspaceId?: string; sourceId?: string; kind?: string; thingId?: string; campaignId?: string | null; campaignName?: string; add?: boolean };

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const body = (await request.json().catch(() => ({}))) as Body;
  const ws = body.workspaceId ?? "";
  const kind = body.kind ?? "";
  if (!(await isMember(auth, ws))) return json({ error: "Workspace not found." }, 404);
  if (!isUuid(body.sourceId ?? "") || !isUuid(body.thingId ?? "") || !STATUSES[kind]) return json({ error: "Not found." }, 404);
  if (body.campaignId != null && !SF_ID.test(body.campaignId)) return json({ error: "Pick a Campaign." }, 400);
  const db = serviceClient();
  if (!db) return json({ error: "The server is not set up for this." }, 500);
  const table = kind === "form" ? "forms" : "meeting_types";
  const { data: thing } = await db.from(table).select("id").eq("id", body.thingId!).eq("workspace_id", ws).maybeSingle();
  if (!thing) return json({ error: "Not found." }, 404);
  try {
    if (body.campaignId) {
      const d = await connectorFor(db, ws, body.sourceId!);
      if (!d?.connector.campaignStatuses || !d.connector.addCampaignStatuses) return json({ error: "Connect Salesforce again to read its Campaigns." }, 409);
      const has = new Set((await d.connector.campaignStatuses(d.ctx, body.campaignId)).map((x) => x.toLowerCase()));
      const missing = STATUSES[kind].filter((x) => !has.has(x.toLowerCase()));
      if (missing.length && !body.add) return json({ missing });
      if (missing.length) await d.connector.addCampaignStatuses(d.ctx, body.campaignId, missing);
    }
    const { error } = await db.rpc("crm_campaign_set", {
      p_source: body.sourceId,
      p_kind: kind,
      p_thing: body.thingId,
      p_campaign: body.campaignId ?? null,
      p_name: (body.campaignName ?? "").slice(0, MAX_NAME),
    });
    if (error) return json({ error: publicMessage(error) }, 400);
    return json({ ok: true });
  } catch (e) {
    return json({ error: publicMessage(e) }, 400);
  }
}
