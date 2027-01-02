// The step cache for marketing AI calls (CLAUDE.md, docs/marketing-platform.md Part 2 rule 6). An AI step is keyed by
// a hash of everything it reads; the same inputs replay the saved answer and never call the model. Every call, cached
// or not, is logged in ai_calls with its tokens and cost, so the bill can be checked against the plan.

import { createHash } from "node:crypto";
import { call, type Rpc } from "../jobs.ts";
import { creditCost } from "../plans.ts";
import { modelCredits } from "./chatModel.ts";
import { isMissingFunction, rpcOr } from "../rpcCompat.ts";
import { UserError, dbError } from "../errors.ts";

/** The month's AI credits are used up (docs/pricing.md). Routes show its message as it is. */
export class OutOfCredits extends UserError {
  status = 402;
  /** `short`: the step needs more than one, so a few may be left. */
  constructor(short = false) {
    super(short ? "There aren't enough AI credits left for this. Select Haiku, or choose a plan in Settings › Billing for more." : "Your AI credits are used up. Choose a plan in Settings › Billing for more.");
    this.name = "OutOfCredits";
  }
}

/**
 * Take a step's AI credits before the model is called. A step that costs nothing, or a database without the plans
 * migration (120) yet, goes ahead. Any other failure to read the count refuses, so no unpaid call slips through.
 */
async function takeCredits(rpc: Rpc, ws: string, n: number, short: boolean): Promise<void> {
  if (n <= 0) return;
  const { data, error } = await rpc("ai_credit_take", { p_ws: ws, p_n: n });
  if (error) {
    if (isMissingFunction(error.message, "ai_credit_take")) return;
    throw new Error(`ai_credit_take: ${error.message}`);
  }
  if (data !== true) throw new OutOfCredits(short);
}

export type Usage = { input: number; output: number; cache_read: number; cache_write: number; searches?: number };

// Per million tokens (docs/marketing-platform.md Part 11). Cache reads at a tenth of input, writes at 1.25 times
// (check against the price page when the plans change). Web search $10 per 1,000 (check).
const PRICES: Record<string, { in: number; out: number }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-opus-5-5": { in: 4, out: 20 },
};

export function costOf(model: string, u: Usage): number {
  const p = PRICES[model] ?? PRICES["claude-sonnet-5-5"];
  return (u.input * p.in + u.cache_read * p.in * 0.1 + u.cache_write * p.in * 1.25 + u.output * p.out) / 1_000_000 + (u.searches ?? 0) * 0.01;
}

/** Usage from an Anthropic response's usage block. */
export function usageOf(u: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | null | undefined): Usage {
  return { input: u?.input_tokens ?? 0, output: u?.output_tokens ?? 0, cache_read: u?.cache_read_input_tokens ?? 0, cache_write: u?.cache_creation_input_tokens ?? 0 };
}

export const addUsage = (a: Usage, b: Usage): Usage => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cache_read: a.cache_read + b.cache_read,
  cache_write: a.cache_write + b.cache_write,
  searches: (a.searches ?? 0) + (b.searches ?? 0),
});

/** A stable key for any JSON-able inputs: object keys are sorted, so the same data always hashes the same. */
export function hashKey(...parts: unknown[]): string {
  const stable = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])])) : v;
  return createHash("sha256").update(JSON.stringify(parts.map(stable))).digest("hex");
}

/**
 * Run an AI step through the cache. `run` calls the model and returns what to keep; it only runs on a miss. A step
 * whose answer shouldn't be reused (it failed or asked a question back) returns `keep: false`. `picked`: the model, for
 * a step where the person picks it, which then uses that model's credits.
 */
export async function cachedStep<T>(
  rpc: Rpc,
  ws: string,
  kind: string,
  key: string,
  run: () => Promise<{ result: T; model: string; usage: Usage; keep?: boolean }>,
  picked?: string,
): Promise<{ result: T; cached: boolean; usage: Usage; cost: number }> {
  // A hit is read and logged in one call (ai_cache_hit, 088); before that migration, the read then the log.
  const got = await rpcOr<T | null>(rpc, "ai_cache_hit", { p_ws: ws, p_kind: kind, p_key: key }, async () => {
    const r = await rpc("ai_cache_get", { p_ws: ws, p_kind: kind, p_key: key });
    if (!r.error && r.data !== null && r.data !== undefined) await call(rpc, "ai_call_log", { p_ws: ws, p_kind: kind, p_model: "cache", p_usage: {}, p_cost: 0, p_cached: true }).catch(() => undefined);
    return { data: r.data as T | null, error: r.error };
  }, { anyError: true });
  if (got.error) throw new Error(`ai_cache_get: ${got.error.message}`);
  const hit = got.data;
  if (hit !== null && hit !== undefined) return { result: hit, cached: true, usage: { input: 0, output: 0, cache_read: 0, cache_write: 0 }, cost: 0 };
  const times = picked ? modelCredits(picked) : 1;
  const credits = creditCost(kind) * times;
  await takeCredits(rpc, ws, credits, times > 1);
  let r: Awaited<ReturnType<typeof run>>;
  try {
    r = await run();
  } catch (e) {
    // The model never answered: the credits go back.
    if (credits > 0) await Promise.resolve(rpc("ai_credit_give", { p_ws: ws, p_n: credits })).catch(() => undefined);
    throw e;
  }
  const cost = costOf(r.model, r.usage);
  const keep = r.keep !== false;
  // The log and the answer kept, in one call (ai_cache_store, 088). Only keeping the answer may fail the step.
  const stored = await rpcOr<null>(
    rpc,
    "ai_cache_store",
    { p_ws: ws, p_kind: kind, p_key: key, p_output: keep ? r.result : null, p_model: r.model, p_usage: r.usage, p_cost: cost, p_keep: keep },
    async () => {
      await call(rpc, "ai_call_log", { p_ws: ws, p_kind: kind, p_model: r.model, p_usage: r.usage, p_cost: cost, p_cached: false }).catch(() => undefined);
      if (!keep) return { data: null, error: null };
      const put = await rpc("ai_cache_put", { p_ws: ws, p_kind: kind, p_key: key, p_output: r.result, p_model: r.model, p_in: r.usage.input, p_out: r.usage.output });
      return { data: null, error: put.error ? { message: `ai_cache_put: ${put.error.message}` } : null };
    },
    { anyError: true },
  );
  if (stored.error) throw dbError(stored.error);
  return { result: r.result, cached: false, usage: r.usage, cost };
}
