// Column widths for the table view: a column the person sized keeps its width, and the rest shrink together, down to a
// limit, so the whole row shows without scrolling sideways when it nearly fits.

const NARROWEST = 0.75;

export type FitColumn = { key: string; width: number };

/** Each column's width in `room` px. `saved` holds the widths a person set by hand. Room 0 (not measured yet) changes nothing. */
export function fitWidths(columns: FitColumn[], saved: Record<string, number>, room: number): Record<string, number> {
  const fixed = columns.filter((c) => saved[c.key] !== undefined);
  const free = columns.filter((c) => saved[c.key] === undefined);
  const wanted = free.reduce((n, c) => n + c.width, 0);
  const left = room - fixed.reduce((n, c) => n + saved[c.key]!, 0);
  const share = room > 0 && wanted > 0 ? Math.min(1, Math.max(NARROWEST, left / wanted)) : 1;
  return Object.fromEntries(columns.map((c) => [c.key, saved[c.key] ?? Math.floor(c.width * share)]));
}
