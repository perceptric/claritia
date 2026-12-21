// Which source brings sign-ups: four short source cylinders in a row across the back of a plate, each with a dashed
// channel converging on one round basin at the front. The source the pointer picks runs: dots travel its channel and
// drop into the basin, and the basin's level rises by that source's share; the dots move only while it is picked. At
// rest the channels are still, the level sits low and search, the source that brings the most, is the bright mark.
// The slider is how far the level rises.

import {
  Cam,
  circ,
  facing,
  fit,
  hull,
  open,
  prism,
  proj,
  ringAt,
  rrect,
  run,
} from "../../../../lib/hairline/iso.ts";
import type { Ring, Vec2, Vec3 } from "../../../../lib/hairline/iso.ts";
import {
  reducedMotion,
  tdone,
  tset,
  tval,
  tween,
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
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// Laid out across the view: a runs left to right on screen, b from the back toward you, z up; w() turns them to world.
const w = (a: number, b: number): Vec2 => [
  (a + b) * Math.SQRT1_2,
  (b - a) * Math.SQRT1_2,
];
const turned = (ring: Ring): Ring =>
  ring.map((q) => {
    const [u, v] = w(q.u, q.v),
      [nu, nv] = w(q.nu, q.nv);
    return { u, v, nu, nv };
  });
const A0 = 66,
  B0 = -46,
  B1 = 68,
  BT = 5;
const NAMES = ["search", "social", "email", "ads"];
const SA = [-44, -15, 15, 44],
  SB = -24,
  SR = 9,
  SH = [15, 10, 13, 8];
/** Each source's share of the sign-ups, as the part of the slider's rise it gives the basin's level. */
const SHARE = [1, 0.5, 0.75, 0.3];
const BB = 38,
  BR = 21,
  BH = 9,
  LIP = 3,
  LOW = 1.6;
/** Where each channel meets the basin's back rim, and how long a dot takes to run one, in ms. */
const INTO = [-14, -5, 5, 14],
  RUN = 1500,
  DOTS = 3,
  HIT = 30;

/** A channel's centre line on the ground: out of its source's foot, bending into the basin's back. */
const channel = (i: number): Vec3[] => {
  const a: Vec2 = [SA[i]!, SB + SR],
    c: Vec2 = [SA[i]! * 0.85, 12];
  const b: Vec2 = [INTO[i]!, BB - Math.sqrt(BR * BR - INTO[i]! ** 2) + 1.5];
  return Array.from({ length: 17 }, (_, k) => {
    const t = k / 16,
      u = 1 - t;
    return [
      ...w(
        u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
        u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
      ),
      0,
    ];
  });
};

function camera() {
  const C = Cam(45, 0.5, 2.25);
  const pts: Vec3[] = [
    [...w(-A0, B0), -BT],
    [...w(A0, B0), -BT],
    [...w(-A0, B1), -BT],
    [...w(A0, B1), -BT],
  ];
  SA.forEach((a, i) => pts.push([...w(a, SB - SR), SH[i]!]));
  fit(C, pts, 200, 160);
  return C;
}
/** Each source's resting centre on screen and its channel's samples: the pointer is matched against these. */
const AT = (() => {
  const P = proj(camera());
  const r = (q: Vec2): Vec2 => [Math.round(q[0]), Math.round(q[1])];
  return {
    src: SA.map((a, i) => r(P(...w(a, SB), SH[i]! / 2))),
    path: SA.map((_, i) => channel(i).map((p) => P(...p))),
  };
})();

export const figure: SkillFigure = {
  label:
    "Four sources with channels into one basin. The source under the pointer runs and the basin's level rises.",
  range: [2.4, 4, 5.6],
  tour: [AT.src[0]!, AT.src[2]!, AT.src[3]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let rise = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // The plate, the channels on it, the dots that run them, the sources, and last the basin, which takes the dots in.
    const po = turned(rrect(-A0, B0, A0, B1, 12, 6));
    put(solid(g), slab(P, front, po, inset(C, po, 1.8), -BT, 0));
    const lines = SA.map((_, i) => channel(i));
    lines.forEach((l) =>
      mk("path", { class: "nf dash", d: open(l.map((p) => P(...p))) }, g),
    );
    const step = (l: Vec3[], k: number) =>
      k ? Math.hypot(l[k]![0] - l[k - 1]![0], l[k]![1] - l[k - 1]![1]) : 0;
    const lens = lines.map((l) => l.map((_, k) => step(l, k)));
    const dg = mk("g", {}, g);
    const dots = Array.from({ length: DOTS }, () =>
      flatDot(dg, C, 1.7, "dot m"),
    );
    const disc = (r: number, a: number, b: number) => {
      const [x, y] = w(a, b);
      return circ(r, 48).map((q) => ({ ...q, u: q.u + x, v: q.v + y }));
    };
    const srcs = SA.map((a, i) => {
      const el = solid(g),
        ring = disc(SR, a, SB),
        inner = disc(SR - 1.6, a, SB);
      put(el, prism(P, front, ring, inner, 0, SH[i]!));
      return el;
    });
    const outer = disc(BR, 0, BB),
      well = disc(BR - LIP, 0, BB);
    put(solid(g), slab(P, front, outer, well, 0, BH));
    const surface = mk("path", { class: "nf" }, g);

    // The level: the part of the water's edge that shows through the basin's mouth.
    const mouth = hull(ringAt(P, well, BH));
    const mid = mouth.reduce<Vec2>(
      (m, q) => [m[0] + q[0] / mouth.length, m[1] + q[1] / mouth.length],
      [0, 0],
    );
    const side = (a: Vec2, b: Vec2, q: Vec2) =>
      (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
    const sgn = Math.sign(side(mouth[0]!, mouth[1]!, mid));
    const inside = (q: Vec2) =>
      mouth.every(
        (a, k) => side(a, mouth[(k + 1) % mouth.length]!, q) * sgn > -0.01,
      );
    const level = tween(LOW);
    let drawn = NaN,
      act = -2,
      t0 = 0;

    function at(i: number, f: number): Vec2 {
      const l = lines[i]!,
        len = lens[i]!,
        total = len.reduce((s, x) => s + x, 0);
      let d = f * total,
        k = 1;
      while (k < l.length - 1 && d > len[k]!) d -= len[k++]!;
      const a = l[k - 1]!,
        b = l[k]!,
        t = Math.min(1, d / len[k]!);
      return P(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0);
    }
    const loop = register(stage, (_dt, now) => {
      const z = tval(level, now);
      if (z !== drawn) {
        drawn = z;
        surface.setAttribute(
          "d",
          open(
            run(well, (q) => inside(P(q.u, q.v, z))).map((q) => P(q.u, q.v, z)),
          ),
        );
      }
      // under reduced motion the dots hold still, spaced along the channel
      const still = reducedMotion();
      const f = (k: number) =>
        still ? (k + 0.5) / DOTS : (((now - t0) / RUN + k / DOTS) % 1) * 1.04;
      if (act >= 0) dots.forEach((d, k) => place(d, at(act, f(k))));
      return (act >= 0 && !still) || !tdone(level, now);
    });
    bag.add(loop.unregister);

    // Hit: the nearest source, or the channel, as they rest; nothing moves under the pointer but the dots.
    function hit([sx, sy]: Vec2) {
      let a = -1,
        best = HIT;
      AT.src.forEach((q, i) => {
        for (const p of [q, ...AT.path[i]!]) {
          const m = Math.hypot(sx - p[0], (sy - p[1]) * 1.4);
          if (m < best) {
            best = m;
            a = i;
          }
        }
      });
      return a;
    }
    function choose(a: number) {
      if (a === act) return;
      const now = performance.now();
      if (a >= 0 && act < 0) t0 = now;
      act = a;
      tset(level, a < 0 ? LOW : LOW + rise * SHARE[a]!, now, a < 0 ? 0 : 260);
      srcs.forEach((s, i) =>
        s.sil.classList.toggle("hi", i === Math.max(0, a)),
      );
      if (a < 0) dg.replaceChildren();
      else if (!dg.firstChild) dots.forEach((d) => dg.appendChild(d));
      read.textContent = a < 0 ? "rest" : NAMES[a]!;
      loop.wake();
    }
    choose(-1);

    bag.add(
      pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        rise = v;
        const a = act;
        act = -2;
        choose(a);
      },
      destroy: bag.dispose,
    };
  },
};
