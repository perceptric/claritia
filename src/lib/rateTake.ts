import "server-only";
import { createHmac } from "node:crypto";
import { serviceClient } from "./serviceClient.ts";

// Limits counted in the database (take_rate, 168_auth_limits.sql), so they hold over hours and through a deploy.

export type Limit = { windowS: number; max: number };

/** A bucket name that never holds an address, phone or IP as it is. Keyed, so one can't be found by trying them all. */
const secret = () => (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
export const bucketOf = (kind: string, v: string) => `${kind}:${createHmac("sha256", secret()).update(v).digest("hex").slice(0, 32)}`;

// When the database can't be asked, this server counts on its own, so the limit still holds here.
const local = new Map<string, { start: number; n: number }>();
export function takeLocal(b: string, l: Limit, now = Date.now()): number {
  const start = Math.floor(now / 1000 / l.windowS) * l.windowS * 1000;
  const key = `${b}:${l.windowS}`;
  const hit = local.get(key);
  const n = hit && hit.start === start ? hit.n + 1 : 1;
  if (local.size > 5000) local.clear();
  local.set(key, { start, n });
  return n <= l.max ? 0 : Math.ceil((start + l.windowS * 1000 - now) / 1000);
}

/** Counts one; the seconds to wait when it's over the limit, else 0. */
export async function take(b: string, l: Limit): Promise<number> {
  const db = serviceClient();
  if (db) {
    for (let i = 0; i < 2; i++) {
      const { data, error } = await db.rpc("take_rate", { p_bucket: b, p_window_s: l.windowS, p_max: l.max }).abortSignal(AbortSignal.timeout(3000));
      if (!error) return Number(data) || 0;
      if (i === 1) console.error("limit:", error.message);
    }
  }
  return takeLocal(b, l);
}
