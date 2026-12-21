// Write a post from notes: a page with five sticky notes scattered round it, each floating at its own small height.
// As the pointer nears the page the notes fly in, the one nearest the page first, each stretching as it lands into a
// rule line of the post; moving away sends them back out, the last in first. At rest the notes hang round the empty
// page and the one that goes in first is the bright mark. The slider is how high the notes float.

import {
  Cam,
  clamp,
  facing,
  fit,
  lerp,
  prism,
  proj,
  rrect,
  seg,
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

// The page in world units: x across, y toward you, z up. Its title rule, then the five lines the notes become.
const W = 92,
  D = 116,
  PT = 1.8,
  LX = 12,
  ROWS = [36, 50, 64, 78, 92],
  LENS = [68, 52, 62, 38, 56];
/** The notes, in the order they go in: centre, share of the float height, and how far each is turned (degrees). */
const NOTES = [
  { x: W + 17, y: 44, h: 0.5, a: -12 },
  { x: -17, y: 40, h: 0.8, a: 10 },
  { x: 48, y: -17, h: 1, a: 18 },
  { x: 30, y: D + 17, h: 0.35, a: -9 },
  { x: W + 15, y: D - 8, h: 0.7, a: 7 },
];
/** A note's half side and thickness, how high it arcs on the way, the stagger, and world units per note of nearness. */
const HN = 8.5,
  NT = 1.2,
  ARC = 9,
  STEP = 55,
  NEAR = 8,
  IN = 22,
  TOP = 18;

function camera() {
  const C = Cam(45, 0.5, 2.1);
  const pts: Vec3[] = [
    [0, 0, 0],
    [W, 0, 0],
    [0, D, 0],
    [W, D, 0],
  ];
  for (const n of NOTES) {
    for (const [dx, dy] of [
      [-12, -12],
      [12, -12],
      [-12, 12],
      [12, 12],
    ])
      pts.push([n.x + dx!, n.y + dy!, TOP + 2]);
  }
  fit(C, pts, 200, 160);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  const r = (q: Vec2): Vec2 => [Math.round(q[0]), Math.round(q[1])];
  return {
    page: r(P(W / 2, D / 2, PT)),
    notes: NOTES.map((n) => r(P(n.x, n.y, n.h * 12))),
  };
})();

/** A ring turned by a (radians) about (cx, cy), normals with it. */
const turn = (ring: Ring, cx: number, cy: number, a: number): Ring => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return ring.map((q) => ({
    u: cx + (q.u - cx) * c - (q.v - cy) * s,
    v: cy + (q.u - cx) * s + (q.v - cy) * c,
    nu: q.nu * c - q.nv * s,
    nv: q.nu * s + q.nv * c,
  }));
};
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

type Note = {
  g: SVGGElement;
  foot: SVGPathElement;
  el: Solid;
  glue: SVGPathElement;
  line: SVGPathElement;
  t: Tween;
  drawn: number;
  key: number;
};

export const figure: SkillFigure = {
  label:
    "A page with five sticky notes round it. As the pointer nears, the notes fly in and become its lines.",
  range: [6, 12, 18],
  tour: [AT.notes[2]!, AT.notes[0]!, AT.page, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let float = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);
    const feet = mk("g", {}, g);

    // The page: a thin sheet with its title rule; the notes go over it.
    const po = rrect(0, 0, W, D, 5, 6);
    put(solid(g), slab(P, front, po, inset(C, po, 1.6), 0, PT));
    mk(
      "path",
      { class: "nf lo", d: seg(P(LX, 20, PT), P(LX + 42, 20, PT)) },
      g,
    );
    const over = mk("g", {}, g);

    const notes: Note[] = NOTES.map(() => {
      const ng = mk("g", {}, over);
      return {
        g: ng,
        foot: mk("path", { class: "nf lo dash" }, feet),
        el: solid(ng),
        glue: mk("path", { class: "nf lo" }, ng),
        line: mk("path", { class: "nf sil" }, ng),
        t: tween(0),
        drawn: NaN,
        key: 0,
      };
    });

    function draw(now: number) {
      notes.forEach((n, i) => {
        const t = tval(n.t, now);
        n.key = 0;
        const N = NOTES[i]!,
          len = LENS[i]!,
          row = ROWS[i]!;
        const e = smooth((t - 0.4) / 0.6);
        const cx = lerp(N.x, LX + len / 2, t),
          cy = lerp(N.y, row, t);
        const z = lerp(N.h * float, PT, t) + Math.sin(Math.PI * t) * ARC;
        n.key = (cx + cy) * 0.61 + z * 0.5;
        if (t === n.drawn) return;
        n.drawn = t;
        if (t > 0.995) {
          for (const el of [n.el.sil, n.el.cr, n.glue, n.foot])
            el.setAttribute("d", "");
          n.line.setAttribute("d", seg(P(LX, row, PT), P(LX + len, row, PT)));
          return;
        }
        n.line.setAttribute("d", "");
        const hu = lerp(HN, len / 2, e),
          hv = lerp(HN, 0.7, e),
          th = lerp(NT, 0.4, e);
        const a = (N.a * Math.PI * (1 - t)) / 180;
        const ring = turn(
          rrect(cx - hu, cy - hv, cx + hu, cy + hv, Math.min(2, hv), 4),
          cx,
          cy,
          a,
        );
        const b = 1.2,
          lip = rrect(cx - hu + b, cy - hv + b, cx + hu - b, cy + hv - b, 1, 4);
        const inner = hv > 3 ? turn(lip, cx, cy, a) : null;
        put(n.el, prism(P, front, ring, inner, z, z + th));
        n.foot.setAttribute(
          "d",
          t < 0.5 ? prism(P, front, ring, null, 0, 0).sil : "",
        );
        // the glue strip along the note's far edge, until it stretches
        const gv = cy - hv + 3.4,
          c = Math.cos(a),
          s = Math.sin(a);
        const at = (u: number): Vec2 =>
          P(
            cx + (u - cx) * c - (gv - cy) * s,
            cy + (u - cx) * s + (gv - cy) * c,
            z + th,
          );
        n.glue.setAttribute(
          "d",
          e < 0.15 ? seg(at(cx - hu + 1.6), at(cx + hu - 1.6)) : "",
        );
      });
      // far to near: a note in flight passes over the lines already down
      const order = notes.slice().sort((p, q) => p.key - q.key);
      if (order.some((n, k) => over.children[k] !== n.g))
        order.forEach((n) => over.appendChild(n.g));
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !notes.every((n) => tdone(n.t, now));
    });
    bag.add(loop.unregister);

    // Nearness: where the pointer meets the ground, which never moves, and how far that is from the page.
    function near([sx, sy]: Vec2) {
      const [x, y] = unproj(C, sx, sy, 0);
      const d = Math.hypot(
        Math.max(0, IN - x, x - W + IN),
        Math.max(0, IN - y, y - D + IN),
      );
      return clamp(Math.round(5 - d / NEAR), 0, 5);
    }
    let count = -1;
    function choose(n: number, here: boolean) {
      const now = performance.now(),
        was = Math.max(0, count);
      notes.forEach((m, i) => {
        const inn = i < n;
        // the edge of the change goes first, the rest follow by their distance from it
        const delay = inn
          ? Math.max(0, i - was) * STEP
          : Math.max(0, was - 1 - i) * STEP;
        tset(m.t, inn ? 1 : 0, now, delay);
        const hi = i === Math.max(0, n - 1);
        m.el.sil.classList.toggle("hi", hi);
        m.line.classList.toggle("hi", hi);
      });
      count = n;
      read.textContent = !here
        ? "rest"
        : n === 0
          ? "no notes in"
          : n === 1
            ? "1 note in"
            : `${n} notes in`;
      loop.wake();
    }
    choose(0, false);

    bag.add(
      pointer(stage, {
        move: (p) => choose(near(p), true),
        leave: () => choose(0, false),
      }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        float = v;
        notes.forEach((n) => {
          n.drawn = NaN;
        });
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
