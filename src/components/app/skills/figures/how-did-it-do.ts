// Review results: a small chart on a plate, six rounded bars standing before a back panel ruled with three dim lines.
// The pointer's x scrubs along the row: the bar under it rises to its full value and a dashed level is read off the
// panel at its top; the others settle lower, the farther the more, a beat behind by distance. At rest the bars stand
// a little short of their values, the level sits at the tallest, and the tallest is the bright mark. The slider is how
// far the other bars settle.

import {
  Cam,
  facing,
  fit,
  prism,
  proj,
  rings,
  seg,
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

// The plate, the panel along its back and six bars, in world units: x across, y toward you, z up.
const W = 128,
  D = 36,
  BT = 5;
const PX0 = 4,
  PY0 = 3,
  PY1 = 7,
  PH = 60,
  RULES = [18, 36, 54];
const BW = 13,
  STEP = 19,
  BX0 = 11,
  BY0 = 13,
  BY1 = 26,
  ZK = 1.18;
/** Each week's value: the read-out's number and the bar's full height. */
const VAL = [24, 31, 47, 35, 40, 28];
const TOP = VAL.indexOf(Math.max(...VAL));
/** At rest a bar stands at this share of its value; the others settle by the slider times this, by distance. */
const REST = 0.84,
  BY = [0, 0.7, 0.85, 1, 1, 1],
  STAGGER = 45;

const bx = (i: number) => BX0 + i * STEP;

function camera() {
  const C = Cam(45, 0.5, 2.7);
  const pts: Vec3[] = [
    [0, 0, -BT],
    [W, 0, -BT],
    [0, D, -BT],
    [W, D, -BT],
    [PX0, PY0, PH],
    [W - PX0, PY0, PH],
    [bx(TOP), BY0, Math.max(...VAL) * ZK],
  ];
  fit(C, pts, 200, 166);
  return C;
}
/** Each bar's resting centre on screen: the pointer is matched against these, never against a bar as drawn. */
const AT = (() => {
  const P = proj(camera());
  return VAL.map((v, i): Vec2 => {
    const q = P(bx(i) + BW / 2, (BY0 + BY1) / 2, v * ZK * REST * 0.6);
    return [Math.round(q[0]), Math.round(q[1])];
  });
})();
const PITCH = AT[1]![0] - AT[0]![0];

type Bar = { el: Solid; ring: Ring; inner: Ring; h: Tween; drawn: number };

export const figure: SkillFigure = {
  label:
    "A small bar chart on a plate. The bar under the pointer rises to its full value and the others settle lower.",
  range: [0.12, 0.28, 0.44],
  tour: [AT[1]!, AT[4]!, AT[5]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let settle = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // The plate, then the panel standing on its back edge, ruled with three dim lines and the dashed level.
    const [po] = rings(0, 0, W, D, 9, 2);
    put(solid(g), slab(P, front, po, inset(C, po, 1.8), -BT, 0));
    const [wo, wi] = rings(PX0, PY0, W - PX0, PY1, 2, 0.8);
    put(solid(g), prism(P, front, wo, wi, 0, PH));
    const rule = (z: number) => seg(P(PX0 + 5, PY1, z), P(W - PX0 - 5, PY1, z));
    mk("path", { class: "nf lo", d: RULES.map(rule).join("") }, g);
    // the level: read off the panel's left edge, along it to the bar, and across to the bar's back
    const reading = (i: number, z: number) => {
      const x = bx(i) + BW / 2;
      return (
        seg(P(PX0 + 2, PY1, z), P(x, PY1, z)) + seg(P(x, PY1, z), P(x, BY0, z))
      );
    };
    const level = mk("path", { class: "nf dash" }, g);

    // The bars, far to near: along x each one is nearer than the last.
    const bars: Bar[] = VAL.map((v, i) => {
      const [ring, inner] = rings(bx(i), BY0, bx(i) + BW, BY1, 3.6, 1.1);
      return { el: solid(g), ring, inner, h: tween(v * ZK * REST), drawn: NaN };
    });
    let lead = TOP,
      levelAt = NaN;

    function draw(now: number) {
      bars.forEach((b) => {
        const h = tval(b.h, now);
        if (h === b.drawn) return;
        b.drawn = h;
        put(b.el, prism(P, front, b.ring, b.inner, 0, h));
      });
      const z = bars[lead]!.drawn;
      if (z !== levelAt) {
        levelAt = z;
        level.setAttribute("d", reading(lead, z));
      }
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !bars.every((b) => tdone(b.h, now));
    });
    bag.add(loop.unregister);

    // Hit: the bar whose resting centre is nearest the pointer's x, within the row's own height.
    const ys = AT.map((q) => q[1]);
    function hit([sx, sy]: Vec2) {
      if (sy < Math.min(...ys) - 90 || sy > Math.max(...ys) + 60) return -1;
      let a = -1,
        best = PITCH * 0.75;
      AT.forEach((q, k) => {
        const m = Math.abs(sx - q[0]);
        if (m < best) {
          best = m;
          a = k;
        }
      });
      return a;
    }
    let act = -2;
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now();
      bars.forEach((b, i) => {
        const d = Math.abs(i - (a < 0 ? TOP : a));
        const to = a < 0 ? REST : i === a ? 1 : REST - settle * BY[d]!;
        tset(b.h, Math.max(4, VAL[i]! * ZK * to), now, d * STAGGER);
        b.el.sil.classList.toggle("hi", i === (a < 0 ? TOP : a));
      });
      lead = a < 0 ? TOP : a;
      levelAt = NaN;
      read.textContent = a < 0 ? "rest" : `week ${a + 1} · ${VAL[a]}`;
      loop.wake();
    }
    choose(-1);

    bag.add(
      pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        settle = v;
        const a = act;
        act = -2;
        choose(a);
      },
      destroy: bag.dispose,
    };
  },
};
