// Write a lead magnet: a step booklet, a cover over four pages cut longer and longer, so each page shows as a tab.
// The tab under the pointer opens the booklet there: the sheets above it lift on the spine, fanned, the nearest first
// and the rest a beat behind, and the page shows its lines. Over the cover, the cover tilts open a little. At rest the
// cover is ajar and its silhouette is the bright mark: the thing someone trades their email for. The slider is how
// high the sheets lift.

import {
  Cam,
  facing,
  fit,
  proj,
  rad,
  rrect,
  seg,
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
  mk,
  pointer,
  put,
  register,
  solid,
  type Solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// World units: x from the spine out, y across the booklet, z up. Sheet 0 is the cover, 1 to 4 the pages under it.
const D = 70,
  L0 = 50,
  STEP = 15,
  PT = 1.7,
  CT = 2.6,
  R = 5;
const LEN = [0, 1, 2, 3, 4].map((k) => L0 + k * STEP);
/** Where each sheet sits: the cover on top, the last page on the table. */
const Z0 = [4 * PT, 3 * PT, 2 * PT, PT, 0];
const TOP = (k: number) => Z0[k]! + (k ? PT : CT);
/** Rest, in degrees: the cover ajar over a page that follows it a little. Each sheet further up the lifted block
 *  fans FAN more; the cover alone opens COVER of the lift. */
const REST = [7, 2.5, 0, 0, 0],
  FAN = 3,
  COVER = 0.5,
  STAGGER = 45,
  MAX = 30;

function camera() {
  const C = Cam(45, 0.5, 2.15);
  // the far pose: the booklet opened at its last page, every sheet above it lifted and fanned
  const up = (k: number): Vec3 => {
    const a = rad(MAX + (3 - k) * FAN);
    return [LEN[k]! * Math.cos(a), 0, Z0[k]! + LEN[k]! * Math.sin(a)];
  };
  const pts: Vec3[] = [
    [0, 0, 0],
    [LEN[4]!, 0, 0],
    [0, D, 0],
    [LEN[4]!, D, 0],
    up(0),
    up(3),
  ];
  fit(C, pts, 200, 160);
  return C;
}
/** Resting screen points: the cover's middle and each tab's. */
const AT = (() => {
  const P = proj(camera());
  const at = (x: number, z: number): [number, number] => {
    const q = P(x, D / 2, z);
    return [Math.round(q[0]), Math.round(q[1])];
  };
  return {
    cover: at(L0 / 2, TOP(0)),
    tabs: [1, 2, 3, 4].map((k) => at(LEN[k - 1]! + STEP / 2, TOP(k))),
  };
})();

type Sheet = {
  el: Solid;
  ring: Ring;
  inner: Ring;
  lines: SVGPathElement;
  tilt: Tween;
  drawn: number;
};

export const figure: SkillFigure = {
  label:
    "A step booklet, a cover over four pages, each showing a tab. It opens at the tab under the pointer.",
  range: [14, 22, MAX],
  tour: [AT.cover, AT.tabs[1]!, AT.tabs[3]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let lift = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);
    /** The projector for a sheet turned up by a degrees on the spine, the line x = 0 at height hz. */
    const turned = (hz: number, a: number): Projector => {
      const c = Math.cos(rad(a)),
        s = Math.sin(rad(a));
      return (x, y, z) => P(x * c - (z - hz) * s, y, hz + x * s + (z - hz) * c);
    };

    // Bottom up, so a sheet covers the ones under it however far it lifts. Each carries its lines: the cover two
    // staples and a title rule, a page its text, which shows only when the sheets above it lift.
    const sheets: Sheet[] = [4, 3, 2, 1, 0]
      .map((k) => {
        const ring = rrect(0, 0, LEN[k]!, D, R, 4);
        return {
          el: solid(g),
          ring,
          inner: inset(C, ring, k ? 1.1 : 1.5),
          lines: mk("path", { class: k ? "nf" : "nf lo" }, g),
          tilt: tween(REST[k]!),
          drawn: NaN,
        };
      })
      .reverse();

    function lines(Q: Projector, k: number, t: number) {
      const m = (x0: number, y0: number, x1: number, y1: number) =>
        seg(Q(x0, y0, t), Q(x1, y1, t));
      if (!k)
        return (
          m(5, 16, 5, 24) +
          m(5, D - 24, 5, D - 16) +
          m(18, 14, 18, 46) +
          m(25, 14, 25, 32)
        );
      // a page's text: lines across the part the sheets above uncover, ragged at the end
      let d = "";
      for (let i = 0, x = LEN[k]! * 0.45; i < 4; i++) {
        d += m(x + i * 7, 12, x + i * 7, D - 14 - ((i * 13 + k * 7) % 22));
      }
      return d;
    }
    function draw(now: number) {
      sheets.forEach((s, k) => {
        const a = tval(s.tilt, now);
        if (a === s.drawn) return;
        s.drawn = a;
        const Q = turned(Z0[k]!, a);
        put(s.el, slab(Q, front, s.ring, s.inner, Z0[k]!, TOP(k)));
        s.lines.setAttribute("d", lines(Q, k, TOP(k)));
      });
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !sheets.every((s) => tdone(s.tilt, now));
    });
    bag.add(loop.unregister);

    // Hit: each part's resting top, unprojected onto its own height; the cover first, since it lies over the rest.
    function hit([sx, sy]: Vec2) {
      const c = Math.cos(C.az),
        s = Math.sin(C.az),
        zf = Math.sqrt(1 - C.k * C.k);
      for (let k = 0; k <= 4; k++) {
        const X = (sx - C.ox) / C.S,
          Y = ((sy - C.oy) / C.S + TOP(k) * zf) / C.k;
        const x = X * c + Y * s,
          y = -X * s + Y * c;
        const x0 = k ? LEN[k - 1]! : -3,
          x1 = LEN[k]! + (k === 4 ? 6 : 0);
        if (y > -3 && y < D + 3 && x >= x0 && x < x1) return k;
      }
      return -1;
    }
    let act = -2;
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now();
      sheets.forEach((s, k) => {
        // opened at page a: every sheet above it lifts, fanned from the page up; the cover alone opens a little
        const to =
          a < 0
            ? REST[k]!
            : a === 0
              ? k
                ? 0
                : lift * COVER
              : k < a
                ? lift + (a - 1 - k) * FAN
                : 0;
        tset(s.tilt, to, now, a > 0 ? Math.abs(a - 1 - k) * STAGGER : 0);
        s.el.sil.classList.toggle("hi", a < 0 ? k === 0 : k === a);
      });
      read.textContent = a < 0 ? "rest" : a === 0 ? "cover" : `page ${a + 1}`;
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
        const a = act;
        act = -2;
        choose(a);
      },
      destroy: bag.dispose,
    };
  },
};
