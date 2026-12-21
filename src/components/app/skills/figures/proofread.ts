// Proofread: a rack of nine letter tiles, each with the dot of its points, and one of them sits crooked: turned, out of
// line and up off the rack, the typo. The pointer scrubs along the row: the tile under it lifts and its neighbours lift
// less, a beat behind. Passing over the crooked tile snaps it straight into line, and it stays put until the pointer
// leaves the figure. At rest the crooked tile is the bright mark. The slider is how high a tile lifts.

import {
  Cam,
  clamp,
  facing,
  fit,
  prism,
  proj,
  rings,
  rrect,
  type Ring,
  type Vec2,
  type Vec3,
} from "../../../../lib/hairline/iso.ts";
import {
  tdone,
  tset,
  tval,
  tween,
  type Tween,
} from "../../../../lib/hairline/motion.ts";
import { inset, slab } from "../../../../lib/hairline/slab.ts";
import {
  disposer,
  flatDot,
  mk,
  place,
  pointer,
  put,
  register,
  solid,
  type Solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// The rack and its tiles, in world units: x along the row, y toward you, z up.
const N = 9,
  TS = 12,
  GAP = 3.4,
  TX = 9,
  TY0 = 10,
  TH = 4,
  RH = 3;
const W = TX * 2 + N * TS + (N - 1) * GAP,
  D = 30,
  LIP = 5,
  LH = 9;
/** The typo: which tile, how far it is turned (radians), pushed toward you and lifted off the rack. */
const TYPO = 5,
  TURN = 0.32,
  OUT = 4,
  UP = 2.6;
/** Each tile's height at rest (small, uneven: a word set by hand), and its share of the lift by distance. */
const REST = [0.3, 0, 0.7, 0.2, 0, 0, 0.5, 0, 0.4],
  FALL = [1, 0.48, 0.18, 0.06],
  STEP = 40,
  MAXL = 14,
  BAND = 70;

const x0 = (i: number) => TX + i * (TS + GAP);
function camera() {
  const C = Cam(45, 0.5, 2.36);
  const pts: Vec3[] = [
    [0, 0, 0],
    [W, 0, 0],
    [0, D, 0],
    [W, D, 0],
    [0, 0, LH],
    [W, 0, LH],
  ];
  for (let i = 0; i < N; i++)
    pts.push([x0(i), TY0, RH + TH + MAXL], [x0(i) + TS, TY0, RH + TH + MAXL]);
  fit(C, pts, 200, 160);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  const at = (i: number) =>
    P(x0(i) + TS / 2, TY0 + TS / 2, RH + TH).map(Math.round) as Vec2;
  return { tiles: Array.from({ length: N }, (_, i) => at(i)) };
})();

/** A ring turned by a about (cx, cy), normals with it. */
const turn = (ring: Ring, cx: number, cy: number, a: number): Ring => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return ring.map((q) => ({
    u: cx + (q.u - cx) * c - (q.v - cy) * s,
    v: cy + (q.u - cx) * s + (q.v - cy) * c,
    nu: q.nu * c - q.nv * s,
    nv: q.nu * s + q.nv * c,
  }));
};

type Tile = { el: Solid; dot: SVGEllipseElement; lift: Tween; drawn: string };

export const figure: SkillFigure = {
  label:
    "A rack of nine letter tiles, one crooked. Scrubbing the row lifts them and sets the crooked one straight.",
  range: [5, 9, MAXL],
  tour: [AT.tiles[1]!, AT.tiles[TYPO]!, AT.tiles[8]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let lift = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // The rack: a base, then the lip along its back that the tiles stand against.
    const [ro, ri] = rings(0, 0, W, D, 5, 1.6);
    put(solid(g), slab(P, front, ro, ri, 0, RH));
    const [lo, li] = rings(2, 2, W - 2, 2 + LIP, 2.2, 1);
    put(solid(g), prism(P, front, lo, li, RH, LH));

    // Tiles, far to near: each a block with a lip on its face and the dot of its points by its right edge.
    const tiles: Tile[] = Array.from({ length: N }, (_, i) => {
      const el = solid(g);
      return {
        el,
        dot: flatDot(g, C, 0.9, "dot m"),
        lift: tween(REST[i]!),
        drawn: "",
      };
    });
    const fix = tween(0);

    function draw(now: number) {
      const f = tval(fix, now);
      tiles.forEach((t, i) => {
        const z = RH + tval(t.lift, now),
          k = i === TYPO ? 1 - f : 0;
        const key = `${z} ${k}`;
        if (key === t.drawn) return;
        t.drawn = key;
        const cx = x0(i) + TS / 2,
          cy = TY0 + TS / 2 + OUT * k,
          a = TURN * k,
          zb = z + UP * k;
        const ring = turn(
          rrect(cx - TS / 2, cy - TS / 2, cx + TS / 2, cy + TS / 2, 2.6, 6),
          cx,
          cy,
          a,
        );
        put(t.el, slab(P, front, ring, inset(C, ring, 1.3), zb, zb + TH));
        const c = Math.cos(a),
          s = Math.sin(a),
          du = TS / 2 - 2.6,
          dv = 0.6;
        place(t.dot, P(cx + du * c - dv * s, cy + du * s + dv * c, zb + TH));
      });
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !tiles.every((t) => tdone(t.lift, now)) || !tdone(fix, now);
    });
    bag.add(loop.unregister);

    // Hit: the tile whose resting centre is nearest the pointer along the row, never where a lifted tile is drawn.
    function hit([sx, sy]: Vec2) {
      let a = -1,
        best = 1e9;
      AT.tiles.forEach((q, i) => {
        const d = Math.abs(sx - q[0]);
        if (d < best) {
          best = d;
          a = i;
        }
      });
      const q = AT.tiles[a]!;
      return Math.abs(sy - q[1]) < BAND ? a : -1;
    }
    let act = -2,
      fixed = false,
      on = false;
    function choose(a: number, here: boolean) {
      const now = performance.now();
      on = here;
      // passing over the typo, even in one jump, sets it straight; only leaving the figure undoes it
      if (
        a >= 0 &&
        act >= 0 &&
        Math.min(a, act) <= TYPO &&
        TYPO <= Math.max(a, act)
      )
        fixed = true;
      if (a === TYPO) fixed = true;
      if (!here) fixed = false;
      tset(fix, fixed ? 1 : 0, now, fixed ? 0 : 200);
      if (a === act && here) return;
      act = a;
      tiles.forEach((t, i) => {
        const d = a >= 0 ? Math.abs(i - a) : 0;
        const to =
          a >= 0
            ? clamp(REST[i]! * 0.4 + lift * FALL[Math.min(d, 3)]!, 0, MAXL)
            : REST[i]!;
        tset(t.lift, to, now, a >= 0 ? d * STEP : 0);
        t.el.sil.classList.toggle("hi", a >= 0 ? i === a : i === TYPO);
      });
      read.textContent = !here
        ? "rest"
        : a < 0
          ? fixed
            ? "fixed"
            : "rest"
          : a === TYPO
            ? "fixed"
            : `tile ${a + 1}`;
      loop.wake();
    }
    choose(-1, false);

    bag.add(
      pointer(stage, {
        move: (p) => choose(hit(p), true),
        leave: () => choose(-1, false),
      }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        lift = v;
        const a = act;
        act = -2;
        choose(a, on);
      },
      destroy: bag.dispose,
    };
  },
};
