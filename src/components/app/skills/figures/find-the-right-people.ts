// Find the right people: a board of thirty-five people, seven by five, each a little figure (a body and a round head)
// in its own seat. The pointer is a lens on the board: a dashed ring of its radius, and everyone inside it rises out
// of their seat, the nearer the higher, on springs; everyone outside stays seated. At rest one person stands raised
// and bright, with two beside them half up: the one a campaign should reach. The slider is the lens's radius.

import {
  Cam,
  circ,
  clamp,
  facing,
  fit,
  hull,
  open,
  poly,
} from "../../../../lib/hairline/iso.ts";
import {
  proj,
  ringAt,
  rings,
  run,
  seg,
  unproj,
} from "../../../../lib/hairline/iso.ts";
import type { Ring, Vec2, Vec3 } from "../../../../lib/hairline/iso.ts";
import { spring, stepS, type Spring } from "../../../../lib/hairline/motion.ts";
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

// World units: x across the board, y toward you, z up.
const NX = 7,
  NY = 5,
  CELL = 15,
  M = 8,
  W = NX * CELL + 2 * M,
  D = NY * CELL + 2 * M,
  BT = 5;
/** A person: a body that narrows to its shoulders, a head above, a seat round its foot. */
const FOOT = 4.2,
  SHOULDER = 2.6,
  BODY = 5,
  HEAD = 2.5,
  NECK = 0.4,
  SEAT = 4.8,
  LIFT = 19;
/** Rest: one person up, two beside them half up. */
const PICK = [4, 1],
  REST: Record<string, number> = { "4,1": LIFT, "3,1": 5, "4,2": 3 };

const at = (i: number, j: number): Vec2 => [
  M + (i + 0.5) * CELL,
  M + (j + 0.5) * CELL,
];
const disc = ([cx, cy]: Vec2, r: number): Ring =>
  circ(r, 28).map((q) => ({ ...q, u: q.u + cx, v: q.v + cy }));
/** How far up a person rises at u lens radii from its middle: all the way at the middle, nothing at the rim. */
const rise = (u: number) => (u >= 1 ? 0 : (1 - u * u) ** 2);

function camera() {
  const C = Cam(45, 0.5, 2.02);
  const top = LIFT + BODY + NECK + 2 * HEAD;
  const pts: Vec3[] = [
    [0, 0, -BT],
    [W, 0, -BT],
    [0, D, -BT],
    [W, D, -BT],
    [...at(0, 0), top],
    [...at(NX - 1, 0), top],
  ];
  fit(C, pts, 200, 160);
  return C;
}
/** Resting screen points of a few people, for the tour. */
const AT = (() => {
  const P = proj(camera());
  const q = (i: number, j: number): [number, number] => {
    const p = P(...at(i, j), BODY);
    return [Math.round(p[0]), Math.round(p[1])];
  };
  return { left: q(1, 3), middle: q(3, 2), right: q(5, 1) };
})();

type Person = {
  key: string;
  c: Vec2;
  z0: number;
  sp: Spring;
  drop: SVGPathElement;
  body: Solid;
  head: SVGEllipseElement;
  foot: Ring;
  top: Ring;
  inner: Ring;
  drawn: number;
};

export const figure: SkillFigure = {
  label:
    "A board of people in seats. A lens follows the pointer, and the people inside it rise out of their seats.",
  range: [16, 24, 34],
  tour: [AT.left, AT.middle, AT.right, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let R = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // The board, then every seat on it, then the lens, which lies on the board under the people.
    const [bo] = rings(0, 0, W, D, 9, 2);
    put(solid(g), slab(P, front, bo, inset(C, bo, 1.8), -BT, 0));
    let seats = "";
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++)
        seats += poly(ringAt(P, disc(at(i, j), SEAT), 0));
    mk("path", { class: "nf lo", d: seats }, g);
    const lens = mk("path", { class: "nf dash" }, g);

    // People, diagonal by diagonal from the far corner, so appending is painting back to front.
    const people: Person[] = [];
    for (let s = 0; s <= NX + NY - 2; s++)
      for (let i = 0; i < NX; i++) {
        const j = s - i;
        if (j < 0 || j >= NY) continue;
        const c = at(i, j),
          key = `${i},${j}`,
          z0 = REST[key] ?? 0;
        // a lifted person trails a dashed line down to their seat, drawn first so the person covers it
        people.push({
          key,
          c,
          z0,
          sp: spring(z0, { eps: 0.03 }),
          drop: mk("path", { class: "nf dash" }, g),
          body: solid(g),
          head: mk(
            "ellipse",
            { class: "sil", rx: HEAD * C.S, ry: HEAD * C.S },
            g,
          ),
          foot: disc(c, FOOT),
          top: disc(c, SHOULDER),
          inner: disc(c, SHOULDER - 0.7),
          drawn: NaN,
        });
      }

    function draw(p: Person) {
      const z = p.sp.x;
      if (z === p.drawn) return;
      p.drawn = z;
      const z1 = z + BODY;
      p.body.sil.setAttribute(
        "d",
        poly(hull(ringAt(P, p.foot, z).concat(ringAt(P, p.top, z1)))),
      );
      p.body.cr.setAttribute("d", open(ringAt(P, run(p.inner, front), z1)));
      const h = P(p.c[0], p.c[1], z1 + NECK + HEAD);
      p.head.setAttribute("cx", h[0].toFixed(2));
      p.head.setAttribute("cy", h[1].toFixed(2));
      p.drop.setAttribute(
        "d",
        z > 1.5 ? seg(P(p.c[0], p.c[1], 0), P(p.c[0], p.c[1], z)) : "",
      );
    }

    // The lens's middle rides two springs, so the ring glides after the pointer; the people answer the pointer itself.
    const lx = spring(0),
      ly = spring(0);
    let over: Vec2 | null = null,
      lensOn = false,
      drawnLens = "";
    function drawLens() {
      if (!lensOn) {
        if (drawnLens) lens.setAttribute("d", (drawnLens = ""));
        return;
      }
      // the ring, kept to the board: a run breaks where it would leave it
      const pts = disc([lx.x, ly.x], R).map((q) => [q.u, q.v] as Vec2);
      let d = "",
        runPts: Vec2[] = [];
      const flush = () => {
        d += open(runPts.map(([x, y]) => P(x, y, 0)));
        runPts = [];
      };
      for (let k = 0; k <= pts.length; k++) {
        const [x, y] = pts[k % pts.length]!;
        if (x > 2 && x < W - 2 && y > 2 && y < D - 2) runPts.push([x, y]);
        else flush();
      }
      flush();
      if (d !== drawnLens) lens.setAttribute("d", (drawnLens = d));
    }

    const loop = register(stage, (dt) => {
      let moving = false;
      for (const p of people) {
        if (stepS(p.sp, dt)) moving = true;
        draw(p);
      }
      if (stepS(lx, dt)) moving = true;
      if (stepS(ly, dt)) moving = true;
      drawLens();
      return moving;
    });
    bag.add(loop.unregister);

    function retarget() {
      let n = 0;
      for (const p of people) {
        const u = over ? Math.hypot(p.c[0] - over[0], p.c[1] - over[1]) / R : 2;
        p.sp.t = over ? LIFT * rise(u) : p.z0;
        const inside = over ? u < 0.92 : p.key === PICK.join(",");
        if (over && inside) n++;
        p.body.sil.classList.toggle("hi", inside);
        p.head.classList.toggle("hi", inside);
      }
      if (over) {
        if (!lensOn) {
          lx.x = over[0];
          ly.x = over[1];
        }
        lx.t = over[0];
        ly.t = over[1];
      }
      lensOn = !!over;
      read.textContent = !over ? "rest" : n === 1 ? "1 person" : `${n} people`;
      loop.wake();
    }
    retarget();

    // Hit: the pointer on the board's plane, which never moves; off the board, the lens is put away.
    function move([sx, sy]: Vec2) {
      const [x, y] = unproj(C, sx, sy, 0);
      over =
        x > -6 && x < W + 6 && y > -6 && y < D + 6
          ? [clamp(x, 0, W), clamp(y, 0, D)]
          : null;
      retarget();
    }
    bag.add(
      pointer(stage, {
        move,
        leave: () => {
          over = null;
          retarget();
        },
      }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        R = v;
        retarget();
      },
      destroy: bag.dispose,
    };
  },
};
