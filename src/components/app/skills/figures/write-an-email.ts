// Write an email: an open envelope lying flat, its flap folded back, a letter inside. The pointer's height pulls the
// letter up and out, pivoting at the mouth, and its lines are written in as they come out. At rest the open flap's edge
// is the bright mark and the letter just peeks from the mouth. The slider is how far the letter stands up when out.

import {
  Cam,
  clamp,
  facing,
  fillet,
  fit,
  lerp,
  open,
  poly,
  proj,
  rad,
  rings,
  rrect,
  seg,
  type Vec2,
  type Vec3,
} from "../../../../lib/hairline/iso.ts";
import { spring, stepS } from "../../../../lib/hairline/motion.ts";
import { slab } from "../../../../lib/hairline/slab.ts";
import {
  disposer,
  mk,
  pointer,
  put,
  register,
  solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// The envelope, its open flap, the letter, in world units: x across, y toward you, z up. The mouth is the far edge.
const W = 112,
  D = 74,
  T = 3,
  FL = 40,
  ZM = 1.6;
const LX0 = 10,
  LX1 = W - 10,
  LD = 66,
  PEEK = 9,
  OUT = LD - 7;
/** Where each written line sits below the letter's top, and how much of the width it fills. */
const LINES: ReadonlyArray<[number, number]> = [
  [9, 0.42],
  [17, 0.92],
  [23, 0.86],
  [29, 0.95],
  [35, 0.7],
  [43, 0.9],
  [49, 0.55],
];
const TILT0 = 12,
  READY = 0.92;

function camera() {
  const C = Cam(45, 0.5, 2.05);
  const pts: Vec3[] = [
    [0, 0, 0],
    [W, 0, 0],
    [0, D, 0],
    [W, D, 0],
    [W / 2, -FL, T],
  ];
  for (const th of [40, 76])
    for (const x of [LX0, LX1])
      pts.push([x, -OUT * Math.cos(rad(th)), ZM + OUT * Math.sin(rad(th))]);
  // the letter only stands up under the pointer, so the frame sits a little high and rest lands near the middle
  fit(C, pts, 200, 150);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  const r = (q: Vec2): [number, number] => [Math.round(q[0]), Math.round(q[1])];
  return {
    low: r(P(W / 2, D * 0.75, T)),
    mid: r(P(W / 2, D * 0.2, T)),
    high: r(P(W / 2, -OUT * 0.45, OUT * 0.75)),
  };
})();
/** The pointer's height, as a share of the pull: the envelope's near side is none, the letter's top when out is all. */
const Y0 = AT.low[1],
  Y1 = AT.high[1] - 10;

export const figure: SkillFigure = {
  label:
    "An open envelope with a letter inside. Raising the pointer pulls the letter out, and its lines are written in.",
  range: [40, 58, 76],
  tour: [AT.low, AT.high, AT.mid, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let tilt = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // Back to front: the open flap lying on the ground beyond the mouth, the letter over it, then the envelope.
    const flap = mk(
      "path",
      {
        class: "hi",
        d: poly(
          fillet([P(1, 0, T), P(W - 1, 0, T), P(W / 2, -FL, T)], [2, 2, 12]),
        ),
      },
      g,
    );
    const sheet = mk("path", { class: "sil" }, g);
    const lines = mk("path", { class: "nf" }, g);
    const [ring] = rings(0, 0, W, D, 4, 1.5);
    const body = solid(g);
    put(body, slab(P, front, ring, null, 0, T));
    // The back's seams: the bottom fold rising to a point, and the side folds running from the mouth's corners into it.
    const apex: Vec2 = [W / 2, D * 0.4],
      arm = (x: number): Vec3 => [
        lerp(x, apex[0], 0.62),
        lerp(D - 3, apex[1], 0.62),
        T,
      ];
    mk(
      "path",
      {
        class: "nf lo",
        d:
          open([P(3, D - 3, T), P(apex[0], apex[1], T), P(W - 3, D - 3, T)]) +
          seg(P(3, 3, T), P(...arm(3))) +
          seg(P(W - 3, 3, T), P(...arm(W - 3))),
      },
      g,
    );

    const pull = spring(0);
    let drawn = NaN;
    function draw() {
      const p = pull.x;
      if (p === drawn) return;
      drawn = p;
      const out = lerp(PEEK, OUT, p),
        th = rad(lerp(TILT0, tilt, Math.sqrt(p))),
        c = Math.cos(th),
        s = Math.sin(th);
      // The letter in its own plane: s runs from the mouth up its length; inside the envelope it lies flat.
      const at = (u: number, v: number) =>
        v >= 0 ? P(u, -v * c, ZM + v * s) : P(u, -v, ZM);
      sheet.setAttribute(
        "d",
        poly(rrect(LX0, out - LD, LX1, out, 3, 4).map((q) => at(q.u, q.v))),
      );
      let d = "";
      for (const [off, share] of LINES) {
        const v = out - off,
          grow = clamp((v - 2) / 12, 0, 1);
        if (grow > 0)
          d += seg(
            at(LX0 + 8, v),
            at(LX0 + 8 + (LX1 - LX0 - 16) * share * grow, v),
          );
      }
      lines.setAttribute("d", d);
    }

    const loop = register(stage, (dt) => {
      const moving = stepS(pull, dt);
      draw();
      return moving;
    });
    bag.add(loop.unregister);

    let on = false;
    function aim(sy: number | null) {
      on = sy !== null;
      pull.t = sy === null ? 0 : clamp((Y0 - sy) / (Y0 - Y1), 0, 1);
      flap.classList.toggle("hi", !on);
      sheet.classList.toggle("hi", on);
      read.textContent = !on ? "rest" : pull.t >= READY ? "ready" : "draft";
      loop.wake();
    }
    aim(null);

    // Hit: the pointer's height on the screen, which nothing drawn can move.
    bag.add(pointer(stage, { move: (q) => aim(q[1]), leave: () => aim(null) }));
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        tilt = v;
        drawn = NaN;
        draw();
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
