// Improve open rates: five envelopes lying in a row on a plate, flaps shut. The pointer opens them: the envelope nearest it
// swings its flap all the way back, its neighbours lift theirs part way by how close the pointer is, and an open one
// shows the letter at its mouth. At rest one envelope is open and its flap is the bright mark. The slider is the reach.

import {
  Cam,
  facing,
  fillet,
  fit,
  lerp,
  poly,
  proj,
  rad,
  rings,
  seg,
  unproj,
  type Vec2,
  type Vec3,
} from "../../../../lib/hairline/iso.ts";
import { spring, stepS, type Spring } from "../../../../lib/hairline/motion.ts";
import { inset, lid, slab } from "../../../../lib/hairline/slab.ts";
import {
  disposer,
  mk,
  pointer,
  put,
  register,
  solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// The envelopes, in world units: x along the row, y toward you, z up. Each one's far edge is its flap's hinge.
const N = 5,
  EW = 34,
  ED = 25,
  GAP = 5,
  T = 2.6,
  FL = ED * 0.62,
  OPEN = 122;
const SHIFT = [1, -2, 2.5, -1, 1.5];
const X0 = (i: number) => i * (EW + GAP);
const PX0 = -11,
  PX1 = X0(N - 1) + EW + 11,
  PY0 = -FL * 0.53 - 8,
  PY1 = ED + 12,
  PT = 4;
/** How open each one lies at rest: one open, its neighbours barely stirred. */
const REST = [0, 0.08, 0.22, 1, 0.16],
  R0 = 3;

function camera() {
  const C = Cam(45, 0.5, 1.8);
  const pts: Vec3[] = [
    [PX0, PY0, -PT],
    [PX1, PY0, -PT],
    [PX0, PY1, -PT],
    [PX1, PY1, -PT],
  ];
  for (let i = 0; i < N; i++) pts.push([X0(i) + EW / 2, SHIFT[i]!, T + FL]);
  fit(C, pts, 200, 160);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  return Array.from({ length: N }, (_, i) => {
    const q = P(X0(i) + EW / 2, SHIFT[i]! + ED / 2, T);
    return [Math.round(q[0]), Math.round(q[1])] as [number, number];
  });
})();

type Env = { flap: SVGPathElement; o: Spring; drawn: number };

export const figure: SkillFigure = {
  label:
    "Five envelopes in a row. The one nearest the pointer opens, and its neighbours open part way.",
  range: [24, 40, 60],
  tour: [AT[0]!, AT[2]!, AT[4]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let reach = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    const [po] = lid(PX0, PY0, PX1, PY1, 12, 2);
    put(solid(g), slab(P, front, po, inset(C, po, 1.8), -PT, 0));
    // Far to near along the row: each envelope's body, what its shut flap hides (the side folds and the letter's edge
    // at the mouth), then the flap itself.
    const envs: Env[] = Array.from({ length: N }, (_, i) => {
      const x0 = X0(i),
        y0 = SHIFT[i]!,
        cx = x0 + EW / 2;
      const [ring] = rings(x0, y0, x0 + EW, y0 + ED, 2.5, 1);
      put(solid(g), slab(P, front, ring, null, 0, T));
      mk(
        "path",
        {
          class: "nf lo",
          d:
            seg(P(x0 + 1.5, y0 + 1.5, T), P(cx, y0 + ED * 0.5, T)) +
            seg(P(x0 + EW - 1.5, y0 + 1.5, T), P(cx, y0 + ED * 0.5, T)),
        },
        g,
      );
      mk(
        "path",
        {
          class: "nf",
          d: seg(P(x0 + 5, y0 + 2.6, T), P(x0 + EW - 5, y0 + 2.6, T)),
        },
        g,
      );
      return {
        flap: mk("path", { class: "sil" }, g),
        o: spring(REST[i]!),
        drawn: NaN,
      };
    });

    function draw() {
      envs.forEach((e, i) => {
        if (e.o.x === e.drawn) return;
        e.drawn = e.o.x;
        // The flap turns about its hinge: a point d in from the hinge goes up and over as the angle grows.
        const x0 = X0(i),
          y0 = SHIFT[i]!,
          a = rad(OPEN * Math.min(1, Math.max(0, e.o.x)));
        const at = (x: number, d: number): Vec2 =>
          P(x, y0 + d * Math.cos(a), T + 0.2 + d * Math.sin(a));
        e.flap.setAttribute(
          "d",
          poly(
            fillet(
              [at(x0 + 0.6, 0), at(x0 + EW - 0.6, 0), at(x0 + EW / 2, FL)],
              [1.5, 1.5, 6],
            ),
          ),
        );
      });
    }

    const loop = register(stage, (dt) => {
      let moving = false;
      for (const e of envs) moving = stepS(e.o, dt) || moving;
      draw();
      return moving;
    });
    bag.add(loop.unregister);

    // Hit: the pointer on the plate's plane, against where each envelope lies; an opening flap never moves it.
    function aim(px: number | null) {
      const near =
        px === null
          ? R0
          : envs.reduce(
              (b, _e, i) =>
                Math.abs(px - X0(i) - EW / 2) < Math.abs(px - X0(b) - EW / 2)
                  ? i
                  : b,
              0,
            );
      let sum = 0;
      envs.forEach((e, i) => {
        const d = px === null ? 0 : Math.abs(px - X0(i) - EW / 2);
        e.o.t =
          px === null
            ? REST[i]!
            : i === near
              ? 1
              : 0.85 * Math.exp(-((d / reach) ** 2));
        sum += e.o.t;
        e.flap.classList.toggle("hi", i === near);
      });
      read.textContent =
        px === null ? "rest" : `opens ${Math.round(lerp(18, 54, sum / N))}%`;
      loop.wake();
    }
    aim(null);

    let last: number | null = null;
    bag.add(
      pointer(stage, {
        move: ([sx, sy]) => {
          last = unproj(C, sx, sy, 0)[0];
          aim(last);
        },
        leave: () => {
          last = null;
          aim(null);
        },
      }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        reach = v;
        aim(last);
      },
      destroy: bag.dispose,
    };
  },
};
