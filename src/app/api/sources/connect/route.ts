import { bodyOf } from "@/lib/body";
import { appBase } from "@/lib/billing";
import { CATALOG, entryOf } from "@/lib/sources/catalog";
import { OWN_APP, viaComposio } from "@/lib/sources/composio";
import { connectLink } from "@/lib/sources/composioConnect";
import { oauthReady, oauthUrl, signState } from "@/lib/sources/oauth";
import { tieTo } from "@/lib/sources/oauthTie";
import { connectSource, isOwner } from "@/lib/sources/server";
import type { Creds, Settings } from "@/lib/sources/types";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { lockFor, planRefusal } from "@/lib/planGate";
import { toolFeature } from "@/lib/plans";
import { bad, fail } from "@/lib/http";
import { omniscientBase } from "@/lib/sources/omniscient";
import { queueAdsSync } from "@/lib/ads/kick";

// Connect a tool: POST { workspaceId, kind, keys?, hookSecret?, settings? }. A tool that signs in on Composio
// (src/lib/sources/composio.ts) returns Composio's connect page, which asks for the sign-in or the key and comes back
// to /api/sources/composio; a tool with Claritia's own sign-in returns its link; one connected by key is checked and
// saved now; a webhook tool gets its URL. GET ?workspaceId: the kinds that connect on
// Composio on this server, and the workspace's rows of them to reconnect. CRMs are on Growth and up, Salesforce on
// Scale, everything else on every plan (docs/pricing.md): a lower plan gets 402 with the line,
// before any sign-in page opens.


export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const composio = CATALOG.filter((e) => viaComposio(e.kind)).map((e) => e.kind);
  // Tools on our own app (OWN_APP) whose sign-in is set up on this server: their rows still on Composio move back.
  const own = OWN_APP.filter((k) => oauthReady(k));
  const ws = new URL(request.url).searchParams.get("workspaceId");
  const reconnect: string[] = [];
  const db = serviceClient();
  if ((composio.length || own.length) && ws && db && (await isOwner(auth.sb, auth.user.id, ws))) {
    // The owner's rows of Composio's tools still signed in the old way, or in Error (a sign-in Composio lost), and
    // their rows of our own-app tools still signed in on Composio: their cards offer Reconnect.
    const [onOld, onComposio] = await Promise.all([
      composio.length
        ? db.from("sources").select("id").eq("workspace_id", ws).in("kind", composio).or("composio_account.is.null,status.eq.error").neq("status", "disconnected")
        : null,
      own.length ? db.from("sources").select("id").eq("workspace_id", ws).in("kind", own).not("composio_account", "is", null).neq("status", "disconnected") : null,
    ]);
    // Before 167_composio.sql runs, the column isn't there: nothing to offer yet.
    for (const r of [onOld, onComposio]) if (r && !r.error) reconnect.push(...((r.data ?? []) as { id: string }[]).map((x) => x.id));
  }
  return Response.json({ composio, reconnect });
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const body = (await bodyOf(request)) as { workspaceId?: unknown; kind?: unknown; keys?: Record<string, unknown>; hookSecret?: unknown; settings?: Settings };
  if (!(await isOwner(auth.sb, auth.user.id, body.workspaceId))) return bad("Only workspace owners can connect tools.", 403);
  const ws = body.workspaceId as string;
  const kind = typeof body.kind === "string" ? body.kind : "";
  const e = entryOf(kind);
  if (!e) return bad("Unknown tool.");
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const redirect = `${appBase()}/api/sources/callback`;
  const locked = await lockFor((fn, args) => db.rpc(fn, args), ws, toolFeature(kind));
  if (locked) return bad(locked, 402);

  const { tied, headers } = tieTo(request);
  try {
    if (kind === "omniscient") {
      const base = omniscientBase();
      const state = signState({ ws, user: auth.user.id, kind, tied });
      return Response.json({ url: `${base}/connect?${new URLSearchParams({ app: "claritia", redirect_uri: redirect, state })}` }, { headers });
    }
    const keys = body.keys && typeof body.keys === "object" ? body.keys : null;
    if (!keys && viaComposio(kind)) {
      // The way back carries the signed workspace and tool; the account it names is checked against them there.
      const back = `${appBase()}/api/sources/composio?${new URLSearchParams({ state: signState({ ws, user: auth.user.id, kind, tied }) })}`;
      return Response.json({ url: (await connectLink(kind, ws, back)).url }, { headers });
    }
    if (e.oauth && !keys) {
      if (!oauthReady(kind)) return bad(`${e.label} sign-in isn't available yet. Use an API key instead.`);
      return Response.json({ url: oauthUrl(kind, redirect, { ws, user: auth.user.id, kind, tied }) }, { headers });
    }
    let creds: Creds;
    if (e.hook) creds = { type: "hook" };
    else {
      const values: Record<string, string> = {};
      for (const f of e.keys ?? []) {
        const v = typeof keys?.[f.key] === "string" ? (keys[f.key] as string).trim() : "";
        if (!v && !f.optional) return bad(`Fill in ${f.label}.`);
        if (v) values[f.key] = v.slice(0, f.multiline ? 10_000 : 500);
      }
      creds = { type: "key", values };
    }
    const hookSecret = typeof body.hookSecret === "string" && body.hookSecret.trim() ? body.hookSecret.trim().slice(0, 300) : null;
    const s = await connectSource(db, { ws, user: auth.user.id, kind, creds, settings: body.settings, hookSecret });
    // An ad account's first numbers (the Ads page); the hourly check queues it again if this doesn't land.
    await queueAdsSync((fn, args) => db.rpc(fn, args), ws, kind, s.id).catch(() => undefined);
    return Response.json({ id: s.id, label: s.label });
  } catch (err) {
    const line = planRefusal(err instanceof Error ? err.message : null);
    if (line) return bad(line, 402);
    return fail(err, 502);
  }
}
