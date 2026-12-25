"use client";

import { useEffect, useRef } from "react";
import { CALENDAR_CSS, drawCalendars } from "@/lib/studio/calendar";

/** How long after a booking that couldn't be kept it's sent again. */
const TRIES_MS = [0, 3000, 12_000];

/** The team's calendar, with the reader's name and email filled in. It tells us once, when a time is booked. */
export function MeetingCalendar({ token, url, first, last, email }: { token: string; url: string; first: string; last: string; email: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!box.current) return;
    drawCalendars(box.current, { first, last, email }, false, () => {
      void (async () => {
        for (const wait of TRIES_MS) {
          if (wait) await new Promise((r) => setTimeout(r, wait));
          const res = await fetch(`/api/meeting/${encodeURIComponent(token)}`, { method: "POST", keepalive: true }).catch(() => null);
          if (res && (res.ok || res.status === 404)) return;
        }
      })();
    });
  }, [token, url, first, last, email]);
  return (
    <div ref={box}>
      <style>{CALENDAR_CSS}</style>
      <div data-cl-calendar={url} className="overflow-hidden rounded-xl bg-white" suppressHydrationWarning />
    </div>
  );
}
