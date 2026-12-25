"use client";

// A new day and time for something on a calendar, inside its card: Move without dragging.

import { useState } from "react";
import { isoAhead } from "@/lib/social/shape";
import { Clock } from "../../Icons";
import { DatePick } from "../DatePick";
import { Select } from "../Select";
import { Button } from "../ui";
import { isoOf, localParts, TIMES } from "./parts";

export function MoveForm({ at, move, onDone, onCancel }: { at: string | null; move: (to: string) => Promise<boolean>; onDone: () => void; onCancel: () => void }) {
  const [day, setDay] = useState(localParts(at).day);
  const [time, setTime] = useState(localParts(at).time);
  const [busy, setBusy] = useState(false);
  const to = isoOf(day, time);
  const go = async () => {
    if (!to) return;
    setBusy(true);
    if (await move(to)) return onDone();
    setBusy(false);
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <DatePick label="Day" value={day} min={localParts(new Date().toISOString()).day} onChange={setDay} />
      <Select ariaLabel="Time" value={time} onChange={setTime} options={TIMES} down />
      <span className="basis-full" />
      <Button size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
      <Button size="sm" busy={busy} disabled={!isoAhead(to)} icon={<Clock size={13} />} onClick={() => void go()}>
        Move
      </Button>
    </div>
  );
}
