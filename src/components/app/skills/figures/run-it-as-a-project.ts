// Create campaign tasks: a board of three lanes, to do, doing and done, each a plain plate with its count of dots at the
// head, holding cards. The pointer over a lane takes the bright card there: it lifts, arcs over and lands at the head of
// that lane while the lane's cards step down to make room, a beat apart, and the lane it left closes up. At rest the
// bright card lies at the head of doing. The slider is how high the card is held.

import {
  Cam,
  facing,
  fit,
  proj,
  rings,
  seg,
  unproj,
  type Ring,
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

// World units: lanes run across x, cards queue down y from the lane's head (far end), z up.
const M = 6,
  LW = 32,
  LG = 5,
  LANES = 3,
  BT = 5,
  LT = 1.2;
const W = 2 * M + LANES * LW + (LANES - 1) * LG,
  D = 90;
const CW = LW - 6,
  CD = 14,
  CT = 2.2,
  Y0 = 15,
  PITCH = 18.5;
const ARC = 9,
  MAXLIFT = 10,
  STEP = 45;
const NAMES = ["to do", "doing", "done"];
/** Every card's lane, the bright one first; it rests at the head of doing. */
const HOME = [1, 0, 0, 0, 1, 2, 2];

const lx = (j: number) => M + j * (LW + LG);

function camera() {
  const C = Cam(45, 0.5, 2.15);
  const pts: Vec3[] = [
    [0, 0, -BT],
    [W, 0, -BT],
    [0, D, -BT],
    [W, D, -BT],
    [lx(0) + 3, Y0, LT + MAXLIFT + ARC + CT],
    [lx(2) + 3 + CW, Y0, LT + MAXLIFT + ARC + CT],
  ];
  fit(C, pts, 200, 160);
  return C;
}
const CAM = camera();
/** Each lane's middle on screen, on its resting plate: where the tour stops. */
const AT = (() => {
  const P = proj(CAM);
  return [0, 1, 2].map((j): [number, number] => {
    const q = P(lx(j) + LW / 2, D / 2, LT);
    return [Math.round(q[0]), Math.round(q[1])];
  });
})();

type Card = {
  el: Solid;
  lines: SVGPathElement;
  x: Tween;
  y: Tween;
  z: Tween;
  key: string;
};

/** Where every card sits with the bright card in lane `j`: the bright one at its head, the rest below it in turn. */
function layout(j: number): [number, number][] {
  const fill = [0, 0, 0];
  return HOME.map((h, i) => {
    const lane = i === 0 ? j : h;
    const k = i === 0 ? 0 : fill[lane]++ + (lane === j ? 1 : 0);
    return [lx(lane) + 3, Y0 + k * PITCH];
  });
}

export const figure: SkillFigure = {
  label:
    "A project board of three lanes holding cards. The pointer over a lane moves the bright card to its head.",
  range: [3, 6, MAXLIFT],
  tour: [AT[2], AT[0], AT[1], null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let lift = value;
    const C = CAM,
      P = proj(C),
      front = facing(C);

    // The board, then the three lanes, each with its count of dots at the head.
    const [bo] = rings(0, 0, W, D, 8, 2);
    put(solid(svg), slab(P, front, bo, inset(C, bo, 1.8), -BT, 0));
    for (let j = 0; j < LANES; j++) {
      const [lo] = rings(lx(j), 4, lx(j) + LW, D - 4, 4, 1);
      put(solid(svg), slab(P, front, lo, inset(C, lo, 1.2), 0, LT));
      for (let k = 0; k <= j; k++)
        place(flatDot(svg, C, 1.1, "dot m"), P(lx(j) + 6 + k * 4, 9, LT));
    }

    // Cards, each a slab with two lines of text on its lid.
    const ring = rings(0, 0, CW, CD, 3, 1)[0],
      inner = inset(C, ring, 1);
    const shift = (r: Ring, x: number, y: number) =>
      r.map((q) => ({ ...q, u: q.u + x, v: q.v + y }));
    const cardsG = mk("g", {}, svg);
    const start = layout(1);
    const cards: Card[] = HOME.map((_, i) => {
      const el = solid(cardsG);
      const lines = mk("path", { class: "nf lo" }, el.g);
      return {
        el,
        lines,
        x: tween(start[i][0]),
        y: tween(start[i][1]),
        z: tween(0),
        key: "",
      };
    });
    cards[0].el.sil.classList.add("hi");
    cards[0].lines.setAttribute("class", "nf sil");

    let order = "";
    function draw(now: number) {
      const pos = cards.map((c) => {
        const x = tval(c.x, now),
          y = tval(c.y, now);
        const p =
          c.x.from === c.x.to
            ? 1
            : Math.min(1, Math.max(0, (now - c.x.t0) / c.x.dur));
        return [x, y, LT + tval(c.z, now) * lift + ARC * Math.sin(Math.PI * p)];
      });
      // depth order: far to near, a card in the air over the rest
      const idx = cards
        .map((_, i) => i)
        .sort(
          (a, b) =>
            pos[a][0] +
            pos[a][1] +
            pos[a][2] * 3 -
            (pos[b][0] + pos[b][1] + pos[b][2] * 3),
        );
      const o = idx.join();
      if (o !== order) {
        order = o;
        idx.forEach((i) => cardsG.appendChild(cards[i].el.g));
      }
      cards.forEach((c, i) => {
        const [x, y, z] = pos[i],
          key = `${x}|${y}|${z}`;
        if (key === c.key) return;
        c.key = key;
        const r = shift(ring, x, y),
          top = z + CT;
        put(c.el, slab(P, front, r, shift(inner, x, y), z, top));
        c.lines.setAttribute(
          "d",
          seg(P(x + 4, y + 5, top), P(x + CW - 7, y + 5, top)) +
            seg(P(x + 4, y + 9, top), P(x + CW - 13, y + 9, top)),
        );
      });
    }

    const loop = register(stage, (_dt, now) => {
      draw(now);
      return !cards.every(
        (c) => tdone(c.x, now) && tdone(c.y, now) && tdone(c.z, now),
      );
    });
    bag.add(loop.unregister);

    // Hit: the pointer on the lanes' plane, which never moves, read as a lane in world units.
    let act = -2;
    function hit([sx, sy]: [number, number]) {
      const [x, y] = unproj(C, sx, sy, LT);
      if (y < 0 || y > D) return -1;
      const j = Math.floor((x - M + LG / 2) / (LW + LG));
      return j >= 0 && j < LANES ? j : -1;
    }
    function choose(a: number) {
      if (a === act) return;
      act = a;
      const now = performance.now(),
        lane = a < 0 ? 1 : a,
        to = layout(lane);
      cards.forEach((c, i) => {
        const k = Math.round((to[i][1] - Y0) / PITCH);
        // the bright card first; the others step a beat apart, from the head down
        const delay = i === 0 ? 0 : 120 + k * STEP;
        tset(c.x, to[i][0], now, delay);
        tset(c.y, to[i][1], now, delay);
        tset(c.z, i === 0 && a >= 0 ? 1 : 0, now, 0);
      });
      read.textContent = a < 0 ? "rest" : NAMES[a];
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
        cards.forEach((c) => {
          c.key = "";
        });
        loop.wake();
      },
      destroy: bag.dispose,
    };
  },
};
