// Check before sending: a checklist board of five rows, each a small box and a line. Scrubbing down the board ticks
// every row above the pointer, nearest first, and the row under it lifts its box to be checked. At rest four rows are
// ticked and the last box is the bright mark: the one thing left. The slider is how far the pointer's row lifts.

import {
  Cam,
  clamp,
  facing,
  fit,
  open,
  proj,
  rings,
  rrect,
  seg,
  unproj,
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
  mk,
  pointer,
  put,
  register,
  solid,
  type Solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// The board and its rows, in world units: x across, y toward you, z up.
const W = 92,
  D = 122,
  BT = 4;
const N = 5,
  ROW0 = 24,
  PITCH = 19,
  BX = 11,
  BS = 12,
  BH = 2.6,
  LX = BX + BS + 9;
/** Each row's line, as a share of the room beside its box: uneven, as written items are. */
const LEN = [0.92, 0.6, 0.8, 0.52, 0.72];
/** The tick in a box, as points across its top (0 to 1 each way). */
const TICK: Vec2[] = [
  [0.22, 0.52],
  [0.43, 0.76],
  [0.8, 0.26],
];
const STEP = 45,
  LIFT_MAX = 8;

function camera() {
  const C = Cam(45, 0.5, 2.0);
  const pts: Vec3[] = [
    [0, 0, -BT],
    [W, 0, -BT],
    [0, D, -BT],
    [W, D, -BT],
    [BX, ROW0, BH + LIFT_MAX],
    [0, 0, 0],
  ];
  fit(C, pts, 200, 160);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  return Array.from({ length: N + 1 }, (_, i) => {
    const q = P(W / 2, ROW0 + i * PITCH + BS / 2 + (i === N ? 2 : 0), 0);
    return [Math.round(q[0]), Math.round(q[1])] as [number, number];
  });
})();

type Row = {
  y: number;
  box: Solid;
  ring: ReturnType<typeof rrect>;
  inner: ReturnType<typeof rrect>;
  line: SVGPathElement;
  tick: SVGPathElement;
  lift: Tween;
  done: Tween;
  drawn: string;
};

export const figure: SkillFigure = {
  label:
    "A checklist board with five rows. Moving down the board ticks each row above the pointer.",
  range: [3, 5, LIFT_MAX],
  tour: [AT[1]!, AT[3]!, AT[N]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let lift = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // The board, with the slot it hangs from cut near its far edge.
    const [bo] = rings(0, 0, W, D, 8, 2);
    put(solid(g), slab(P, front, bo, inset(C, bo, 1.8), -BT, 0));
    const slot = rrect(W / 2 - 12, 7, W / 2 + 12, 12.5, 2.75, 6);
    mk(
      "path",
      {
        class: "nf sil",
        d: open(slot.concat(slot.slice(0, 1)).map((q) => P(q.u, q.v, 0))),
      },
      g,
    );

    // Rows, far to near: the line first, on the board, then the box standing beside it with its tick on top.
    const rows: Row[] = Array.from({ length: N }, (_, i) => {
      const y = ROW0 + i * PITCH,
        ring = rrect(BX, y, BX + BS, y + BS, 2.4, 4);
      return {
        y,
        ring,
        inner: inset(C, ring, 1.1),
        line: mk(
          "path",
          {
            class: "nf",
            d: seg(
              P(LX, y + BS / 2, 0),
              P(LX + (W - LX - 8) * LEN[i]!, y + BS / 2, 0),
            ),
          },
          g,
        ),
        box: solid(g),
        tick: mk("path", { class: "nf sil" }, g),
        lift: tween(0),
        done: tween(i < N - 1 ? 1 : 0),
        drawn: "",
      };
    });

    function draw(now: number) {
      for (const r of rows) {
        const z = tval(r.lift, now),
          t = tval(r.done, now),
          key = `${z}|${t}`;
        if (key === r.drawn) continue;
        r.drawn = key;
        put(r.box, slab(P, front, r.ring, r.inner, z, z + BH));
        // The tick, drawn along its own length as t runs from 0 to 1.
        const pts = TICK.map(([u, v]): Vec2 => [BX + u * BS, r.y + v * BS]);
        const seg1 = Math.hypot(
          pts[1]![0] - pts[0]![0],
          pts[1]![1] - pts[0]![1],
        );
        const seg2 = Math.hypot(
          pts[2]![0] - pts[1]![0],
          pts[2]![1] - pts[1]![1],
        );
        let l = t * (seg1 + seg2);
        const path: Vec2[] = [pts[0]!];
        for (const [a, b, s] of [
          [pts[0]!, pts[1]!, seg1],
          [pts[1]!, pts[2]!, seg2],
        ] as const) {
          const k = clamp(l / s, 0, 1);
          if (k > 0)
            path.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
          l -= s;
        }
        r.tick.setAttribute(
          "d",
          t > 0.01 ? open(path.map(([x, y]) => P(x, y, z + BH))) : "",
        );
      }
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !rows.every((r) => tdone(r.lift, now) && tdone(r.done, now));
    });
    bag.add(loop.unregister);

    // Hit: the pointer on the board's own plane, which never moves; a row is its band, below the last is all clear.
    function hit([sx, sy]: Vec2) {
      const y = unproj(C, sx, sy, 0)[1];
      return clamp(Math.floor((y - ROW0 + (PITCH - BS) / 2) / PITCH), 0, N);
    }
    let act = -2;
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now(),
        at = a < 0 ? N - 1 : a;
      rows.forEach((r, i) => {
        const done = a < 0 ? i < N - 1 : i < a;
        tset(r.done, done ? 1 : 0, now, Math.abs(i - at) * STEP);
        tset(r.lift, i === a ? lift : 0, now, 0);
        r.box.sil.classList.toggle("hi", i === (a < 0 || a === N ? N - 1 : a));
        r.line.setAttribute("class", i === a ? "nf sil" : "nf");
      });
      read.textContent =
        a < 0 ? "rest" : a === N ? "all clear" : `check ${a + 1}`;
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
        const a = act;
        act = -2;
        choose(a);
      },
      destroy: bag.dispose,
    };
  },
};
