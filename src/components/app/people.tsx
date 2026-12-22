"use client";

// Shared parts: teammates with their names and photos, and the time now moving each minute.

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { Avatar, must, useQuery } from "./ui";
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

/** A person's photo, or their initials. */
export function PersonAvatar({ person, label, size = 24 }: { person?: Person | null; label?: string; size?: number }) {
  if (person?.photo)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={person.photo} alt="" width={size} height={size} loading="lazy" decoding="async" className="shrink-0 rounded-full object-cover ring-2 ring-paper" style={{ width: size, height: size }} />;
  return <Avatar label={person?.name || person?.email || label || "?"} size={size} />;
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
