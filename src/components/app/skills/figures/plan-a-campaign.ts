// Plan a campaign: a desk calendar of four weeks, seven day tiles to a week, under a binding bar. The tile under the
// pointer rises and the pieces planned for that day stack up on it; the tiles round it rise a little, a beat behind by
// distance. At rest a few days hold one piece each and one day's stack of two is the bright mark. The slider is how
// high the picked day rises.

import {
  Cam,
  circ,
  facing,
  fit,
  proj,
  prism,
  rings,
  unproj,
  type Ring,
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
  pointer,
  put,
  register,
  solid,
  type Solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// World units: x across the week, y down the weeks, z up. The binding bar runs along the far edge.
const COLS = 7,
  ROWS = 4,
  T = 13,
  G = 3.2,
  M = 6.5,
  HD = 13,
  BT = 5;
const W = 2 * M + COLS * T + (COLS - 1) * G,
  D = HD + 2 * M + ROWS * T + (ROWS - 1) * G;
/** A tile's thickness (weekends lie thinner), a piece's, and the gap between stacked pieces. */
const TH = 2,
  TW = 1.1,
  PT = 2.6,
  PG = 1.5;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Pieces planned each day (two or three), and what shows at rest: a few days with one, one day with a stack of two. */
const PLAN = Array.from({ length: COLS * ROWS }, (_, i) =>
  (i * 5 + 2) % 3 === 0 ? 3 : 2,
);
const REST = new Map([
  [1, 1],
  [4, 1],
  [9, 1],
  [11, 2],
  [14, 1],
  [19, 1],
  [24, 1],
]);
const BRIGHT = 11,
  FALL = [1, 0.32, 0.1, 0],
  STEP = 40;
const MAXLIFT = 20;

const tx = (c: number) => M + c * (T + G);
const ty = (r: number) => HD + M + r * (T + G);
const thick = (c: number) => (c >= 5 ? TW : TH);

function camera() {
  const C = Cam(45, 0.5, 2.05);
  const top = MAXLIFT + TH + 3 * (PT + PG);
  const pts: Vec3[] = [
    [0, 0, -BT],
    [W, 0, -BT],
    [0, D, -BT],
    [W, D, -BT],
    [tx(0), ty(0), top],
    [tx(COLS - 1) + T, ty(0), top],
    [tx(0), ty(ROWS - 1) + T, top],
  ];
  fit(C, pts, 200, 160);
  return C;
}
const CAM = camera();
/** Each day tile's resting centre on screen: where the tour stops. */
const AT = (() => {
  const P = proj(CAM);
  return (c: number, r: number): [number, number] => {
    const q = P(tx(c) + T / 2, ty(r) + T / 2, TH);
    return [Math.round(q[0]), Math.round(q[1])];
  };
})();

type Tile = {
  c: number;
  r: number;
  el: Solid;
  ring: Ring;
  inner: Ring;
  pr: Ring;
  pi: Ring;
  pieces: Solid[];
  up: Tween;
  fan: Tween;
  grow: Tween;
  key: string;
};

export const figure: SkillFigure = {
  label:
    "A desk calendar of four weeks. The day under the pointer rises and the pieces planned for it stack up.",
  range: [8, 14, MAXLIFT],
  tour: [AT(1, 0), AT(4, 2), AT(2, 3), null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let lift = value;
    const C = CAM,
      P = proj(C),
      front = facing(C);

    // The plate, then the binding bar on its far edge with its two rings.
    const [po] = rings(0, 0, W, D, 8, 2);
    put(solid(svg), slab(P, front, po, inset(C, po, 1.8), -BT, 0));
    const [bo] = rings(M, 3, W - M, HD - 3, 3, 1);
    put(solid(svg), slab(P, front, bo, inset(C, bo, 1), 0, 3));
    for (const x of [W * 0.27, W * 0.73]) {
      const ring = circ(2.4, 24).map((q) => ({
        ...q,
        u: q.u + x,
        v: q.v + HD / 2,
      }));
      const inner = circ(1.4, 24).map((q) => ({
        ...q,
        u: q.u + x,
        v: q.v + HD / 2,
      }));
      put(solid(svg), prism(P, front, ring, inner, 3, 9));
    }

    // Day tiles, far to near by diagonal, each with up to three pieces of its own.
    const order = Array.from({ length: COLS * ROWS }, (_, i) => i).sort(
      (a, b) =>
        (a % COLS) + Math.floor(a / COLS) - (b % COLS) - Math.floor(b / COLS),
    );
    const tiles: Tile[] = [];
    for (const i of order) {
      const c = i % COLS,
        r = Math.floor(i / COLS);
      const [ring] = rings(tx(c), ty(r), tx(c) + T, ty(r) + T, 3, 1);
      const [pr] = rings(
        tx(c) + 2,
        ty(r) + 2,
        tx(c) + T - 2,
        ty(r) + T - 2,
        2.2,
        1,
      );
      tiles[i] = {
        c,
        r,
        el: solid(svg),
        ring,
        inner: inset(C, ring, 1),
        pr,
        pi: inset(C, pr, 0.9),
        pieces: [0, 1, 2].map(() => solid(svg)),
        up: tween(0),
        fan: tween(i === BRIGHT ? 1 : 0),
        grow: tween(0),
        key: "",
      };
    }

    function draw(now: number) {
      tiles.forEach((t, i) => {
        const u = tval(t.up, now),
          f = tval(t.fan, now),
          g = tval(t.grow, now);
        const key = `${u}|${f}|${g}|${lift}`;
        if (key === t.key) return;
        t.key = key;
        const z0 = u * lift,
          top = z0 + thick(t.c),
          rest = REST.get(i) ?? 0;
        put(t.el, slab(P, front, t.ring, t.inner, z0, top));
        t.pieces.forEach((p, k) => {
          const extra = k >= rest,
            h = extra ? PT * g : PT;
          if (k >= PLAN[i] || (extra && g < 0.02))
            return put(p, { sil: "", crease: "" });
          const b = top + k * (PT + PG) * Math.max(f, extra ? g : 0);
          put(p, slab(P, front, t.pr, t.pi, b, b + h));
        });
      });
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !tiles.every(
        (t) => tdone(t.up, now) && tdone(t.fan, now) && tdone(t.grow, now),
      );
    });
    bag.add(loop.unregister);

    // Hit: the pointer on the tiles' resting top, a plane that never moves, read as a day in world units.
    let act = -2;
    function hit([sx, sy]: [number, number]) {
      const [x, y] = unproj(C, sx, sy, TH);
      const c = Math.floor((x - M + G / 2) / (T + G)),
        r = Math.floor((y - HD - M + G / 2) / (T + G));
      return c >= 0 && c < COLS && r >= 0 && r < ROWS ? r * COLS + c : -1;
    }
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now(),
        ac = a % COLS,
        ar = Math.floor(a / COLS),
        lit = a >= 0 ? a : BRIGHT;
      tiles.forEach((t, i) => {
        const d = a >= 0 ? Math.max(Math.abs(t.c - ac), Math.abs(t.r - ar)) : 0;
        tset(t.up, a >= 0 ? FALL[Math.min(d, 3)] : 0, now, d * STEP);
        tset(
          t.fan,
          i === a || (a < 0 && i === BRIGHT) ? 1 : 0,
          now,
          i === a ? 90 : 0,
        );
        tset(t.grow, i === a ? 1 : 0, now, i === a ? 90 : 0);
        const n = i === lit ? (a >= 0 ? PLAN[i] : (REST.get(i) ?? 0)) : -1;
        t.pieces.forEach((p, k) => p.sil.classList.toggle("hi", k === n - 1));
      });
      read.textContent = a < 0 ? "rest" : `week ${ar + 1} · ${DAYS[ac]}`;
      loop.wake();
    }
    choose(-1);

    bag.add(
      pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        lift = v;
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
