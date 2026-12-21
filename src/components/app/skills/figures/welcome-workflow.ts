// Welcome workflow: four round stepping stones laid in an L on a plate, spaced by the days between the emails, and a
// token that hops along the path to the stone nearest the pointer, leaving a drawn trail on the dashed links behind it.
// At rest the token sits on the first stone and is the bright mark. The slider is how high the token hops.

import {
  Cam,
  circ,
  clamp,
  facing,
  fit,
  open,
  prism,
  proj,
  type Ring,
  type Vec2,
  type Vec3,
} from "../../../../lib/hairline/iso.ts";
import { tdone, tval, tween } from "../../../../lib/hairline/motion.ts";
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

// The stones, in world units: x across, y toward you, z up. The gaps follow the days, 2, 3 and 4, at K a day.
const K = 15,
  DAYS = [0, 2, 5, 9];
const STONES: Vec2[] = [
  [0, 0],
  [2 * K, 0],
  [5 * K, 0],
  [5 * K, 4 * K],
];
const H = [3.2, 4.4, 3.6, 5.2],
  R = 10,
  TR = 5.4,
  TH = 4.2,
  HOP_MAX = 10;
const PX0 = -21,
  PY0 = -21,
  PX1 = 5 * K + 21,
  PY1 = 4 * K + 21,
  PT = 4;

const at = (s: number) => {
  const i = clamp(Math.floor(s), 0, STONES.length - 2),
    f = clamp(s - i, 0, 1);
  const a = STONES[i]!,
    b = STONES[i + 1]!;
  return {
    x: a[0] + (b[0] - a[0]) * f,
    y: a[1] + (b[1] - a[1]) * f,
    z: H[i]! + (H[i + 1]! - H[i]!) * f,
    f,
  };
};
const disc = (cx: number, cy: number, r: number, n = 48): Ring =>
  circ(r, n).map((q) => ({ ...q, u: q.u + cx, v: q.v + cy }));

function camera() {
  const C = Cam(45, 0.5, 2.0);
  const pts: Vec3[] = [
    [PX0, PY0, -PT],
    [PX1, PY0, -PT],
    [PX0, PY1, -PT],
    [PX1, PY1, -PT],
  ];
  for (let i = 0; i < 3; i++) {
    const m = at(i + 0.5);
    pts.push([m.x, m.y, m.z + HOP_MAX + TH]);
  }
  fit(C, pts, 200, 160);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  return STONES.map(([x, y], i) => {
    const q = P(x, y, H[i]!);
    return [Math.round(q[0]), Math.round(q[1])] as [number, number];
  });
})();

export const figure: SkillFigure = {
  label:
    "Four stepping stones in an L, one for each email. A token hops along the path to the stone nearest the pointer.",
  range: [3, 6, HOP_MAX],
  tour: [AT[2]!, AT[3]!, AT[1]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let hop = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // The plate, then the path on it: dashed links all the way, and the trail drawn solid as far as the token went.
    const [po] = lid(PX0, PY0, PX1, PY1, 16, 2);
    put(solid(g), slab(P, front, po, inset(C, po, 1.8), -PT, 0));
    mk(
      "path",
      { class: "nf dash", d: open(STONES.map(([x, y]) => P(x, y, 0))) },
      g,
    );
    const trail = mk("path", { class: "nf sil" }, g);
    // Stones, far to near (the path runs away from the eye only at its start, so index order is depth order).
    STONES.forEach(([x, y], i) =>
      put(
        solid(g),
        prism(P, front, disc(x, y, R), disc(x, y, R - 1.6), 0, H[i]!),
      ),
    );
    const token = solid(g);
    token.sil.classList.add("hi");
    const ring = circ(TR, 32),
      inner = circ(TR - 1.1, 32);

    const pos = tween(0);
    let drawn = NaN;
    function draw(now: number) {
      const s = tval(pos, now);
      if (s === drawn) return;
      drawn = s;
      const q = at(s),
        z = q.z + hop * Math.sin(Math.PI * q.f);
      const pts: Vec2[] = STONES.slice(0, Math.floor(s) + 1).map(([x, y]) =>
        P(x, y, 0),
      );
      if (s % 1 > 0.001) pts.push(P(q.x, q.y, 0));
      trail.setAttribute("d", open(pts));
      const shift = (r: Ring) =>
        r.map((p) => ({ ...p, u: p.u + q.x, v: p.v + q.y }));
      put(token, prism(P, front, shift(ring), shift(inner), z, z + TH));
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !tdone(pos, now);
    });
    bag.add(loop.unregister);

    // Hit: the stones' resting tops on screen, nearest wins; the token's flight never moves them.
    function hit([sx, sy]: Vec2) {
      let a = 0,
        best = Infinity;
      AT.forEach((p, k) => {
        const d = Math.hypot(sx - p[0], (sy - p[1]) * 1.6);
        if (d < best) {
          best = d;
          a = k;
        }
      });
      return a;
    }
    let act = -2;
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now(),
        to = Math.max(0, a);
      // A longer way takes longer: the walk is paced per link, not squeezed into one fixed ease.
      if (pos.to !== to) {
        const from = tval(pos, now);
        Object.assign(pos, {
          from,
          to,
          t0: now,
          dur: 420 + 280 * Math.abs(to - from),
        });
      }
      read.textContent = a < 0 ? "rest" : `day ${DAYS[a]}`;
      loop.wake();
    }
    choose(-1);

    bag.add(
      pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        hop = v;
        drawn = NaN;
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
