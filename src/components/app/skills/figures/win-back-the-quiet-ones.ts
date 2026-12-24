// Re-engage inactive subscribers: a plate with twenty low, dim pucks scattered on it, the people who stopped opening. The
// pointer paints across them: each one it passes wakes, rising with a solid outline, then slowly settles back to sleep.
// At rest one puck is awake and bright. The slider is how long a woken puck stays awake, in seconds.

import {
  Cam,
  circ,
  clamp,
  facing,
  fit,
  prism,
  proj,
  unproj,
  type Ring,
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
  type Solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// The plate and the pucks, in world units: x across, y toward you, z up.
const W = 124,
  D = 104,
  PT = 4,
  R = 5.4,
  LOW = 1.6,
  RISE = 10,
  REACH = 10,
  AWAKE = 0.25;
/** Twenty places, a jittered grid from a fixed seed, so the scatter is the same on every page; far to near. */
const SPOTS: Vec2[] = (() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const out: Vec2[] = [];
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 5; i++)
      out.push([17 + i * 22.5 + rnd() * 5, 16 + j * 24 + rnd() * 5]);
  return out.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
})();
/** The one awake at rest: a puck near the middle. */
const MID = SPOTS.map(([x, y]) => Math.hypot(x - W * 0.55, y - D * 0.45));
const REST = MID.indexOf(Math.min(...MID));

function camera() {
  const C = Cam(45, 0.5, 2.05);
  const pts: Vec3[] = [
    [0, 0, -PT],
    [W, 0, -PT],
    [0, D, -PT],
    [W, D, -PT],
  ];
  for (const [x, y] of SPOTS) pts.push([x, y, LOW + RISE + 2]);
  fit(C, pts, 200, 160);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  const r = (x: number, y: number): [number, number] => {
    const q = P(x, y, 0);
    return [Math.round(q[0]), Math.round(q[1])];
  };
  return {
    a: r(W * 0.2, D * 0.3),
    b: r(W * 0.75, D * 0.4),
    c: r(W * 0.5, D * 0.85),
  };
})();

type Puck = {
  x: number;
  y: number;
  el: Solid;
  ring: Ring;
  inner: Ring;
  e: number;
  z: Spring;
  drawn: number;
  cls: string;
};

export const figure: SkillFigure = {
  label:
    "A plate of twenty quiet pucks. The pointer wakes the ones it passes, and they settle back to sleep.",
  range: [1.2, 2, 3.4],
  tour: [AT.a, AT.b, AT.c, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let decay = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    const [po] = lid(0, 0, W, D, 14, 2);
    put(solid(g), slab(P, front, po, inset(C, po, 1.8), -PT, 0));
    const pucks: Puck[] = SPOTS.map(([x, y]) => {
      const ring = circ(R, 32).map((q) => ({ ...q, u: q.u + x, v: q.v + y }));
      return {
        x,
        y,
        el: solid(g),
        ring,
        inner: inset(C, ring, 1.1),
        e: 0,
        z: spring(LOW),
        drawn: NaN,
        cls: "",
      };
    });

    let held = true,
      last = -1,
      count = -1;
    const height = (e: number) => LOW + RISE * e * e * (3 - 2 * e);
    function draw() {
      pucks.forEach((p, i) => {
        if (p.z.x !== p.drawn) {
          p.drawn = p.z.x;
          put(p.el, prism(P, front, p.ring, p.inner, 0, p.z.x));
        }
        const cls =
          i === last && p.e > 0 ? "sil hi" : p.e > AWAKE ? "sil" : "lo";
        if (cls !== p.cls) {
          p.cls = cls;
          p.el.sil.setAttribute("class", cls);
        }
      });
    }

    const loop = register(stage, (dt) => {
      let moving = false,
        n = 0;
      pucks.forEach((p, i) => {
        if (!(held && i === REST)) p.e = Math.max(0, p.e - dt / decay);
        p.z.t = height(p.e);
        moving = stepS(p.z, dt) || moving || (p.e > 0 && !(held && i === REST));
        if (p.e > AWAKE) n++;
      });
      if (!held && n !== count) {
        count = n;
        read.textContent = `${n} awake`;
      }
      draw();
      return moving;
    });
    bag.add(loop.unregister);

    function rest() {
      held = true;
      last = REST;
      count = -1;
      pucks[REST]!.e = 1;
      read.textContent = "rest";
      loop.wake();
    }
    rest();

    // Hit: the pointer's path on the plate's plane, against where each puck stands; a rising puck never moves it.
    let prev: Vec2 | null = null;
    function paint([sx, sy]: Vec2) {
      const q = unproj(C, sx, sy, 0),
        a = prev ?? q;
      prev = q;
      if (held) {
        held = false;
        count = -1;
      }
      const dx = q[0] - a[0],
        dy = q[1] - a[1],
        l2 = dx * dx + dy * dy || 1;
      pucks.forEach((p, i) => {
        const t = clamp(((p.x - a[0]) * dx + (p.y - a[1]) * dy) / l2, 0, 1);
        if (Math.hypot(a[0] + dx * t - p.x, a[1] + dy * t - p.y) < REACH) {
          if (p.e < 0.9) last = i;
          p.e = 1;
        }
      });
      loop.wake();
    }

    bag.add(
      pointer(stage, {
        move: paint,
        leave: () => {
          prev = null;
          rest();
        },
      }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        decay = v;
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
