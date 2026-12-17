import { useId } from "react";
import { usePageLook } from "./Hue";

// The drawing on an empty screen, from Omniscient (its src/components/Drawing.tsx, docs/redesign-plan.md): a tile seen
// from above at an angle, sitting on a soft plate, with the tool's sign drawn on its top. Black lines, white top,
// dotted gray sides. Each sign is drawn flat on a 24-unit square and laid onto the tile with one isometric transform,
// so every drawing shares the same angle and line weight. A `mini` sign adds a small second tile on the same plate.

export type DrawingKind =
  | "audience"
  | "people"
  | "campaigns"
  | "dashboards"
  | "workflow"
  | "forms"
  | "meetings"
  | "links"
  | "pages"
  | "ads"
  | "chat"
  | "nomatch"
  | "clock"
  | "check"
  | "target"
  | "records"
  | "apps"
  | "settings"
  | "social"
  | "calendar"
  | "posts"
  | "inbox"
  | "write";

const SIGNS: Record<DrawingKind, React.ReactNode> = {
  audience: (
    <>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M2.5 20.5c.8-3.6 3.4-5.8 6.5-5.8s5.7 2.2 6.5 5.8" />
      <circle cx="17" cy="6.5" r="2.8" />
      <path d="M17.5 12.3c2.3.4 3.7 2.2 4.2 4.7" />
    </>
  ),
  people: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1-4 4.2-6.5 8-6.5s7 2.5 8 6.5" />
    </>
  ),
  campaigns: <path d="m3 11 18-8-6 18-3-7.5zM12 13.5 21 3" />,
  dashboards: (
    <>
      <path d="M3 3v18h18" />
      <path d="M7 16v-4M11.5 16V8M16 16v-6M20.5 16V5" />
    </>
  ),
  workflow: (
    <>
      <rect x="8" y="2.5" width="8" height="5.5" rx="1.3" />
      <rect x="2.5" y="16" width="8" height="5.5" rx="1.3" />
      <rect x="13.5" y="16" width="8" height="5.5" rx="1.3" />
      <path d="M12 8v4M6.5 16v-4h11v4" />
    </>
  ),
  forms: (
    <>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M15 3v4h4M9 11h7M9 14h7M9 17h4" />
    </>
  ),
  meetings: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4M8 14h3M8 17h6" />
    </>
  ),
  links: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  pages: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M10 9v11" />
    </>
  ),
  ads: (
    <>
      <path d="M3 10v4h4l7 4V6l-7 4z" />
      <path d="M17.5 9a4.5 4.5 0 0 1 0 6" />
    </>
  ),
  chat: (
    <>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </>
  ),
  nomatch: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8 12.5 2.8 2.8L16.5 9.5" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12 18.5 5.5" />
    </>
  ),
  records: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M3 14h18M9 4v16" />
    </>
  ),
  apps: (
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </>
  ),
  social: (
    <>
      <circle cx="18" cy="5.5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="18.5" r="3" />
      <path d="m8.7 10.6 6.6-3.7M8.7 13.4l6.6 3.7" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
      <rect x="12" y="13" width="6" height="5" rx="1" />
    </>
  ),
  posts: (
    <>
      <rect x="3" y="3" width="18" height="8" rx="1.5" />
      <circle cx="7" cy="7" r="1.8" />
      <path d="M11 6h7M11 8.5h4" />
      <rect x="3" y="13" width="18" height="8" rx="1.5" />
      <circle cx="7" cy="17" r="1.8" />
      <path d="M11 16h7M11 18.5h4" />
    </>
  ),
  inbox: (
    <>
      <path d="M3 13 5.5 5h13L21 13v6H3z" />
      <path d="M3 13h5l1.5 2.5h5L16 13h5" />
    </>
  ),
  write: (
    <>
      <path d="M4 20.5h7" />
      <path d="m15.5 4 4.5 4.5L9.5 19l-5.5 1.5L5.5 15z" />
      <path d="m13.5 6 4.5 4.5" />
    </>
  ),
};

// Flat (x, y) on the tile to the screen: 30° isometric.
const C = 0.866;
const HALF = 0.5;
/** A sign is drawn on a 24-unit square; its middle is 12 units in. */
const SIGN_MID = 12;
const iso = (x: number, y: number, z = 0): [number, number] => [(x - y) * C, (x + y) * HALF - z];
const pts = (list: [number, number][]) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

const DEFAULT_SIZE = 220;
const TILE = { half: 40, thick: 12, scale: 2.7 };
const MINI = { x: 60, y: 18, half: 17, thick: 7, scale: 1.1 };
/** How far the plate reaches past the big tile on each side. */
const PLATE_MARGIN = 22;
/** The plate (x0, y0, x1, y1) and view box when a small tile sits beside the big one. */
const PLATE_WITH_MINI = [-62, -62, 99, 57] as const;
const VIEW_WITH_MINI = [-108, -66, 252, 148] as const;
const VIEW_ALONE = [-110, -62, 220, 150] as const;

/** One tile at (ox, oy) on the ground: its two dotted sides, its white top and its sign. */
function Tile({ ox, oy, h, t, k, dots, ink, children }: { ox: number; oy: number; h: number; t: number; k: number; dots: string; ink: string; children: React.ReactNode }) {
  const P = (x: number, y: number, z = 0) => iso(ox + x, oy + y, z);
  const top = [P(-h, -h, t), P(h, -h, t), P(h, h, t), P(-h, h, t)];
  const left = [P(-h, h, t), P(h, h, t), P(h, h), P(-h, h)];
  const right = [P(h, -h, t), P(h, h, t), P(h, h), P(h, -h)];
  const sign = `matrix(${C * k} ${HALF * k} ${-C * k} ${HALF * k} ${P(-SIGN_MID * k, -SIGN_MID * k, t).join(" ")})`;
  return (
    <>
      <g stroke="var(--color-text)" strokeWidth="1.5" strokeLinejoin="round">
        <polygon points={pts(left)} fill="var(--color-chip)" />
        <polygon points={pts(left)} fill={`url(#${dots})`} />
        <polygon points={pts(right)} fill="var(--color-paper-deep)" />
        <polygon points={pts(right)} fill={`url(#${dots})`} />
        <polygon points={pts(top)} fill="var(--color-card)" />
      </g>
      <g transform={sign} stroke={ink} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" className="[&_*]:[vector-effect:non-scaling-stroke]">
        {children}
      </g>
    </>
  );
}

export function Drawing({ kind, mini, size = DEFAULT_SIZE }: { kind: DrawingKind; mini?: DrawingKind; size?: number }) {
  // useId gives ":r1:"; the colons go so the id works inside url(#...). Matches ":", leaves "r1".
  // https://regex101.com/?regex=%3A&testString=%3Ar1%3A&flags=g
  const dots = `dots-${useId().replace(/:/g, "")}`;
  // The page's section hue (docs/brand.md): the plate in its wash and the signs drawn in it.
  const hue = usePageLook()?.hue;
  const tinted = hue && hue !== "gray";
  const plate = tinted ? `var(--color-${hue}-wash)` : "var(--color-paper-deep)";
  const ink = tinted ? `var(--color-${hue})` : "var(--color-text)";
  const h = TILE.half;
  const [x0, y0, x1, y1] = mini ? PLATE_WITH_MINI : [-h - PLATE_MARGIN, -h - PLATE_MARGIN, h + PLATE_MARGIN, h + PLATE_MARGIN];
  const [vx, vy, vw, vh] = mini ? VIEW_WITH_MINI : VIEW_ALONE;
  return (
    <svg data-drawing={kind} width={size} height={(size * vh) / vw} viewBox={`${vx} ${vy} ${vw} ${vh}`} fill="none" aria-hidden="true" className="max-w-full shrink-0">
      <defs>
        <pattern id={dots} width="3" height="3" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="0.55" fill="var(--color-text)" opacity="0.45" />
        </pattern>
      </defs>
      <g transform={`matrix(${C} ${HALF} ${-C} ${HALF} 0 0)`}>
        <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx="22" fill={plate} stroke="var(--color-text)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </g>
      <Tile ox={0} oy={0} h={h} t={TILE.thick} k={TILE.scale} dots={dots} ink={ink}>
        {SIGNS[kind]}
      </Tile>
      {mini ? (
        <Tile ox={MINI.x} oy={MINI.y} h={MINI.half} t={MINI.thick} k={MINI.scale} dots={dots} ink={ink}>
          {SIGNS[mini]}
        </Tile>
      ) : null}
    </svg>
  );
}
