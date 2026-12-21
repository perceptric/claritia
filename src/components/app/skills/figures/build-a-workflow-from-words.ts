// Build a workflow from words: a tray with a sentence on it, five word tiles of uneven lengths set close in a row. The
// pointer's x scrubs the sentence into a workflow: every word left of it turns into a round step, set out along a
// zigzag path and joined to the step before it; the words right of it stay words. Each changes on its own tween,
// those nearest the pointer first. At rest the first word is already a step, and that step is the bright mark. The
// slider is how far apart the steps sit.

import {
  Cam,
  clamp,
  facing,
  fit,
  lerp,
  proj,
  rings,
  rrect,
  seg,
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

// World units: x along the tray, y across it, z up. A word is WORD[i] long; a step is a round puck STEP across.
const L = 146,
  D = 48,
  BT = 5,
  CY = D / 2,
  ZIG = 7;
const WORD = [21, 13, 25, 11, 17],
  WD = 9,
  WH = 2.2,
  SPACE = 3.5,
  STEP = 13,
  SH = 6,
  STAGGER = 45;
/** The sentence, set close and centred on the tray. */
const WX = (() => {
  const total = WORD.reduce((a, b) => a + b, 0) + SPACE * (WORD.length - 1);
  let x = (L - total) / 2;
  return WORD.map((w) => {
    const c = x + w / 2;
    x += w + SPACE;
    return c;
  });
})();
/** Where step i sits at a given spacing: centred on the tray, the path zigzagging across it. */
const node = (i: number, gap: number): Vec2 => [
  L / 2 + (i - 2) * gap,
  CY + (i % 2 ? ZIG : -ZIG),
];

function camera() {
  const C = Cam(45, 0.5, 2.3);
  const pts: Vec3[] = [
    [0, 0, -BT],
    [L, 0, -BT],
    [0, D, -BT],
    [L, D, -BT],
    [L / 2, 0, SH + 2],
    [L, D / 2, SH + 2],
  ];
  fit(C, pts, 200, 160);
  return C;
}
/** Resting screen points: where each step sits at the middle spacing. */
const AT = (() => {
  const P = proj(camera());
  return WORD.map((_, i) => {
    const q = P(...node(i, 25), SH);
    return [Math.round(q[0]), Math.round(q[1])] as [number, number];
  });
})();

type Item = {
  el: Solid;
  line: SVGPathElement;
  dot: SVGEllipseElement;
  t: Tween;
  drawn: string;
};

export const figure: SkillFigure = {
  label:
    "Five word tiles on a tray. Left of the pointer, the words turn into round steps joined along a path.",
  range: [19, 25, 31],
  tour: [
    [AT[1]![0] + 12, AT[1]![1]],
    [AT[3]![0] + 12, AT[3]![1]],
    [AT[4]![0] + 24, AT[4]![1]],
    null,
  ],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let gap = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    const [tr] = rings(0, 0, L, D, 10, 2);
    put(solid(g), slab(P, front, tr, inset(C, tr, 1.8), -BT, 0));
    // The joins lie on the tray under everything, so the steps cover their ends.
    const joins = mk("path", { class: "nf sil" }, g);
    // Words, left to right: nearer is further right, so appending is painting back to front.
    const items: Item[] = WORD.map((_, i) => ({
      el: solid(g),
      line: mk("path", { class: "nf lo" }, g),
      dot: flatDot(g, C, 1.6, "dot m"),
      t: tween(i ? 0 : 1),
      drawn: "",
    }));

    /** The pose of item i, morphing from word (t = 0) to step (t = 1). */
    function pose(i: number, t: number) {
      const [nx, ny] = node(i, gap);
      const w = lerp(WORD[i]!, STEP, t),
        d = lerp(WD, STEP, t),
        h = lerp(WH, SH, t);
      return { x: lerp(WX[i]!, nx, t), y: lerp(CY, ny, t), w, d, h };
    }
    let joinsDrawn = "";
    function draw(now: number) {
      const ts = items.map((it) => tval(it.t, now));
      items.forEach((it, i) => {
        const t = ts[i]!,
          key = `${t} ${gap}`;
        if (key === it.drawn) return;
        it.drawn = key;
        const p = pose(i, t),
          r = Math.min(p.w, p.d) / 2;
        const ring = rrect(
          p.x - p.w / 2,
          p.y - p.d / 2,
          p.x + p.w / 2,
          p.y + p.d / 2,
          lerp(3, r, t),
          6,
        );
        put(it.el, slab(P, front, ring, inset(C, ring, 1.2), 0, p.h));
        // a word's lid carries its letters as one dim line; a step's, a dot
        const k = clamp(1 - t * 2, 0, 1),
          half = (p.w / 2 - 3.5) * k;
        it.line.setAttribute(
          "d",
          k > 0.02 ? seg(P(p.x - half, p.y, p.h), P(p.x + half, p.y, p.h)) : "",
        );
        const m = clamp(t * 2 - 1, 0, 1);
        it.dot.setAttribute("rx", (1.6 * C.S * m).toFixed(2));
        it.dot.setAttribute("ry", (1.6 * C.S * C.k * m).toFixed(2));
        place(it.dot, P(p.x, p.y, p.h));
      });
      // each join grows from one step toward the next as the later one turns
      let d = "";
      for (let i = 0; i < items.length - 1; i++) {
        const f = Math.min(ts[i]!, ts[i + 1]!);
        if (f < 0.02) continue;
        const a = pose(i, ts[i]!),
          b = pose(i + 1, ts[i + 1]!);
        d += seg(P(a.x, a.y, 0), P(lerp(a.x, b.x, f), lerp(a.y, b.y, f), 0));
      }
      if (d !== joinsDrawn) joins.setAttribute("d", (joinsDrawn = d));
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !items.every((it) => tdone(it.t, now));
    });
    bag.add(loop.unregister);

    // Hit: how many steps lie left of the pointer, by each step's resting screen x at this spacing; never the drawing.
    const hit = ([sx]: Vec2) =>
      WORD.filter((_, i) => P(...node(i, gap), 0)[0] < sx).length;
    let act = -2;
    function choose(c: number) {
      if (c === act) return;
      act = c;
      const now = performance.now();
      items.forEach((it, i) => {
        tset(
          it.t,
          c < 0 ? (i ? 0 : 1) : i < c ? 1 : 0,
          now,
          c < 0 ? i * STAGGER : Math.abs(i - c + 0.5) * STAGGER,
        );
        // the bright mark: the last step made, or at rest the first; with no steps yet, the first word
        it.el.sil.classList.toggle(
          "hi",
          c < 0 ? i === 0 : i === Math.max(0, c - 1),
        );
      });
      read.textContent = c < 0 ? "rest" : c === 1 ? "1 step" : `${c} steps`;
      loop.wake();
    }
    choose(-1);

    bag.add(
      pointer(stage, { move: (p) => choose(hit(p)), leave: () => choose(-1) }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        gap = v;
        const c = act;
        act = -2;
        choose(c);
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
