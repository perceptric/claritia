import { appBase } from "@/lib/billing";
import { publicMessage } from "@/lib/http";
import { serviceClient } from "@/lib/serviceClient";
import { stateHere } from "@/lib/sources/oauthTie";
import { ROUTES, type Route } from "@/lib/visitors/install";
import { keepAccount, viaComposio } from "@/lib/visitors/installAccounts";

// Back from Composio's sign-in page (src/app/api/visitors/install): the signed state says which workspace and tool, and
// only the browser that started the sign-in can finish it, so nobody's account joins a workspace through a link somebody
// sent them. The account must be that workspace's, for that tool, and working before it's saved. Then to the wizard.
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const go = (next: Record<string, string>) => Response.redirect(`${appBase()}/identity?${new URLSearchParams(next)}`, 302);
  const state = stateHere(request);
  const route = (Object.keys(ROUTES) as Route[]).find((r) => r === state?.kind);
  if (!state || !route || !viaComposio(route)) return go({ error: "The sign-in link expired. Try again." });
  const id = q.get("connected_account_id") ?? "";
  if (q.get("status") === "failed" || !id) return go({ error: "Access was not allowed." });
  const db = serviceClient();
  if (!db) return go({ error: "Could not connect." });
  try {
    await keepAccount(db, route, state.ws, state.user, id);
    return go({ connected: route });
  } catch (e) {
    return go({ error: publicMessage(e).slice(0, 200) });
  }
}
