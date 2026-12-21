// Check the claims: a sheet of six lines with a reading lens held over it, a ring on a handle. The lens follows the
// pointer across the sheet on a spring, and each line seen through it shows its mark at its end: a tick for a claim
// with a source, a dotted run for one without. At rest the lens sits over the middle lines and the sourced one under
// its centre is the bright mark. The slider is the size of the lens.

import {
  Cam,
  circ,
  clamp,
  facing,
  fit,
  hull,
  open,
  poly,
  prism,
  proj,
  ringAt,
  rrect,
  run,
  seg,
  unproj,
  type Ring,
  type Vec2,
  type Vec3,
} from "../../../../lib/hairline/iso.ts";
import {
  spring,
  stepS,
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
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// The sheet and its lines, in world units: x across, y toward you, z up. Which claims have a source is fixed.
const W = 88,
  D = 108,
  ST = 1.8,
  LX = 10,
  ROWS = [20, 33, 46, 59, 72, 85],
  LENS = [60, 50, 64, 38, 56, 46];
const SOURCED = [true, false, true, true, false, true];
/** The lens: its height, rim width and thickness, its handle's turn (radians) and length; where it rests, as seen. */
const LZ = 11,
  RIM = 3,
  RT = 1.6,
  HA = 0.5,
  HL = 17,
  REST: Vec2 = [LX + 40, ROWS[2]! + 1];
const RMAX = 24,
  X0 = LX + 6,
  X1 = LX + 58,
  PAD = 5;

/** How far toward you, on the ground, the lens sits from the spot it shows: its height, undone by the view. */
const LIFT = ((LZ - ST) * Math.sqrt(0.75)) / 0.5 / Math.SQRT2;

function camera() {
  const C = Cam(45, 0.5, 2.3);
  const pts: Vec3[] = [
    [0, 0, 0],
    [W, 0, 0],
    [0, D, 0],
    [W, D, 0],
  ];
  for (const x of [X0, X1])
    for (const y of [ROWS[0]!, ROWS[5]!]) {
      const lx = x + LIFT,
        ly = y + LIFT;
      const h = RMAX + HL;
      pts.push(
        [lx - RMAX, ly, LZ],
        [lx, ly - RMAX, LZ],
        [lx + Math.cos(HA) * h, ly + Math.sin(HA) * h, LZ],
      );
    }
  fit(C, pts, 200, 160);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  const r = (q: Vec2): Vec2 => [Math.round(q[0]), Math.round(q[1])];
  return { lines: ROWS.map((y, i) => r(P(LX + LENS[i]! * 0.6, y, ST))) };
})();

const disc = (x: number, y: number, R: number): Ring =>
  circ(R, 72).map((q) => ({ ...q, u: q.u + x, v: q.v + y }));
const smooth = (t: number) => t * t * (3 - 2 * t);

export const figure: SkillFigure = {
  label:
    "A sheet of six lines with a lens over it. Lines under the lens show a tick if sourced, a dotted mark if not.",
  range: [16, 20, RMAX],
  tour: [AT.lines[0]!, AT.lines[4]!, AT.lines[3]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let R = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    const so = rrect(0, 0, W, D, 5, 6);
    put(solid(g), slab(P, front, so, inset(C, so, 1.6), 0, ST));
    // Each line with its mark: a tick, drawn stroke by stroke, or a dotted run that grows.
    const rows = ROWS.map((y, i) => {
      const e = LX + LENS[i]! + 4;
      const line = mk(
        "path",
        { class: "nf sil", d: seg(P(LX, y, ST), P(e - 4, y, ST)) },
        g,
      );
      const mark = mk(
        "path",
        { class: SOURCED[i] ? "nf sil" : "nf sil dash" },
        g,
      );
      return { line, mark, e, y, t: tween(0) as Tween, drawn: NaN };
    });
    const markD = (i: number, m: number) => {
      const r = rows[i]!;
      if (m < 0.02) return "";
      if (!SOURCED[i]) return seg(P(r.e, r.y, ST), P(r.e + 12 * m, r.y, ST));
      // a tick in the sheet's plane, laid out along the screen's right and down so it reads upright: short, then long
      const A: Vec2 = [r.e - 1, r.y - 1],
        B: Vec2 = [A[0] + 2.4, A[1] + 0.8],
        Cc: Vec2 = [B[0] - 1.6, B[1] - 6.6];
      const k = clamp(m * 1.6, 0, 1),
        q = clamp(m * 1.6 - 0.6, 0, 1);
      const b: Vec2 = [A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k];
      const pts = [A, b];
      if (q > 0)
        pts.push([B[0] + (Cc[0] - B[0]) * q, B[1] + (Cc[1] - B[1]) * q]);
      return open(pts.map((p) => P(p[0], p[1], ST)));
    };

    // The lens: the handle, then the ring (a hole you see the sheet through), the far wall inside it and its foot.
    const lens = mk("g", {}, g);
    const handle = solid(lens);
    const ring = mk("path", { class: "sil", "fill-rule": "evenodd" }, lens);
    const wall = mk("path", { class: "fo" }, lens);
    const foot = mk("path", { class: "nf lo" }, lens);
    const rim = mk("path", { class: "nf sil" }, lens);

    const sx = spring(REST[0]),
      sy = spring(REST[1]);
    let drawn = "";
    function draw(now: number) {
      rows.forEach((r, i) => {
        const m = tval(r.t, now);
        if (m === r.drawn) return;
        r.drawn = m;
        r.mark.setAttribute("d", markD(i, smooth(m)));
      });
      const key = `${sx.x} ${sy.x} ${R}`;
      if (key === drawn) return;
      drawn = key;
      const cx = sx.x + LIFT,
        cy = sy.x + LIFT,
        z0 = LZ - RT / 2,
        z1 = LZ + RT / 2;
      const c = Math.cos(HA),
        s = Math.sin(HA),
        hw = 2.4;
      const bar = rrect(R - 2, -hw, R + HL, hw, hw, 4).map((q) => ({
        u: cx + q.u * c - q.v * s,
        v: cy + q.u * s + q.v * c,
        nu: q.nu * c - q.nv * s,
        nv: q.nu * s + q.nv * c,
      }));
      put(handle, prism(P, front, bar, null, z0 - 0.4, z1 + 0.4));
      const out = disc(cx, cy, R),
        inn = disc(cx, cy, R - RIM);
      ring.setAttribute(
        "d",
        poly(hull(ringAt(P, out, z1).concat(ringAt(P, out, z0)))) +
          poly(ringAt(P, inn, z1)),
      );
      rim.setAttribute("d", open(ringAt(P, run(out, front), z1)));
      const far = run(inn, (q) => !front(q));
      wall.setAttribute(
        "d",
        poly(ringAt(P, far, z1).concat(ringAt(P, far, z0).reverse())),
      );
      foot.setAttribute("d", open(ringAt(P, far, z0)));
    }

    const loop = register(stage, (dt, now) => {
      const a = stepS(sx, dt),
        b = stepS(sy, dt);
      draw(now);
      return a || b || !rows.every((r) => tdone(r.t, now));
    });
    bag.add(loop.unregister);

    // Which lines are under the lens: read from where it is headed (the springs' targets), never where it is drawn.
    let pick = -2,
      here = false;
    function aim(x: number, y: number, on: boolean) {
      here = on;
      sx.t = clamp(x, X0, X1);
      sy.t = clamp(y, ROWS[0]! - PAD, ROWS[5]! + PAD);
      const now = performance.now(),
        Rin = R - RIM;
      let best = -1,
        bd = 1e9;
      rows.forEach((r, i) => {
        const dy = Math.abs(r.y - sy.t),
          dx = Math.max(0, LX - sx.t, sx.t - (r.e - 4));
        const under = Math.hypot(dx, dy) < Rin - 1;
        tset(r.t, under ? 1 : 0, now, under ? 0 : 60);
        if (under && dy < bd) {
          bd = dy;
          best = i;
        }
      });
      if (best !== pick || !here) {
        pick = best;
        rows.forEach((r, i) => {
          r.line.classList.toggle("hi", i === best);
          r.mark.classList.toggle("hi", i === best);
        });
      }
      read.textContent = !here
        ? "rest"
        : best < 0
          ? "margin"
          : SOURCED[best]
            ? "sourced"
            : "unsure";
      loop.wake();
    }
    aim(REST[0], REST[1], false);

    bag.add(
      pointer(stage, {
        move: ([px, py]) => {
          const [x, y] = unproj(C, px, py, ST);
          aim(x, y, true);
        },
        leave: () => aim(REST[0], REST[1], false),
      }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        R = v;
        aim(sx.t, sy.t, here);
      },
      destroy: bag.dispose,
    };
  },
};
