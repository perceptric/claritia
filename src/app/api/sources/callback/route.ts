import { appBase } from "@/lib/billing";
import { oauthExchange, serverOf } from "@/lib/sources/oauth";
import { stateHere } from "@/lib/sources/oauthTie";
import { connectSource } from "@/lib/sources/server";
import { dropAccount } from "@/lib/sources/composioConnect";
import { serviceClient } from "@/lib/serviceClient";
import { omniscientBase } from "@/lib/sources/omniscient";
import { UserError } from "@/lib/errors";
import { publicMessage } from "@/lib/http";
import { queueAdsSync } from "@/lib/ads/kick";
import { isAdPlatform } from "@/lib/ads/types";

// Tools send people back here after they allow access (OAuth), and Omniscient after its one-click approve page.
// Save the sealed sign-in, start the first pull, and go back to Settings › Sources.

export async function GET(request: Request) {
  const url = new URL(request.url);
  const base = appBase();
  const go = (q: Record<string, string>, page = "/settings/sources") => Response.redirect(`${base}${page}?${new URLSearchParams(q)}`, 302);
  const state = stateHere(request);
  if (!state) return go({ error: "The sign-in link expired. Try again." });
  if (url.searchParams.get("error")) return go({ error: url.searchParams.get("error_description") || "Access was not allowed." });
  const code = url.searchParams.get("code") ?? "";
  const db = serviceClient();
  if (!db || !code) return go({ error: "Could not connect." });
  try {
    const redirect = `${base}/api/sources/callback`;
    if (state.kind === "omniscient") {
      const omni = omniscientBase();
      const res = await fetch(`${omni}/api/v1/connect/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, redirect_uri: redirect }), signal: AbortSignal.timeout(10_000) });
      const t = (await res.json().catch(() => ({}))) as { key?: string; error?: { message?: string } };
      if (!res.ok || !t.key) throw new UserError(t.error?.message ?? "Omniscient didn't accept the code.");
      const s = await connectSource(db, { ws: state.ws, user: state.user, kind: "omniscient", creds: { type: "key", values: { api_key: t.key, url: omni } } });
      return go({ connected: s.id });
    }
    // A row moving off Composio onto our own app (OWN_APP): its Composio account goes once the new sign-in is saved.
    const before = await db.from("sources").select("composio_account").eq("workspace_id", state.ws).eq("kind", state.kind).maybeSingle();
    const old = (before.data as { composio_account?: string | null } | null)?.composio_account;
    const tok = await oauthExchange(state.kind, code, redirect, state.verifier, undefined, serverOf(state.kind, url.searchParams.get("accounts-server")));
    const s = await connectSource(db, { ws: state.ws, user: state.user, kind: state.kind, creds: { type: "oauth", access: tok.access, refresh: tok.refresh, expiresAt: tok.expiresAt, extra: tok.extra } });
    if (old) await dropAccount(old);
    // An ad account (Google Ads, LinkedIn Ads) gets its first numbers now and goes back to the Ads page.
    await queueAdsSync((fn, args) => db.rpc(fn, args), state.ws, state.kind, s.id).catch(() => undefined);
    return go({ connected: s.id }, isAdPlatform(state.kind) ? "/ads" : undefined);
  } catch (e) {
    return go({ error: publicMessage(e).slice(0, 200) }, isAdPlatform(state.kind) ? "/ads" : undefined);
  }
}
