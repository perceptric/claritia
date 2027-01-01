import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApiCaller } from "../apiAuth.ts";
import { dbError } from "../errors.ts";
import { ToolError } from "../mcpProtocol.ts";
import { wall } from "../time.ts";
import { isUuid } from "../uuid.ts";

// What Tia's people and records tools share (docs/tia-data-plan.md): the signed-in person's own connection, finding a
// record by its name or id, and rows in words.

/** The signed-in person's connection, which row security keeps to what they can open. */
export function own(ctx: ApiCaller): { sb: SupabaseClient; role: string } {
  if (!ctx.person) throw new ToolError("This needs someone signed in. Ask the person to do it in the app.");
  return ctx.person;
}

export async function must<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await q;
  if (error) throw dbError(error as Parameters<typeof dbError>[0]);
  return data as T;
}

export const text = (v: unknown, max = 200) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
/** Names or ids, each once. */
export const names = (v: unknown, max: number): string[] => [...new Set((Array.isArray(v) ? v : [v]).map((x) => text(x)).filter(Boolean))].slice(0, max);
/** A pattern that matches the words as they are. */
export const like = (s: string) => s.replace(/[%_\\]/g, "\\$&");

export type Named = { id: string; name: string };
/** One record by its exact name or id, as the signed-in person sees it. */
export async function byName<T extends Named>(ctx: ApiCaller, table: string, ref: string, what: string, more = ""): Promise<T> {
  const q = own(ctx).sb.from(table).select(`id, name${more}`).eq("workspace_id", ctx.workspaceId);
  const rows = (await must<T[] | null>(isUuid(ref) ? q.eq("id", ref) : q.ilike("name", like(ref)))) ?? [];
  if (!rows.length) throw new ToolError(`No ${what} called ${ref}. Look it up with look_up first.`);
  if (rows.length > 1) throw new ToolError(`More than one ${what} is called ${ref}. Pass its id: ${rows.map((r) => r.id).join(", ")}.`);
  return rows[0]!;
}

const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const CELL = 600;
const two = (n: number) => String(n).padStart(2, "0");
const clock = (ms: number, zone: string) => {
  const w = wall(ms, zone);
  return `${w.y}-${two(w.m)}-${two(w.d)} ${two(w.h)}:${two(w.min)}`;
};
/** A value as Tia reads it: times in the team's zone, long ones cut with a word that they were. */
export function say(v: unknown, zone: string): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "string" && STAMP.test(v) && !Number.isNaN(Date.parse(v))) return clock(Date.parse(v), zone);
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > CELL ? `${s.slice(0, CELL)}… (${s.length.toLocaleString("en-US")} characters in all)` : s;
}
/** "name: Ana; title: Chef", without what's empty. */
export const row = (r: Record<string, unknown>, zone: string) =>
  Object.entries(r)
    .map(([k, v]) => [k, say(v, zone)] as const)
    .filter(([, v]) => v && v !== "{}" && v !== "[]")
    .map(([k, v]) => `${k}: ${v}`)
    .join("; ");

/** The most one answer holds, under what the chat keeps of it (MAX_RESULT in agent.ts). */
const PAGE = 7000;
/** Whole lines that fit in one answer, and how many. */
export function fit(lines: string[]): { shown: string; n: number } {
  let size = 0;
  let n = 0;
  while (n < lines.length && (n === 0 || size + lines[n]!.length < PAGE)) size += lines[n++]!.length + 1;
  return { shown: lines.slice(0, n).join("\n"), n };
}
