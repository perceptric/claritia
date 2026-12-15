// The throbber: the six time slots of Claritia's mark (src/components/Logo.tsx), drawn in ink, with the booked slot
// stepping from one slot to the next while something loads. `.slot-step` in globals.css runs it; under reduced motion
// it stands still with the logo's booked slot filled.

/** The mark's slots (Logo.tsx SLOTS): two columns, three rows, read left then right, top to bottom. */
const LEFT = 9;
const RIGHT = 26;
const ROWS = [10, 20.5, 31];
const SLOTS: [number, number][] = ROWS.flatMap((y) => [[LEFT, y], [RIGHT, y]] as [number, number][]);
const SLOT_W = 13;
const SLOT_H = 7;
const SLOT_R = 3.5;
/** The box around the six slots, with a 1px edge so the rounded ends aren't cut. */
const VIEW_W = 32;
const VIEW_H = 30;
const VIEW = `${LEFT - 1} ${ROWS[0] - 1} ${VIEW_W} ${VIEW_H}`;
/** Seconds between one slot and the next; `.slot-step` runs 1.8s, so all six take one turn. */
const STEP_S = 0.3;
/** The logo's booked slot (Logo.tsx BOOKED), the one that stays filled under reduced motion. */
const BOOKED_INDEX = 3;
const DEFAULT_SIZE = 22;

export function Throbber({ size = DEFAULT_SIZE, label = "Loading", className = "" }: { size?: number; label?: string; className?: string }) {
  return (
    <span role="status" aria-label={label} className={`inline-flex text-ink ${className}`}>
      <svg width={size} height={(size * VIEW_H) / VIEW_W} viewBox={VIEW} aria-hidden="true">
        {SLOTS.map(([x, y], i) => (
          <rect key={`${x},${y}`} x={x} y={y} width={SLOT_W} height={SLOT_H} rx={SLOT_R} fill="currentColor" className={`slot-step${i === BOOKED_INDEX ? " slot-booked" : ""}`} style={{ animationDelay: `${i * STEP_S}s` }} />
        ))}
      </svg>
    </span>
  );
}
