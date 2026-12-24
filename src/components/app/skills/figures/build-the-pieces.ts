// Create campaign content: four of a campaign's pieces lying on one tray: an email (an envelope with its flap), a form (a board
// of fields and a button), a page (a tall thin sheet with a picture and lines) and a post (a square card with a round
// avatar over its picture). The one under the pointer lifts and turns a little to face you, a dashed footprint left
// where it lay; the others step back and apart, a beat behind by distance. At rest the email is the bright mark and
// the pieces lie a little askew. The slider is the lift.

import {
  Cam,
  circ,
  facing,
  fit,
  open,
  poly,
  proj,
  rings,
  ringAt,
  rrect,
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

type Mark = { pts: Vec2[]; closed?: boolean };
type Kind = {
  name: string;
  w: number;
  d: number;
  h: number;
  r: number;
  marks: Mark[];
};
const box = (
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  r = 1.2,
): Mark => ({
  pts: rrect(u0, v0, u1, v1, r, 2).map((q) => [q.u, q.v]),
  closed: true,
});
const line = (u0: number, v0: number, u1: number, v1: number): Mark => ({
  pts: [
    [u0, v0],
    [u1, v1],
  ],
});
const ring = (u: number, v: number, r: number): Mark => ({
  pts: circ(r, 20).map((q) => [q.u + u, q.v + v]),
  closed: true,
});

// Each piece in its own units, centred on its middle: width across x, depth down y, thickness, corner, lid marks.
const KINDS: Kind[] = [
  {
    name: "email",
    w: 30,
    d: 21,
    h: 3.2,
    r: 2.5,
    marks: [
      {
        pts: [
          [-13, -8.5],
          [0, 1.5],
          [13, -8.5],
        ],
      },
      line(-13, 8.5, -3.5, 0),
      line(13, 8.5, 3.5, 0),
    ],
  },
  {
    name: "form",
    w: 26,
    d: 32,
    h: 4.2,
    r: 3.5,
    marks: [
      box(-9, -12, 9, -7.5),
      box(-9, -4.5, 9, 0),
      box(-9, 3, 9, 7.5),
      box(-9, 10.5, 0, 13.5, 1.5),
    ],
  },
  {
    name: "page",
    w: 24,
    d: 36,
    h: 1.6,
    r: 2,
    marks: [
      line(-8, -14, 4, -14),
      box(-8, -10.5, 8, 1.5),
      line(-8, 5.5, 8, 5.5),
      line(-8, 9, 8, 9),
      line(-8, 12.5, 2, 12.5),
    ],
  },
  {
    name: "post",
    w: 28,
    d: 28,
    h: 2.6,
    r: 3.5,
    marks: [
      ring(-8, -8, 3),
      line(-3, -9, 7, -9),
      line(-3, -6.5, 3, -6.5),
      box(-10, -2, 10, 10),
    ],
  },
];
const GAP = 7,
  M = 6,
  BT = 5,
  CY = 31,
  D = 62;
const CX = KINDS.reduce<number[]>(
  (a, k, i) => [
    ...a,
    i ? a[i - 1] + KINDS[i - 1].w / 2 + GAP + k.w / 2 : M + k.w / 2,
  ],
  [],
);
const W = CX[3] + KINDS[3].w / 2 + M;
/** Each piece's yaw at rest (a little askew), the turn toward you when picked, and how far the others step. */
const REST_YAW = [-5, 4, -2, 6],
  TURN = -18,
  BACK = 7,
  APART = 3,
  FALL = [1, 0.55, 0.3, 0.15],
  STEP = 50;
const MAXLIFT = 18,
  HIT = 52;
const rad = (d: number) => (d * Math.PI) / 180;

function camera() {
  const C = Cam(45, 0.5, 2.2);
  const pts: Vec3[] = [
    [0, 0, -BT],
    [W, 0, -BT],
    [0, D, -BT],
    [W, D, -BT],
  ];
  KINDS.forEach((k, i) =>
    pts.push(
      [CX[i] - k.w / 2, CY - k.d / 2, MAXLIFT + 5],
      [CX[i] + k.w / 2, CY - k.d / 2, MAXLIFT + 5],
    ),
  );
  fit(C, pts, 200, 160);
  return C;
}
const CAM = camera();
/** Each piece's resting middle on screen: what the pointer is tested against, and where the tour stops. */
const AT = (() => {
  const P = proj(CAM);
  return KINDS.map((k, i): [number, number] => {
    const q = P(CX[i], CY, k.h);
    return [Math.round(q[0]), Math.round(q[1])];
  });
})();

type Piece = {
  k: Kind;
  base: Ring;
  inner: Ring;
  foot: SVGPathElement;
  el: Solid;
  marks: SVGPathElement;
  z: Tween;
  yaw: Tween;
  dx: Tween;
  dy: Tween;
  key: string;
};

export const figure: SkillFigure = {
  label:
    "An email, a form, a page and a post on one tray. The one under the pointer lifts and turns to face you.",
  range: [7, 12, MAXLIFT],
  tour: [AT[1], AT[3], AT[2], null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let lift = value;
    const C = CAM,
      P = proj(C),
      front = facing(C);

    const [to] = rings(0, 0, W, D, 9, 2);
    put(solid(svg), slab(P, front, to, inset(C, to, 1.8), -BT, 0));

    // Far to near: each piece's footprint guide first, then the piece, then its lid marks.
    const pieces: Piece[] = KINDS.map((k, i) => {
      const base = rrect(-k.w / 2, -k.d / 2, k.w / 2, k.d / 2, k.r, 6);
      return {
        k,
        base,
        inner: inset(C, base, 1.1),
        foot: mk("path", { class: "nf dash" }, svg),
        el: solid(svg),
        marks: mk("path", { class: "nf lo" }, svg),
        z: tween(0),
        yaw: tween(REST_YAW[i]),
        dx: tween(0),
        dy: tween(0),
        key: "",
      };
    });

    function draw(now: number) {
      pieces.forEach((p, i) => {
        const z = tval(p.z, now) * lift,
          a = rad(tval(p.yaw, now)),
          x = CX[i] + tval(p.dx, now),
          y = CY + tval(p.dy, now);
        const key = `${z}|${a}|${x}|${y}`;
        if (key === p.key) return;
        p.key = key;
        const c = Math.cos(a),
          s = Math.sin(a);
        const at = (u: number, v: number): [number, number] => [
          x + u * c - v * s,
          y + u * s + v * c,
        ];
        const turn = (r: Ring): Ring =>
          r.map((q) => {
            const [u, v] = at(q.u, q.v);
            return { u, v, nu: q.nu * c - q.nv * s, nv: q.nu * s + q.nv * c };
          });
        const top = z + p.k.h;
        put(p.el, slab(P, front, turn(p.base), turn(p.inner), z, top));
        p.marks.setAttribute(
          "d",
          p.k.marks
            .map((m) => {
              const pts = m.pts.map(([u, v]) => {
                const w = at(u, v);
                return P(w[0], w[1], top);
              });
              return m.closed ? poly(pts) : open(pts);
            })
            .join(""),
        );
        // where it lay, dashed on the tray, while it is up
        const rest = rad(REST_YAW[i]),
          rc = Math.cos(rest),
          rs = Math.sin(rest);
        const foot = p.base.map((q) => ({
          ...q,
          u: CX[i] + q.u * rc - q.v * rs,
          v: CY + q.u * rs + q.v * rc,
        }));
        p.foot.setAttribute("d", z > 1.5 ? poly(ringAt(P, foot, 0)) : "");
      });
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !pieces.every(
        (p) =>
          tdone(p.z, now) &&
          tdone(p.yaw, now) &&
          tdone(p.dx, now) &&
          tdone(p.dy, now),
      );
    });
    bag.add(loop.unregister);

    // Hit: the resting middles on screen, never where a lifted piece is drawn now.
    let act = -2;
    function hit([sx, sy]: [number, number]) {
      let a = -1,
        best = HIT;
      AT.forEach((q, i) => {
        const m = Math.hypot(sx - q[0], (sy - q[1]) * 1.3);
        if (m < best) {
          best = m;
          a = i;
        }
      });
      return a;
    }
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now(),
        lit = a < 0 ? 0 : a;
      pieces.forEach((p, i) => {
        const d = a < 0 ? 0 : Math.abs(i - a),
          f = a < 0 || i === a ? 0 : FALL[d];
        tset(p.z, i === a ? 1 : 0, now, d * STEP);
        tset(p.yaw, i === a ? TURN : REST_YAW[i], now, d * STEP);
        tset(p.dx, f * APART * Math.sign(i - a), now, d * STEP);
        tset(p.dy, -f * BACK, now, d * STEP);
        p.el.sil.classList.toggle("hi", i === lit);
        p.marks.setAttribute("class", i === lit ? "nf sil" : "nf lo");
      });
      read.textContent = a < 0 ? "rest" : KINDS[a].name;
      loop.wake();
    }
    choose(-1);

    bag.add(
      pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        lift = v;
        pieces.forEach((p) => {
          p.key = "";
        });
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
