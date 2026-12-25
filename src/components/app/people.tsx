"use client";

// Shared parts: teammates with their names and photos, and the time now moving each minute.

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { User } from "../Icons";
import { must, useQuery } from "./ui";
import { workspacePeople } from "./shared";

/** How long the people list is kept. */
const PEOPLE_STALE_MS = 60_000;
/** useNow moves once a minute. */
const MINUTE_MS = 60_000;

export type Person = { id: string; email: string; role: "owner" | "member"; name: string; photo: string | null };

/** Teammates, with the name and photo they set on their profile (booking_profiles, kept from Scheduling). */
export function usePeople(sb: SupabaseClient, ws: string) {
  return useQuery(`people:${ws}`, async () => {
    const [people, profiles] = await Promise.all([workspacePeople(sb, ws), sb.from("booking_profiles").select("user_id, name, photo_url").eq("workspace_id", ws)]);
    const prof = new Map(((must(profiles) ?? []) as { user_id: string; name: string; photo_url: string | null }[]).map((p) => [p.user_id, p]));
    const list = people.map((p): Person => {
      const b = prof.get(p.id);
      // The name before the @ when no profile name is set.
      return { ...p, name: b?.name || p.email.replace(/@.*/, ""), photo: b?.photo_url ?? null };
    });
    return { list, byId: new Map(list.map((p) => [p.id, p])) };
  }, { staleMs: PEOPLE_STALE_MS });
}

/** The photo of the account someone signs in with, if it has one. */
export const photoOf = (user: { user_metadata?: Record<string, unknown> }) => {
  const p = user.user_metadata?.avatar_url ?? user.user_metadata?.picture;
  return typeof p === "string" && p.startsWith("https://") ? p : null;
};

/** The share of the circle the plain figure takes. */
const FIGURE = 0.62;
/** A teammate's own photo, or a plain figure when they have none or it doesn't load. Never initials. */
export function PersonAvatar({ photo, label = "Team member", size = 24 }: { photo?: string | null; label?: string; size?: number }) {
  const [broken, setBroken] = useState("");
  if (photo && broken !== photo)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo} alt={label} title={label} width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(photo)} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <span role="img" aria-label={label} title={label} className="grid shrink-0 place-content-center rounded-full bg-paper-deep text-muted" style={{ width: size, height: size }}>
      <User size={Math.round(size * FIGURE)} />
    </span>
  );
}

/** The time now, moving on each minute. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(t);
  }, []);
  return now;
}
