// Create a skill: a base tile with the dashed outline of a block standing on it, the skill still to be written. As the
// pointer comes closer to the tile, layers drop into the outline one by one and stack up, more the closer, until the
// block is whole; as it backs away the top layers lift off again. At rest one layer lies in the outline and the
// outline is the bright mark. The slider is how many layers make a whole block.

import {
  Cam,
  clamp,
  facing,
  fit,
  hull,
  open,
  poly,
  proj,
  ringAt,
  rings,
  run,
} from "../../../../lib/hairline/iso.ts";
import type { Vec2, Vec3 } from "../../../../lib/hairline/iso.ts";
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
  type Solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// World units: the tile from 0 to T, the block's footprint inset by B, H tall; layers fall from DROP above their place.
const T = 76,
  TT = 7,
  B = 16,
  H = 36,
  GAP = 0.7,
  DROP = 10,
  MAXN = 8,
  STAGGER = 50;
/** The pointer's reach, in viewBox units from the block's axis on screen: every layer inside NEAR, one past FAR. */
const NEAR = 30,
  FAR = 200;

function camera() {
  const C = Cam(45, 0.5, 2.45);
  const pts: Vec3[] = [
    [0, 0, -TT],
    [T, 0, -TT],
    [0, T, -TT],
    [T, T, -TT],
    [B, B, H + DROP],
    [T - B, B, H + DROP],
  ];
  fit(C, pts, 200, 160);
  return C;
}
/** Resting screen points: the tile's middle, and two points further off. */
const AT = (() => {
  const P = proj(camera());
  const q = (x: number, y: number, z: number): [number, number] => {
    const p = P(x, y, z);
    return [Math.round(p[0]), Math.round(p[1])];
  };
  return {
    tile: q(T / 2, T / 2, H / 2),
    near: q(T - 4, T - 4, 0),
    far: q(4, T + 30, 0),
  };
})();
/** The block's axis on screen: the y of the outline's top and of the tile's middle; it is upright, at AT.tile's x. */
const AXIS = (() => {
  const P = proj(camera());
  return [P(T / 2, T / 2, H)[1], P(T / 2, T / 2, 0)[1]] as const;
})();

type Layer = { el: Solid; drop: Tween; drawn: number; shown: boolean };

export const figure: SkillFigure = {
  label:
    "A tile with the dashed outline of a block on it. The closer the pointer, the more layers stack inside.",
  range: [3, 5, MAXN],
  tour: [AT.far, AT.near, AT.tile, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let n = Math.round(value);
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // The tile, the block's seat on it, then the outline, dashed, laid down before the layers so they cover it.
    const [to] = rings(0, 0, T, T, 11, 2);
    put(solid(g), slab(P, front, to, inset(C, to, 2), -TT, 0));
    const [ring, inner] = rings(B, B, T - B, T - B, 7, 1.4);
    const [seat] = rings(B - 2.5, B - 2.5, T - B + 2.5, T - B + 2.5, 9, 0);
    mk("path", { class: "nf lo", d: poly(ringAt(P, seat, 0)) }, g);
    const outline = mk("path", { class: "nf dash" }, g);
    outline.setAttribute(
      "d",
      poly(hull(ringAt(P, ring, 0).concat(ringAt(P, ring, H)))) +
        open(ringAt(P, run(ring, front), H)),
    );
    const layers: Layer[] = Array.from({ length: MAXN }, (_, i) => ({
      el: solid(g),
      drop: tween(i ? 1 : 0),
      drawn: NaN,
      shown: true,
    }));

    function draw(now: number) {
      const t = (H - GAP * (n - 1)) / n;
      layers.forEach((l, i) => {
        const d = tval(l.drop, now),
          show = i < n && d < 0.999;
        const base = i * (t + GAP),
          z = base + d * (H + DROP - base);
        if (!show) {
          if (l.shown) {
            put(l.el, { sil: "", crease: "" });
            l.shown = false;
            l.drawn = NaN;
          }
          return;
        }
        if (z === l.drawn && l.shown) return;
        l.drawn = z;
        l.shown = true;
        put(l.el, slab(P, front, ring, inner, z, z + t));
      });
    }

    // How full the block is, in layers: a spring, since the pointer's distance moves every frame.
    const fill = spring(1);
    let count = 1,
      on = false;
    function settle(now: number) {
      const c = clamp(Math.round(fill.x), 1, n);
      if (c === count) return;
      const was = count;
      count = c;
      layers.forEach((l, i) => {
        // new layers drop in after the one below them; leaving ones lift off from the top down
        const into = i < c ? 0 : 1;
        tset(
          l.drop,
          into,
          now,
          into === 0
            ? Math.max(0, i - was) * STAGGER
            : Math.max(0, was - 1 - i) * STAGGER,
        );
      });
      mark();
    }
    function mark() {
      outline.classList.toggle("hi", !on);
      layers.forEach((l, i) =>
        l.el.sil.classList.toggle("hi", on && i === count - 1),
      );
      read.textContent = on ? `layer ${count}` : "rest";
    }
    mark();

    const loop = register(stage, (dt, now) => {
      const moving = stepS(fill, dt);
      settle(now);
      draw(now);
      return moving || !layers.every((l) => tdone(l.drop, now));
    });
    bag.add(loop.unregister);

    // Hit: how far the pointer is from the block's axis as it stands at rest on screen, the line from the tile's middle
    // up to the outline's top; nothing here moves it. Up and down count more, as the 2:1 view halves them.
    function move([sx, sy]: Vec2) {
      const dy = sy < AXIS[1] ? Math.min(0, sy - AXIS[0]) : sy - AXIS[1],
        d = Math.hypot(sx - AT.tile[0], dy * 1.4);
      on = true;
      fill.t = 1 + (n - 1) * clamp((FAR - d) / (FAR - NEAR), 0, 1);
      mark();
      loop.wake();
    }
    function leave() {
      on = false;
      fill.t = 1;
      mark();
      loop.wake();
    }
    bag.add(pointer(stage, { move, leave }));
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        n = Math.round(v);
        layers.forEach((l) => (l.drawn = NaN));
        count = 0;
        if (on) fill.t = clamp(fill.t, 1, n);
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
