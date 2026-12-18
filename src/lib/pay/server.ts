import "server-only";
import type { Rpc } from "../jobs.ts";
import { unseal } from "../seal.ts";
import type { Creds } from "../sources/types.ts";
import { allFields, type Form } from "../forms/schema.ts";
import { settleForm } from "./flow.ts";
import { isPayProvider, payClient, type PayClient, type PayProvider } from "./providers.ts";

// PayPal and Square on the server (docs/integrations-plan.md, Next step 12): the workspace's own keys, read from its
// connection in Settings › Integrations, and the checks the routes run.

/** The workspace's keys for a provider, or null when it isn't connected. */
export async function keysFor(rpc: Rpc, ws: string, provider: PayProvider): Promise<Record<string, string> | null> {
  const { data: id } = await rpc("workspace_source", { p_ws: ws, p_kind: provider });
  if (typeof id !== "string") return null;
  const { data } = await rpc("source_load", { p_id: id });
  const sealed = (data as { sealed?: string | null } | null)?.sealed;
  if (!sealed) return null;
  try {
    const c = JSON.parse(unseal(sealed)) as Creds;
    return c.type === "key" ? c.values : null;
  } catch {
    return null;
  }
}

export async function clientFor(rpc: Rpc, ws: string, provider: PayProvider, fetcher?: typeof fetch): Promise<PayClient | null> {
  const keys = await keysFor(rpc, ws, provider);
  return keys ? payClient(provider, keys, { fetcher }) : null;
}

/** Who takes a form's payment: PayPal or Square when its payment block says so, else Stripe (null). */
export const formProvider = (form: Form): PayProvider | null => {
  const p = allFields(form).find((f) => f.type === "payment")?.pay?.provider;
  return isPayProvider(p) ? p : null;
};

/** Settle what a return or a webhook is about, read back from the provider. Meetings were removed: their refs are left alone. */
export async function settle(rpc: Rpc, client: PayClient, ref: { kind: "form" | "meeting"; id: string }) {
  return ref.kind === "form" ? settleForm(rpc, client, ref.id) : "none";
}
