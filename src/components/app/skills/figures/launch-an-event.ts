// Launch an event: a round launch pad with a rocket standing on its mount (a nozzle, a body with two bands and a
// porthole, a rounded nose, three fins) and a countdown post of three lights beside it. The pointer's height scrubs the
// countdown: raised, the lights go out one by one from the top, and past the last the rocket lifts off the pad on a
// dashed plume, clamped so it never leaves the frame. At rest the rocket is the bright mark, on the pad, all three lights
// lit. The slider is how high it climbs.

import {
  Cam,
  circ,
  facing,
  fit,
  hull,
  open,
  poly,
  prism,
  proj,
  rings,
  ringAt,
  run,
  type Ring,
  type Vec3,
} from "../../../../lib/hairline/iso.ts";
import { spring, stepS } from "../../../../lib/hairline/motion.ts";
import {
  disposer,
  mk,
  pointer,
  put,
  register,
  solid,
} from "../../../../lib/hairline/stage.ts";
import type { SkillFigure } from "./types.ts";

// World units, the rocket on the origin, z up. Heights are from the mount's top.
const PR = 42,
  PT = 4,
  MR = 15,
  MT = 2.5;
const BR = 8.5,
  NZ = 4,
  BODY = 27,
  NOSE = 12.5,
  MAXLIFT = 26;
const POST: [number, number] = [-22, 20],
  PH = 34,
  LAMPS = [28.5, 22, 15.5];
const NAMES = ["T-3", "T-2", "T-1", "live"];
/** Where the pointer's height runs, in viewBox units: low is the countdown's start, high is lift-off. */
const LOW = 260,
  HIGH = 70;

const ring = (r: number, x = 0, y = 0, n = 64): Ring =>
  circ(r, n).map((q) => ({ ...q, u: q.u + x, v: q.v + y }));

function camera() {
  const C = Cam(45, 0.5, 3.35);
  const top = MT + NZ + BODY + NOSE + MAXLIFT;
  const pts: Vec3[] = [
    [-PR, 0, -PT],
    [PR, 0, -PT],
    [0, -PR, -PT],
    [0, PR, -PT],
    [0, 0, top],
    [POST[0], POST[1], PH],
  ];
  fit(C, pts, 200, 160);
  return C;
}
const CAM = camera();
/** Screen points over the figure at the countdown's steps, for the tour: the rocket's middle, then higher. */
const AT = (() => {
  const P = proj(CAM),
    [x] = P(0, 0, 0);
  return [0.4, 0.6, 0.95].map((p): [number, number] => [
    Math.round(x),
    Math.round(LOW - p * (LOW - HIGH)),
  ]);
})();

export const figure: SkillFigure = {
  label:
    "A rocket on a launch pad beside three countdown lights. Raising the pointer counts down and the rocket lifts off.",
  range: [14, 20, MAXLIFT],
  tour: [AT[0], AT[1], AT[2], null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let climb = value;
    const C = CAM,
      P = proj(C),
      front = facing(C);
    const taper = (rs: [number, number][], x = 0, y = 0) =>
      poly(hull(rs.flatMap(([r, z]) => ringAt(P, ring(r, x, y, 48), z))));
    const band = (r: number, z: number) =>
      open(ringAt(P, run(ring(r), front), z));

    // The pad, its mount, and the countdown post standing on the pad's left.
    put(
      solid(svg),
      prism(P, front, ring(PR, 0, 0, 120), ring(PR - 2, 0, 0, 120), -PT, 0),
    );
    put(solid(svg), prism(P, front, ring(MR), ring(MR - 1.5), 0, MT));
    const [po, pi] = rings(
      POST[0] - 2.8,
      POST[1] - 2.8,
      POST[0] + 2.8,
      POST[1] + 2.8,
      2.3,
      0.8,
    );
    put(solid(svg), prism(P, front, po, pi, 0, PH));
    // the lamps sit on the post's face toward you
    const lamps = LAMPS.map((z) => {
      const q = P(POST[0] + 3, POST[1] + 3, z);
      return mk(
        "ellipse",
        { cx: q[0], cy: q[1], rx: 3.1, ry: 3.1, class: "dot m" },
        svg,
      );
    });

    // The plume under the rocket, then the rocket: back fins, nozzle, body, nose, front fin, its bands and porthole.
    const plume = mk("path", { class: "nf dash" }, svg);
    const rk = mk("g", {}, svg);
    const path = (cls: string) => mk("path", { class: cls }, rk);
    // four fins: the two away from you stand behind the body, the two toward you are drawn after it
    const fin = (deg: number) => ({
      a: (deg * Math.PI) / 180,
      el: path("sil"),
    });
    const fins = [fin(180), fin(270)];
    const nozzle = path("sil"),
      body = solid(rk),
      nose = path("sil");
    fins.push(fin(0), fin(90));
    const marks = path("nf lo"),
      port = path("nf sil");
    const sils = [...fins.map((f) => f.el), nozzle, body.sil, nose];

    function finPath(a: number, z0: number) {
      const c = Math.cos(a),
        s = Math.sin(a);
      const pt = (r: number, w: number, z: number) =>
        P(r * c - w * s, r * s + w * c, z);
      return poly(
        hull([
          pt(BR - 1, -0.9, z0),
          pt(BR - 1, 0.9, z0),
          pt(BR + 7, -0.9, z0),
          pt(BR + 7, 0.9, z0),
          pt(BR + 7, -0.9, z0 + 4),
          pt(BR + 7, 0.9, z0 + 4),
          pt(BR - 1, -0.9, z0 + 13),
          pt(BR - 1, 0.9, z0 + 13),
        ]),
      );
    }

    const p = spring(0);
    let drawn = NaN,
      lit = -1,
      act = -2;
    function draw() {
      const x = p.x,
        up = Math.min(1, Math.max(0, (x - 0.75) / 0.25));
      const z = MT + climb * up * up * (3 - 2 * up);
      if (z !== drawn) {
        drawn = z;
        const b = z + NZ,
          t = b + BODY;
        fins.forEach((f) => f.el.setAttribute("d", finPath(f.a, b)));
        nozzle.setAttribute(
          "d",
          taper([
            [4.5, z],
            [3.2, b],
          ]),
        );
        put(body, prism(P, front, ring(BR), null, b, t));
        nose.setAttribute(
          "d",
          taper(
            [0, 0.35, 0.6, 0.8, 0.93, 1].map((k): [number, number] => [
              BR * Math.sqrt(1 - k * k) + 0.6 * k,
              t + NOSE * k,
            ]),
          ),
        );
        marks.setAttribute("d", band(BR, b + 4) + band(BR, t - 3));
        const f0 = Math.PI / 4,
          zc = b + BODY * 0.55,
          r = 2.8;
        port.setAttribute(
          "d",
          poly(
            Array.from({ length: 24 }, (_, i) => {
              const a = (i / 24) * Math.PI * 2,
                ph = f0 + (r / BR) * Math.cos(a);
              return P(
                BR * Math.cos(ph),
                BR * Math.sin(ph),
                zc + r * Math.sin(a),
              );
            }),
          ),
        );
        plume.setAttribute(
          "d",
          z > MT + 1
            ? [-2.5, 0, 2.5]
                .map((o) =>
                  open([P(o * 0.7, -o * 0.7, z - 1), P(o * 1.3, -o * 1.3, MT)]),
                )
                .join("")
            : "",
        );
      }
      // the lights still on, top one first to go; the next to go out is bright while the countdown runs
      const on = 3 - Math.min(3, Math.floor(x * 4 + 0.001)),
        key = on * 8 + act;
      if (key !== lit) {
        lit = key;
        lamps.forEach((l, i) =>
          l.setAttribute(
            "class",
            i < 3 - on ? "dot off" : i === act ? "dot" : "dot m",
          ),
        );
      }
    }

    const loop = register(stage, (dt) => {
      const moving = stepS(p, dt);
      draw();
      return moving;
    });
    bag.add(loop.unregister);

    // The pointer's height is the countdown: a position, so a spring; the step it names is read from the target.
    function aim(t: number, on: boolean) {
      p.t = t;
      const s = on ? Math.min(3, Math.floor(t * 4)) : -1;
      if (s !== act) {
        act = s;
        // the light about to go out is the bright one; at rest and at lift-off it is the rocket
        sils.forEach((e) => e.classList.toggle("hi", s < 0 || s === 3));
        read.textContent = s < 0 ? "rest" : NAMES[s];
      }
      loop.wake();
    }
    aim(0, false);

    bag.add(
      pointer(stage, {
        move: ([, sy]) =>
          aim(Math.min(1, Math.max(0, (LOW - sy) / (LOW - HIGH))), true),
        leave: () => aim(0, false),
      }),
    );
    bag.add(() => svg.replaceChildren());
    return {
      set: (v) => {
        climb = v;
        drawn = NaN;
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
