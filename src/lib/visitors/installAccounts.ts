import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dbError, UserError } from "../errors.ts";
import {
  composioBase,
  composioHeaders,
  composioKey,
  type ComposioTool,
} from "../sources/composio.ts";
import { activeAccount, dropAccount } from "../sources/composioConnect.ts";
import type { Route } from "./install.ts";

// The sign-ins Composio holds for Identity's setup (GitHub, Webflow, Tag Manager), and which one is the workspace's
// (install_accounts, 272).

type Db = SupabaseClient;

/** The tools Tia signs in to through Composio. Tag Manager needs our own Google app on Composio (check). */
export const INSTALL_TOOLS: Record<
  Extract<Route, "github" | "webflow" | "gtm">,
  ComposioTool
> = {
  github: { toolkit: "github", scheme: "OAUTH2", managed: true },
  // Its managed app must ask for custom_code:write (check); if not, our own Webflow app in COMPOSIO_AUTH_CONFIG_WEBFLOW.
  webflow: { toolkit: "webflow", scheme: "OAUTH2", managed: true },
  gtm: { toolkit: "googletagmanager", scheme: "OAUTH2", managed: false },
};
export const viaComposio = (r: Route): r is keyof typeof INSTALL_TOOLS =>
  r in INSTALL_TOOLS;

export async function composio<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${composioBase()}${path}`, {
    ...init,
    headers: composioHeaders(),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => null)) as T & {
    error?: { message?: string };
  };
  if (!res.ok)
    throw new UserError(
      res.status === 401
        ? "Composio rejected the server's key."
        : `Composio: ${body?.error?.message ?? res.status}`.slice(0, 200),
    );
  return body;
}

/**
 * The workspace's working sign-in for a tool, or null: the one saved when it came back to the browser that started it
 * (keepAccount), never another that Composio lists for the workspace.
 */
export async function accountFor(
  db: Db,
  r: keyof typeof INSTALL_TOOLS,
  ws: string,
): Promise<string | null> {
  if (!composioKey()) return null;
  const saved = await savedAccount(db, r, ws);
  if (!saved) return null;
  const q = new URLSearchParams({
    user_ids: ws,
    toolkit_slugs: INSTALL_TOOLS[r].toolkit,
    statuses: "ACTIVE",
    limit: "200",
  });
  const d = await composio<{ items?: { id: string; status?: string }[] }>(
    `/api/v3.1/connected_accounts?${q}`,
  );
  return d.items?.some((a) => a.id === saved && (!a.status || a.status === "ACTIVE")) ? saved : null;
}

async function savedAccount(
  db: Db,
  r: keyof typeof INSTALL_TOOLS,
  ws: string,
): Promise<string | null> {
  const { data, error } = await db
    .from("install_accounts")
    .select("account")
    .eq("workspace_id", ws)
    .eq("tool", r)
    .maybeSingle();
  if (error) throw dbError(error);
  return (data as { account: string } | null)?.account ?? null;
}

/** Saves the sign-in that just came back, once Composio says it's this workspace's, for this tool, and working. */
export async function keepAccount(
  db: Db,
  r: keyof typeof INSTALL_TOOLS,
  ws: string,
  user: string,
  id: string,
): Promise<void> {
  const account = (await activeAccount(INSTALL_TOOLS[r], ws, id)).id;
  const old = await savedAccount(db, r, ws);
  const { error } = await db.from("install_accounts").upsert({
    workspace_id: ws,
    tool: r,
    account,
    connected_by: user,
    updated_at: new Date().toISOString(),
  });
  if (error) throw dbError(error);
  if (old && old !== account) await dropAccount(old);
}
