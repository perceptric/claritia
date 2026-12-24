// Edit in brand voice: a sheet of six lines and a round dial beside it, a short knob on a base with four ticks, one per
// tone. The pointer's angle round the dial turns the knob on a spring, and the lines on the sheet reflow as it goes:
// even and full when plain, swinging when warm, short and long by turns when bold, cut back when brief. At rest the
// knob sits just past plain and its notch is the bright mark. The slider is how far the lines reflow between tones.

import {
  Cam,
  circ,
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
import { spring, stepS } from "../../../../lib/hairline/motion.ts";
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

// The sheet and its lines, in world units: x across, y toward you, z up.
const W = 80,
  D = 104,
  ST = 1.8,
  LX = 12,
  LW = W - 24,
  ROWS = [22, 34, 46, 58, 70, 82];
// The dial: its centre, the base and the knob (radius, top).
const CX = W + 36,
  CY = 44,
  RB = 25,
  BH = 2.6,
  RK = 15.5,
  KH = 8;
/** The tones, round the front of the dial from plain, by the sheet; each a length for every line, as a share. */
const TONES = ["plain", "warm", "bold", "brief"];
const LINES = [
  [0.94, 0.9, 0.97, 0.92, 0.9, 0.52],
  [0.74, 0.97, 0.62, 0.9, 0.7, 0.86],
  [0.4, 0.97, 0.3, 0.86, 0.48, 0.72],
  [0.6, 0.42, 0.52, 0.26, 0.4, 0.16],
];
/** Plain's angle, the turn to the next tone (clockwise on screen), the stops a quarter step past each end, rest. */
const A0 = (135 * Math.PI) / 180,
  QT = -Math.PI / 3,
  LO = A0 + QT * 3.25,
  HI = A0 - QT * 0.25,
  REST = A0 + QT * 0.3;

function camera() {
  const C = Cam(45, 0.5, 2.05);
  const pts: Vec3[] = [
    [0, 0, 0],
    [W, 0, 0],
    [0, D, 0],
    [W, D, 0],
  ];
  pts.push(
    [CX - RB, CY, 0],
    [CX + RB, CY, 0],
    [CX, CY - RB, KH],
    [CX, CY + RB, 0],
  );
  fit(C, pts, 200, 160);
  return C;
}
const AT = (() => {
  const P = proj(camera());
  const r = (q: Vec2): Vec2 => [Math.round(q[0]), Math.round(q[1])];
  const tone = (i: number) =>
    r(
      P(
        CX + Math.cos(A0 + i * QT) * RB * 1.5,
        CY + Math.sin(A0 + i * QT) * RB * 1.5,
        KH,
      ),
    );
  return { dial: r(P(CX, CY, KH)), tones: [0, 1, 2, 3].map(tone) };
})();

/** A circle of radius R about (x, y). */
const disc = (x: number, y: number, R: number): Ring =>
  circ(R, 64).map((q) => ({ ...q, u: q.u + x, v: q.v + y }));
const smooth = (t: number) => t * t * (3 - 2 * t);
/** An angle brought to the turn of the sweep's middle, then held between the stops. */
const hold = (a: number) => {
  const m = A0 + QT * 1.5;
  return clamp(m + Math.atan2(Math.sin(a - m), Math.cos(a - m)), LO, HI);
};

export const figure: SkillFigure = {
  label:
    "A sheet of six lines and a dial beside it. Turning the dial reflows the lines in another tone.",
  range: [0.4, 0.7, 1],
  tour: [AT.tones[1]!, AT.tones[2]!, AT.tones[3]!, null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let reach = value;
    const C = camera(),
      P = proj(C),
      front = facing(C);
    const g = mk("g", {}, svg);

    // The sheet, then its six lines.
    const so = rrect(0, 0, W, D, 5, 6);
    put(solid(g), slab(P, front, so, inset(C, so, 1.6), 0, ST));
    const lines = ROWS.map(() => mk("path", { class: "nf sil" }, g));

    // The dial: a low base with a tick per tone, a knob on it, and the notch across the knob's lid.
    const base = disc(CX, CY, RB);
    put(solid(g), prism(P, front, base, disc(CX, CY, RB - 1.4), 0, BH));
    const ticks = TONES.map((_, i) => {
      const a = A0 + i * QT,
        c = Math.cos(a),
        s = Math.sin(a);
      const at = (r: number) => P(CX + c * r, CY + s * r, BH);
      return mk("path", { class: "nf", d: seg(at(RK + 2.5), at(RB - 2.6)) }, g);
    });
    put(
      solid(g),
      prism(P, front, disc(CX, CY, RK), disc(CX, CY, RK - 1.5), BH, KH),
    );
    const notch = mk("path", { class: "nf hi" }, g);

    const turn = spring(REST);
    let drawn = NaN,
      drawnReach = NaN;
    function draw() {
      const a = turn.x;
      if (a === drawn && reach === drawnReach) return;
      drawn = a;
      drawnReach = reach;
      const c = Math.cos(a),
        s = Math.sin(a);
      const at = (r: number) => P(CX + c * r, CY + s * r, KH);
      notch.setAttribute("d", seg(at(RK * 0.28), at(RK - 3)));
      // between two tones the lines are part one and part the other
      const f = clamp((a - A0) / QT, 0, 3),
        i = Math.min(2, Math.floor(f)),
        k = smooth(f - i);
      lines.forEach((el, j) => {
        const mean = LINES.reduce((m, L) => m + L[j]!, 0) / 4;
        const t = lerp(LINES[i]![j]!, LINES[i + 1]![j]!, k);
        const len = LW * clamp(lerp(mean, t, reach), 0.1, 1);
        el.setAttribute(
          "d",
          seg(P(LX, ROWS[j]!, ST), P(LX + len, ROWS[j]!, ST)),
        );
      });
    }

    const loop = register(stage, (dt) => {
      const moving = stepS(turn, dt);
      draw();
      return moving;
    });
    bag.add(loop.unregister);

    // The target, never the knob as drawn: the tone is the detent nearest where the spring is headed.
    let tone = -2;
    function aim(a: number, here: boolean) {
      turn.t = hold(a);
      const t = here ? clamp(Math.round((turn.t - A0) / QT), 0, 3) : -1;
      if (t !== tone) {
        tone = t;
        ticks.forEach((el, i) =>
          el.setAttribute("class", i === t ? "nf sil" : "nf"),
        );
        read.textContent = t < 0 ? "rest" : TONES[t]!;
      }
      loop.wake();
    }
    function move([sx, sy]: Vec2) {
      const [x, y] = unproj(C, sx, sy, KH);
      if (Math.hypot(x - CX, y - CY) < 4) return;
      aim(Math.atan2(y - CY, x - CX), true);
    }
    aim(REST, false);

    bag.add(pointer(stage, { move, leave: () => aim(REST, false) }));
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        reach = v;
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
