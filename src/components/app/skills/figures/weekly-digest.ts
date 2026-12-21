// Weekly digest: a booklet of seven thin daily sheets bound along a spine, each with a tab on its free edge, Monday on
// top. The pointer pushes along the tabs and the sheets riffle open there: the gap above the day under the pointer
// opens widest and the gaps beside it less, so the sheets above it fan up off the spine like pages under a thumb. At
// rest the top sheet is lifted a little off the stack and is the bright mark. The slider is how wide the gaps open.

import {
  Cam,
  facing,
  fit,
  hull,
  open,
  poly,
  prism,
  proj,
  rings,
  rrect,
  run,
  seg,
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

// A sheet runs x from the spine (0) to its free edge, y along the spine, z up; sheet 0 (Monday) lies on top.
const N = 7,
  SW = 54,
  SD = 80,
  ST = 1,
  GZ = 2.4,
  CT = 3.5,
  MAX = 50;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Each sheet's angle off the stack at rest, in degrees: the top one lifted, the next barely. */
const REST = [12, 4, 1.4, 0.5, 0, 0, 0];
/** How far a gap's opening reaches, in sheets. */
const SIGMA = 0.72;
const zb = (i: number) => (N - 1 - i) * GZ;
const tabY = (i: number) => SD - 10 - i * 10;
const TOPZ = zb(0) + ST;

/** A sheet's point (u across, v along the spine, w through its thickness) turned by a about the spine. */
const turn = (i: number, a: number) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    z = zb(i);
  return (u: number, v: number, w: number): Vec3 => [
    u * c - w * s,
    v,
    z + u * s + w * c,
  ];
};

function camera() {
  const C = Cam(45, 0.5, 2.75);
  const far = turn(0, (MAX * Math.PI) / 180);
  const pts: Vec3[] = [
    [-8, -3, -CT],
    [SW + 6, -3, -CT],
    [-8, SD + 3, -CT],
    [SW + 6, SD + 3, -CT],
    far(SW + 5, 0, ST),
    far(SW + 5, SD, ST),
    [-8, -3, TOPZ + 2],
  ];
  fit(C, pts, 200, 160);
  return C;
}
/** Each tab's resting centre on screen: the pointer is read against these, never against a sheet as drawn. */
const AT = (() => {
  const P = proj(camera());
  return DAYS.map((_, i): Vec2 => {
    const q = P(SW + 1, tabY(i), zb(i) + ST);
    return [Math.round(q[0]), Math.round(q[1])];
  });
})();

type Sheet = {
  el: Solid;
  tab: Solid;
  text: SVGPathElement;
  a: Spring;
  drawn: number;
};

export const figure: SkillFigure = {
  label:
    "A booklet of seven daily sheets. The sheets riffle open around the day under the pointer.",
  range: [22, 32, 42],
  tour: [AT[1]!, AT[4]!, AT[6]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let gap = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const zf = Math.sqrt(1 - C.k * C.k),
      vx = Math.sin(C.az) * zf,
      vy = Math.cos(C.az) * zf;
    const g = mk("g", {}, svg);

    // The back cover, then the spine along it: the binding every sheet turns about.
    const [co] = rings(-3, -3, SW + 4, SD + 3, 5, 1.5);
    put(solid(g), slab(P, front, co, inset(C, co, 1.4), -CT, 0));
    const [sp, spi] = rings(-8, -3, 0, SD + 3, 3, 1);
    put(solid(g), prism(P, front, sp, spi, -CT, TOPZ + 2));

    const page = rrect(0, 0, SW, SD, 3.5, 4);
    const rows: [number, number, number][] = [
      [8, 8, 26],
      [8, 17, 40],
      [8, 24, 34],
      [8, 31, 42],
      [8, 38, 22],
    ];
    // Sheets bottom to top: a sheet above always covers the one below it, however far it is turned.
    const sheets: Sheet[] = [];
    for (let i = N - 1; i >= 0; i--) {
      const tab = solid(g),
        el = solid(g),
        text = mk("path", { class: "nf lo" }, g);
      sheets[i] = {
        el,
        tab,
        text,
        a: spring(REST[i]!, { eps: 0.05 }),
        drawn: NaN,
      };
    }

    /** A thin plate on the sheet's turn: the hull of its two faces, and the edge of the face turned to you. */
    function plate(
      T: (u: number, v: number, w: number) => Vec3,
      ring: Ring,
      a: number,
      up: boolean,
    ) {
      const at = (w: number) => ring.map((q) => P(...T(q.u, q.v, w)));
      const lit = run(
        ring,
        (q) =>
          q.nu * Math.cos(a) * vx + q.nv * vy + q.nu * Math.sin(a) * C.k >= 0,
      );
      return {
        sil:
          poly(hull(at(0).concat(at(ST)))) +
          (up ? open(lit.map((q) => P(...T(q.u, q.v, ST)))) : ""),
        crease: "",
      };
    }
    function draw() {
      sheets.forEach((s, i) => {
        if (s.a.x === s.drawn) return;
        s.drawn = s.a.x;
        const a = (s.a.x * Math.PI) / 180,
          T = turn(i, a);
        const up = -Math.sin(a) * vx + Math.cos(a) * C.k > 0;
        put(
          s.tab,
          plate(
            T,
            rrect(SW - 6, tabY(i) - 4.5, SW + 5, tabY(i) + 4.5, 2.5, 3),
            a,
            up,
          ),
        );
        put(s.el, plate(T, page, a, up));
        const line = ([u, v, l]: [number, number, number]) =>
          seg(P(...T(u, v, ST)), P(...T(u + l, v, ST)));
        s.text.setAttribute("d", up ? rows.map(line).join("") : "");
      });
    }

    const loop = register(stage, (dt) => {
      let moving = false;
      for (const s of sheets) moving = stepS(s.a, dt) || moving;
      draw();
      return moving;
    });
    bag.add(loop.unregister);

    // Where along the tabs the pointer is, 0 (Monday) to 6 (Sunday); null off the booklet.
    // The tabs' span, stretched over the booklet's width, so the whole stack is a track to push along.
    const x0 = P(0, SD, 0)[0] + 24,
      x6 = P(SW, 0, 0)[0] - 24,
      ys = AT.map((q) => q[1]);
    function along([sx, sy]: Vec2): number | null {
      if (sy < Math.min(...ys) - 110 || sy > Math.max(...ys) + 50) return null;
      const p = ((sx - x0) / (x6 - x0)) * (N - 1);
      return p < -1 || p > N ? null : Math.min(N - 1, Math.max(0, p));
    }
    let act = -2;
    function aim(p: number | null) {
      const f = (d: number) => Math.exp(-(d * d) / (2 * SIGMA * SIGMA));
      sheets.forEach((s, i) => {
        let t = 0;
        if (p === null) t = REST[i]!;
        else for (let j = i; j < N - 1; j++) t += gap * f(j + 1 - p);
        s.a.t = Math.min(MAX, t);
      });
      const a = p === null ? -1 : Math.round(p);
      if (a !== act) {
        act = a;
        sheets.forEach((s, i) => {
          s.el.sil.classList.toggle("hi", i === Math.max(0, a));
          s.tab.sil.classList.toggle("hi", i === Math.max(0, a));
        });
        read.textContent = a < 0 ? "rest" : DAYS[a]!;
      }
      loop.wake();
    }
    let last: number | null = null;
    aim(null);

    bag.add(
      pointer(stage, {
        move: (q) => aim((last = along(q))),
        leave: () => aim((last = null)),
      }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        gap = v;
        aim(last);
      },
      destroy: bag.dispose,
    };
  },
};
