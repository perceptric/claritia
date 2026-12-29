// Social accounts, built in (docs/tia-campaigns-plan.md Part 6): Claritia embeds Capybaroar the way Morning Telos
// does, through Capybaroar's partner API. Claritia holds one partner key (CAPYBAROAR_PARTNER_KEY, made in Claritia's
// own Capybaroar workspace); each Claritia workspace gets a Capybaroar brand (external_id = the workspace id) and a
// brand key that sees only that brand. People connect LinkedIn, X and the rest from Campaigns › Accounts: the start
// sends them straight to the network's own sign-in and the network sends them back to Claritia. They never see
// Capybaroar or a key. Tia uses the brand key on Capybaroar's MCP like any key (suiteKey).

import type { SupabaseClient } from "@supabase/supabase-js";
import { suiteBase } from "../agent/suite.ts";
import { dbError, UserError } from "../errors.ts";
import { unseal } from "../seal.ts";

type Fetcher = typeof fetch;
import type { Channel, Network } from "./shape.ts";
export type { Channel, Network, PickOption } from "./shape.ts";
type Brand = { id: string; status: string; channels: Channel[] };

const TIMEOUT_MS = 20_000;
const HTTP_NO_CONTENT = 204;
const HTTP_NOT_FOUND = 404;
const NAME_MAX = 60;

/** The partner key, or "" when the server isn't set up for built-in social accounts. */
export const partnerKey = () => process.env.CAPYBAROAR_PARTNER_KEY?.trim() ?? "";
export const partnerOn = () => partnerKey().length > 0;

/** One partner API call. Capybaroar's errors ({ error: { message } }) come back as a UserError with its words and HTTP status. */
export async function partnerCall<T>(path: string, init: { method?: string; body?: unknown } = {}, o: { fetcher?: Fetcher; base?: string; key?: string } = {}): Promise<T> {
  const key = o.key ?? partnerKey();
  if (!key) throw new UserError("Social accounts aren't available on this server yet.");
  const res = await (o.fetcher ?? fetch)(`${o.base ?? suiteBase("capybaroar")}/api/partner${path}`, {
    method: init.method ?? "GET",
    headers: { authorization: `Bearer ${key}`, ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === HTTP_NO_CONTENT) return undefined as T;
  const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  if (!res.ok) throw Object.assign(new UserError(json?.error?.message || `The social service answered ${res.status}.`), { status: res.status });
  return json as T;
}

/** The brand Claritia made for this workspace, from the saved credentials, or null. */
export async function brandOf(db: SupabaseClient, ws: string): Promise<{ brandId: string; key: string } | null> {
  const { data, error } = await db.from("sources").select("id, status").eq("workspace_id", ws).eq("kind", "capybaroar").maybeSingle();
  if (error) throw dbError(error);
  const src = data as { id: string; status: string } | null;
  if (!src || src.status === "disconnected") return null;
  const sec = await db.from("source_secrets").select("sealed").eq("source_id", src.id).maybeSingle();
  if (sec.error) throw dbError(sec.error);
  const sealed = (sec.data as { sealed: string } | null)?.sealed;
  if (!sealed) return null;
  const v = (JSON.parse(unseal(sealed)) as { values?: Record<string, string> }).values ?? {};
  return v.brand_id && v.api_key ? { brandId: v.brand_id, key: v.api_key } : null;
}

/** A brand name Capybaroar takes: the workspace's name, trimmed to its 60 characters. */
export const brandName = (name: string) => name.trim().slice(0, NAME_MAX) || "Claritia workspace";

/**
 * The workspace's brand, made the first time: the brand (once per workspace, by external_id), then a brand key, saved
 * sealed like any app's key. `save` is connectSource, passed in so tests can run without it. A saved brand the social
 * service no longer has is made again.
 */
export async function ensureBrand(
  db: SupabaseClient,
  o: { ws: string; wsName: string; user: string; owner: boolean; save: (creds: { type: "key"; values: Record<string, string> }) => Promise<unknown>; call?: typeof partnerCall },
): Promise<{ brandId: string; key: string }> {
  const call = o.call ?? partnerCall;
  const had = await brandOf(db, o.ws);
  if (had && (await call<Brand>(`/brands/${had.brandId}`).catch(gone))) return had;
  // Saving the brand's key is an owner's to do (source_connect).
  if (!o.owner) throw new UserError("Ask a workspace owner to connect the first account.");
  const brand = await call<{ id: string }>("/brands", { method: "POST", body: { name: brandName(o.wsName), external_id: o.ws } });
  const made = await call<{ key: string }>(`/brands/${brand.id}/keys`, { method: "POST" });
  await o.save({ type: "key", values: { api_key: made.key, brand_id: brand.id } });
  return { brandId: brand.id, key: made.key };
}

/** The workspace's channels and the networks it can connect. No brand yet: no channels. */
export async function socialView(db: SupabaseClient, ws: string, call: typeof partnerCall = partnerCall): Promise<{ on: boolean; networks: Network[]; channels: Channel[] }> {
  if (!partnerOn()) return { on: false, networks: [], channels: [] };
  const b = await brandOf(db, ws);
  const [nets, brand] = await Promise.all([call<{ networks: Network[] }>("/networks"), b ? call<Brand>(`/brands/${b.brandId}`).catch(gone) : Promise.resolve(null)]);
  return { on: true, networks: nets.networks, channels: brand?.channels ?? [] };
}

/** A brand Capybaroar no longer has reads as no channels; anything else is a real error. */
function gone(e: unknown): null {
  if ((e as { status?: unknown } | null)?.status === HTTP_NOT_FOUND) return null;
  throw e;
}

