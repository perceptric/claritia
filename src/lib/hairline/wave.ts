// The loading picture: the six slots of Claritia's mark (src/components/Logo.tsx) as Hairline blocks, lifting one after
// another. After Arrowsterr's nine blocks. The drawing never changes, so its paths are worked out once here and
// globals.css (.throbber) moves them: there is no script to wait for, so it's on screen at once.

import { Cam, facing, fit, proj, type Vec3 } from "./iso.ts";
import { lid, slab } from "./slab.ts";

const COLS = 2;
const ROWS = 3;
/** A slot, about the mark's own shape, and the step to the next, closer than the mark's so it reads as one thing. */
const LONG = 31, WIDE = 17, STEP_X = 35, STEP_Y = 21, LIP = 2.8;
const TALL = 10;
/** How far a block lifts, in world units: the box leaves room for it. */
const LIFT = 14;
/** The box the picture is drawn in. */
export const WAVE_BOX = 100;
const EDGE = 2;

export type WaveBlock = {
  /** Its outline and the line round its lid. */
  sil: string;
  lip: string;
  /** Steps from the back corner: blocks as far lift together. */
  wave: number;
};

const FAR_X = (COLS - 1) * STEP_X + LONG;
const FAR_Y = (ROWS - 1) * STEP_Y + WIDE;
const C = Cam(45, 0.5, 1);
// Scaled so the grid fills the box's width, then centered with a block lifted at the back.
C.S = ((WAVE_BOX - EDGE * 2) * Math.SQRT2) / (FAR_X + FAR_Y);
fit(C, [[0, 0, TALL + LIFT], [FAR_X, 0, 0], [0, FAR_Y, 0], [FAR_X, FAR_Y, 0]] as Vec3[], WAVE_BOX / 2, WAVE_BOX / 2);

/** The blocks, back to front, so a nearer one covers the one behind. */
export const WAVE: WaveBlock[] = Array.from({ length: COLS * ROWS }, (_, i) => ({ col: i % COLS, row: Math.floor(i / COLS) }))
  .sort((a, b) => (a.col - b.col) * STEP_X + (a.row - b.row) * STEP_Y)
  .map(({ col, row }) => {
    const [x, y] = [col * STEP_X, row * STEP_Y];
    const [ring, lip] = lid(x, y, x + LONG, y + WIDE, WIDE / 2, LIP);
    const s = slab(proj(C), facing(C), ring, lip, 0, TALL);
    return { sil: s.sil, lip: s.crease, wave: col + row };
  });
