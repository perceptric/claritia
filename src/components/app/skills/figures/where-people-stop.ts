// Analyze form drop-off: a staircase funnel of five rounded steps, each narrower and lower than the one behind it, its
// width the share of people still going. The step under the pointer drops a little, and a dashed block opens out
// round it to the width of the step above: the people who stopped there. The others settle a little, a beat behind by
// distance. At rest the step with the biggest drop is the bright mark, its dashed block out. The slider is the drop.

import {
  Cam,
  facing,
  fit,
  proj,
  rrect,
  unproj,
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
  mk,
  pointer,
  put,
  register,
  solid,
  type Solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// Steps run from the back (y 0) toward you, centred on x = CX; each is a block from the ground to its tread.
/** The share of people who reach each step: the read-out's number and the step's width. */
const PCT = [100, 78, 41, 30, 22];
const CX = 56,
  WK = 1.1,
  SD = 22,
  TOPS = [34, 27, 20, 13, 7],
  TT = 3,
  R = 5; // TT: the lowest a tread drops to
const N = PCT.length;
const BIG = PCT.slice(1).reduce(
  (b, p, i) => (PCT[i]! - p > PCT[b - 1]! - PCT[b]! ? i + 1 : b),
  1,
);
const half = (i: number) => (PCT[i]! * WK) / 2;
const y0 = (i: number) => i * SD;
/** How far the other steps settle while one is picked, by distance from it. */
const SETTLE = [0, 0.25, 0.1, 0, 0],
  STAGGER = 45;

function camera() {
  const C = Cam(45, 0.5, 2.55);
  const pts: Vec3[] = [];
  for (let i = 0; i < N; i++) {
    const w = half(Math.max(0, i - 1));
    for (const x of [CX - w, CX + w])
      for (const y of [y0(i), y0(i) + SD])
        pts.push([x, y, 0], [x, y, TOPS[i]!]);
  }
  fit(C, pts, 200, 162);
  return C;
}
/** Each step's resting tread on screen, for the tour; the pointer is matched against the rest treads in world units. */
const AT = (() => {
  const P = proj(camera());
  return TOPS.map((z, i): Vec2 => {
    const q = P(CX, y0(i) + SD / 2, z);
    return [Math.round(q[0]), Math.round(q[1])];
  });
})();

type Step = {
  el: Solid;
  ghost: SVGPathElement;
  ring: Ring;
  inner: Ring;
  z: Tween;
  out: Tween;
  drawn: string;
};

export const figure: SkillFigure = {
  label:
    "A staircase funnel of five steps, each narrower than the last. The step under the pointer shows who stopped.",
  range: [2, 4, 6],
  tour: [AT[1]!, AT[3]!, AT[0]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let drop = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // Back to front: each step's dashed tread first, then the step, which covers the tread's middle.
    const steps: Step[] = PCT.map((_, i) => {
      const ghost = mk("path", { class: "nf dash" }, g);
      const ring = rrect(CX - half(i), y0(i), CX + half(i), y0(i) + SD, R, 6);
      return {
        el: solid(g),
        ghost,
        ring,
        inner: inset(C, ring, 1.3),
        z: tween(TOPS[i]!),
        out: tween(i === BIG ? 1 : 0),
        drawn: "",
      };
    });

    function draw(now: number) {
      steps.forEach((s, i) => {
        const z = tval(s.z, now),
          o = tval(s.out, now),
          key = `${z} ${o}`;
        if (key === s.drawn) return;
        s.drawn = key;
        put(s.el, slab(P, front, s.ring, s.inner, 0, z));
        // the step above's width, dashed, around this step: the people who went missing here
        const w = half(i) + (half(Math.max(0, i - 1)) - half(i)) * o;
        const ring = rrect(CX - w, y0(i) + 0.4, CX + w, y0(i) + SD - 0.4, R, 6);
        s.ghost.setAttribute(
          "d",
          i > 0 && o > 0.01 ? slab(P, front, ring, null, 0, z).sil : "",
        );
      });
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !steps.every((s) => tdone(s.z, now) && tdone(s.out, now));
    });
    bag.add(loop.unregister);

    // Hit: the pointer on each step's own resting tread, in world units; the step it lands nearest the middle of.
    function hit([sx, sy]: Vec2) {
      let a = -1,
        best = 1.25;
      TOPS.forEach((z, i) => {
        const [x, y] = unproj(C, sx, sy, z);
        const m = Math.max(
          Math.abs(x - CX) / (half(Math.max(0, i - 1)) + 4),
          Math.abs(y - y0(i) - SD / 2) / (SD / 2),
        );
        if (m < best) {
          best = m;
          a = i;
        }
      });
      return a;
    }
    let act = -2;
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now(),
        at = a < 0 ? BIG : a;
      steps.forEach((s, i) => {
        const d = Math.abs(i - at);
        tset(
          s.z,
          a < 0
            ? TOPS[i]!
            : Math.max(TT, TOPS[i]! - drop * (i === a ? 1 : SETTLE[d]!)),
          now,
          d * STAGGER,
        );
        tset(s.out, i === at ? 1 : 0, now, i === at ? 120 : 0);
        s.el.sil.classList.toggle("hi", i === at);
      });
      read.textContent = a < 0 ? "rest" : `step ${a + 1} · ${PCT[a]}%`;
      loop.wake();
    }
    choose(-1);

    bag.add(
      pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        drop = v;
        const a = act;
        act = -2;
        choose(a);
      },
      destroy: bag.dispose,
    };
  },
};
