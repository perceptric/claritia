// Times the way a team says them: "9am" is 9am where they are. Tia and the tools read a time with no offset in the
// team's zone (Settings › Sending), and say every time back in it, with the zone's name.

import type { SupabaseClient } from "@supabase/supabase-js";
import { at } from "./time.ts";
import { zoneOf } from "./workflows/times.ts";

/** The team's time zone; UTC until an owner sets one. */
export async function teamZone(sb: SupabaseClient, ws: string): Promise<string> {
  const { data } = await sb.from("send_settings").select("timezone").eq("workspace_id", ws).maybeSingle();
  return zoneOf((data as { timezone?: string } | null)?.timezone ?? null);
}

/** What tools call the time something goes out. */
const TIMES = new Set(["send_at", "publish_at", "goes_out"]);
/** A date, or a date and time, with no offset. */
const BARE = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?)?$/;

/** A time with no offset, read in `tz`. Anything else comes back as it is. */
export const instant = (v: string, tz: string) => {
  const [, day, time] = BARE.exec(v.trim()) ?? [];
  if (!day || Number.isNaN(Date.parse(`${day}T${time ?? "00:00"}Z`))) return v;
  return new Date(at(day, time ?? "00:00", tz)).toISOString();
};

/** A tool's arguments with every time that has no offset read in `tz`. */
export function timesIn(args: Record<string, unknown>, tz: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).map(([k, v]) => [k, TIMES.has(k) && typeof v === "string" ? instant(v, tz) : v]));
}

/** "Tue, Jan 5, 2027, 9:00 AM PST" */
export const sayTime = (iso: string, tz: string) =>
  new Date(iso).toLocaleString("en-US", { timeZone: tz, weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
