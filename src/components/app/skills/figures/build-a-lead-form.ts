// Build a lead form: a clipboard with three fields and a button. The field under the pointer lifts and is typed into,
// its line growing out to a caret; the fields beside it lift less, a beat behind. Over the button, it presses. At rest
// the fields lie at uneven heights and the button is the bright mark: where a lead ends up. The slider is the lift.

import {
  Cam,
  facing,
  fit,
  prism,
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
  mk,
  pointer,
  put,
  register,
  solid,
  type Solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// The board, its clip, three fields and a button, in world units: x across, y toward you, z up.
const W = 100,
  D = 128,
  BT = 5;
const FX0 = 12,
  FX1 = 88,
  FD = 17,
  FH = 2.6,
  ROWS = [24, 47, 70];
const BX0 = 12,
  BX1 = 52,
  BY0 = 96,
  BD = 15,
  BH = 4.5;
/** Each field's height at rest, and how much of the lift it takes by its distance from the one picked. */
const REST = [0.6, 2.2, 0],
  FALL = [1, 0.32, 0.1],
  STEP = 45,
  HIT = 46;
/** How long each field's typed line is, as a share of the field. */
const TYPED = [0.42, 0.6, 0.3];

function camera() {
  const C = Cam(45, 0.5, 2.05);
  const pts: Vec3[] = [
    [0, 0, -BT],
    [W, 0, -BT],
    [0, D, -BT],
    [W, D, -BT],
    [W / 2 - 18, -8, 9],
    [W / 2 + 18, -8, 9],
    [FX0, ROWS[0]!, 22],
    [FX1, ROWS[0]!, 22],
  ];
  fit(C, pts, 200, 160);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  const mid = (y: number, z: number): [number, number] => {
    const q = P((FX0 + FX1) / 2, y + FD / 2, z);
    return [Math.round(q[0]), Math.round(q[1])];
  };
  return {
    fields: ROWS.map((y) => mid(y, FH)),
    button: (() => {
      const q = P((BX0 + BX1) / 2, BY0 + BD / 2, BH);
      return [Math.round(q[0]), Math.round(q[1])] as [number, number];
    })(),
  };
})();

type Field = {
  y: number;
  el: Solid;
  ring: ReturnType<typeof rrect>;
  inner: ReturnType<typeof rrect>;
  lift: Tween;
  type: Tween;
  hold: SVGPathElement;
  text: SVGPathElement;
  caret: SVGPathElement;
  drawn: number;
  typed: number;
};

export const figure: SkillFigure = {
  label:
    "A clipboard with three form fields and a button. The field under the pointer lifts and is typed into.",
  range: [5, 11, 18],
  tour: [AT.fields[0]!, AT.fields[2]!, AT.button, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let lift = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // The board, then its clip on the far edge: a plate with a bar across it.
    const [bo] = rings(0, 0, W, D, 9, 2);
    put(solid(g), slab(P, front, bo, inset(C, bo, 1.8), -BT, 0));
    const [co, ci] = rings(W / 2 - 18, -8, W / 2 + 18, 10, 4, 1.2);
    put(solid(g), prism(P, front, co, ci, 0, 5));
    const [bar, bari] = rings(W / 2 - 10, -4, W / 2 + 10, 3, 2.5, 0.8);
    put(solid(g), prism(P, front, bar, bari, 5, 9));
    // A title rule across the top of the sheet: two dim lines, what a form's heading would be.
    mk(
      "path",
      {
        class: "nf lo",
        d:
          seg(P(FX0, 14, 0), P(FX0 + 44, 14, 0)) +
          seg(P(FX0, 18, 0), P(FX0 + 26, 18, 0)),
      },
      g,
    );

    // Fields, far to near, each with its typed line and caret on its lid.
    const fields: Field[] = ROWS.map((y, i) => {
      const ring = rrect(FX0, y, FX1, y + FD, 3.5, 6);
      const el = solid(g);
      return {
        y,
        el,
        ring,
        inner: inset(C, ring, 1.2),
        lift: tween(REST[i]!),
        type: tween(0),
        hold: mk("path", { class: "nf lo" }, g),
        text: mk("path", { class: "nf sil" }, g),
        caret: mk("path", { class: "nf hi" }, g),
        drawn: NaN,
        typed: NaN,
      };
    });
    const btnRing = rrect(BX0, BY0, BX1, BY0 + BD, 4, 6);
    const btnInner = inset(C, btnRing, 1.2);
    const btn = solid(g);
    const press = tween(BH, 420);
    let pressed = NaN;

    const len = (f: Field, i: number) => (FX1 - FX0 - 12) * TYPED[i]!;
    function draw(now: number) {
      fields.forEach((f, i) => {
        const z = tval(f.lift, now),
          t = tval(f.type, now);
        if (z === f.drawn && t === f.typed) return;
        f.drawn = z;
        f.typed = t;
        put(f.el, slab(P, front, f.ring, f.inner, z, z + FH));
        const top = z + FH,
          cy = f.y + FD / 2,
          x0 = FX0 + 6;
        // the placeholder: a dim line the width of what's asked; the typed line grows over it
        f.hold.setAttribute(
          "d",
          t < 0.98 ? seg(P(x0, cy, top), P(x0 + len(f, i), cy, top)) : "",
        );
        const end = x0 + (len(f, i) + 10) * t;
        f.text.setAttribute(
          "d",
          t > 0.02 ? seg(P(x0, cy, top), P(end, cy, top)) : "",
        );
        f.caret.setAttribute(
          "d",
          t > 0.02
            ? seg(P(end + 2.5, f.y + 4, top), P(end + 2.5, f.y + FD - 4, top))
            : "",
        );
      });
      const h = tval(press, now);
      if (h !== pressed) {
        pressed = h;
        put(btn, slab(P, front, btnRing, btnInner, 0, h));
      }
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return (
        !fields.every((f) => tdone(f.lift, now) && tdone(f.type, now)) ||
        !tdone(press, now)
      );
    });
    bag.add(loop.unregister);

    // Hit: the resting centres on screen, never where a lifted field is drawn now.
    const spots: Vec2[] = [...AT.fields, AT.button];
    let act = -2;
    function hit([sx, sy]: Vec2) {
      let a = -1,
        best = HIT;
      spots.forEach((q, k) => {
        const m = Math.hypot(sx - q[0], (sy - q[1]) * 1.6);
        if (m < best) {
          best = m;
          a = k;
        }
      });
      return a;
    }
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now(),
        field = a >= 0 && a < 3;
      fields.forEach((f, i) => {
        const d = field ? Math.abs(i - a) : 0;
        tset(
          f.lift,
          field ? REST[i]! * 0.3 + lift * FALL[d]! : REST[i]!,
          now,
          field ? d * STEP : (2 - i) * 30,
        );
        tset(f.type, field && i === a ? 1 : 0, now, field && i === a ? 120 : 0);
        f.el.sil.classList.toggle("hi", field && i === a);
      });
      tset(press, a === 3 ? BH * 0.35 : BH, now, 0);
      btn.sil.classList.toggle("hi", !field);
      read.textContent = a < 0 ? "rest" : a === 3 ? "send" : `field ${a + 1}`;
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
