// Clean a list: a board of eight address rows, waiting above it out of line, at uneven heights and ragged ends. Two
// are bad: their address line is broken (dashed). The pointer scrubs down the list: every row up to the one under it
// is checked, outward from the pointer. A good row settles into line, level with the rest, and a dot fills its box;
// a bad row sinks toward the board, flat, its outline dashed. Rows below the pointer wait. At rest nothing is checked
// and the first bad row is the bright mark. The slider is how far a bad row sinks.

import {
  Cam,
  facing,
  fit,
  poly,
  proj,
  ringAt,
  rings,
  rrect,
  seg,
  unproj,
} from "../../../../lib/hairline/iso.ts";
import type {
  Projector,
  Ring,
  Vec2,
  Vec3,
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
  flatDot,
  mk,
  place,
  pointer,
  put,
  register,
  solid,
  type Solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// World units: x along a row, y down the list (toward you), z up.
const N = 8,
  PITCH = 11.5,
  RD = 8.5,
  M = 9,
  W = 84,
  D = M * 2 + (N - 1) * PITCH + RD,
  BT = 5;
const RX0 = 10,
  RX1 = W - 10,
  RH = 2.6,
  LEVEL = 3;
/** How each row waits: its height above the level and how far out of line; which are bad; each address's length. */
const WAIT = [4.5, 1.5, 6.5, 3, 0.8, 5.5, 2.2, 4],
  SHIFT = [2.5, -3.5, 1.5, -1.5, 3.5, -2.5, 1, -3];
const BAD = [false, false, true, false, false, true, false, false];
const ADDR = [0.62, 0.46, 0.72, 0.55, 0.4, 0.66, 0.5, 0.58];
const STAGGER = 40,
  BOX = 2.4,
  DOT = 1.1;
const rowY = (i: number) => M + i * PITCH;

function camera() {
  const C = Cam(45, 0.5, 2.2);
  const top = LEVEL + RH + Math.max(...WAIT);
  const pts: Vec3[] = [
    [0, 0, -BT],
    [W, 0, -BT],
    [0, D, -BT],
    [W, D, -BT],
    [RX0 - 4, rowY(0), top],
    [RX1 + 4, rowY(0), top],
  ];
  fit(C, pts, 200, 160);
  return C;
}
/** Resting screen points: the middle of each row's lid at the level. */
const AT = (() => {
  const P = proj(camera());
  return Array.from({ length: N }, (_, i) => {
    const q = P((RX0 + RX1) / 2, rowY(i) + RD / 2, LEVEL + RH);
    return [Math.round(q[0]), Math.round(q[1])] as [number, number];
  });
})();

type Row = {
  y: number;
  len: number;
  bad: boolean;
  el: Solid;
  ring: Ring;
  inner: Ring;
  box: Ring;
  lines: SVGPathElement;
  addr: SVGPathElement;
  dot: SVGEllipseElement;
  z: Tween;
  h: Tween;
  dx: Tween;
  mark: Tween;
  drawn: string;
};

export const figure: SkillFigure = {
  label:
    "Eight address rows, two bad. Scrubbing down checks them: good rows fall into line, bad ones sink flat.",
  range: [1, 2, LEVEL],
  tour: [AT[1]!, AT[3]!, AT[6]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let sink = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    const [bo] = rings(0, 0, W, D, 9, 2);
    put(solid(g), slab(P, front, bo, inset(C, bo, 1.8), -BT, 0));
    // Rows far to near; each carries its box and address line, and the dot that fills the box once it's checked good.
    const rows: Row[] = WAIT.map((w, i) => {
      const y = rowY(i),
        [ring, inner] = rings(RX0, y, RX1, y + RD, 3.2, 1.1),
        cy = y + RD / 2;
      return {
        y,
        len: ADDR[i]!,
        bad: BAD[i]!,
        el: solid(g),
        ring,
        inner,
        box: rrect(RX0 + 3, cy - BOX, RX0 + 3 + 2 * BOX, cy + BOX, 1, 3),
        lines: mk("path", { class: "nf" }, g),
        addr: mk("path", { class: BAD[i] ? "nf dash" : "nf" }, g),
        dot: flatDot(g, C, DOT, "dot m"),
        z: tween(LEVEL + w),
        h: tween(RH),
        dx: tween(SHIFT[i]!),
        mark: tween(0),
        drawn: "",
      };
    });

    function draw(now: number) {
      for (const r of rows) {
        const z = tval(r.z, now),
          h = tval(r.h, now),
          dx = tval(r.dx, now),
          m = tval(r.mark, now);
        const key = `${z} ${h} ${dx} ${m}`;
        if (key === r.drawn) continue;
        r.drawn = key;
        const Q: Projector = (x, y, zz) => P(x + dx, y, zz);
        put(r.el, slab(Q, front, r.ring, h > 0.8 ? r.inner : null, z, z + h));
        const t = z + h,
          cy = r.y + RD / 2,
          x0 = RX0 + 3 + 2 * BOX + 3.5;
        r.lines.setAttribute("d", h > 0.8 ? poly(ringAt(Q, r.box, t)) : "");
        r.addr.setAttribute(
          "d",
          seg(Q(x0, cy, t), Q(x0 + (RX1 - 4 - x0) * r.len, cy, t)),
        );
        r.dot.setAttribute("rx", (DOT * C.S * m).toFixed(2));
        r.dot.setAttribute("ry", (DOT * C.S * C.k * m).toFixed(2));
        place(r.dot, Q(RX0 + 3 + BOX, cy, t));
      }
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !rows.every(
        (r) =>
          tdone(r.z, now) &&
          tdone(r.h, now) &&
          tdone(r.dx, now) &&
          tdone(r.mark, now),
      );
    });
    bag.add(loop.unregister);

    // Hit: the pointer on the plane of the level lids, which never moves; the row is where it lands down the list.
    function hit([sx, sy]: Vec2) {
      const [x, y] = unproj(C, sx, sy, LEVEL + RH);
      if (x < -6 || x > W + 6 || y < M - 5 || y > D - M + 5) return -1;
      return Math.max(
        0,
        Math.min(N - 1, Math.floor((y - M + (PITCH - RD) / 2) / PITCH)),
      );
    }
    let act = -2;
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now();
      rows.forEach((r, i) => {
        const done = a >= 0 && i <= a,
          gone = done && r.bad,
          delay = a >= 0 ? Math.abs(i - a) * STAGGER : 0;
        tset(
          r.z,
          gone ? LEVEL - sink : done ? LEVEL : LEVEL + WAIT[i]!,
          now,
          delay,
        );
        tset(r.h, gone ? 0.3 : RH, now, delay);
        tset(r.dx, done ? 0 : SHIFT[i]!, now, delay);
        tset(r.mark, done && !r.bad ? 1 : 0, now, delay + (done ? 180 : 0));
        // the bright mark: the row under the pointer, or the first bad row at rest
        const hi = a < 0 ? i === BAD.indexOf(true) : i === a;
        r.el.sil.classList.toggle("hi", hi);
        r.el.sil.classList.toggle("dash", gone);
        r.addr.classList.toggle("lo", gone);
      });
      read.textContent = a < 0 ? "rest" : `row ${a + 1}`;
      loop.wake();
    }
    choose(-1);

    bag.add(
      pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        sink = v;
        const a = act;
        act = -2;
        choose(a);
      },
      destroy: bag.dispose,
    };
  },
};
