// Write social posts: a phone lying flat, its screen a feed of four post cards, each an avatar, a name, a line and a
// picture. The pointer's height scrolls the feed: the cards slide along the screen on a spring, slipping under the
// bezel at either end, and the card that comes to the middle of the screen lifts. At rest the feed shows the first
// three posts with the fourth peeking, and the first post's avatar ring is the bright mark. The slider is the lift.

import {
  Cam,
  circ,
  facing,
  fit,
  poly,
  proj,
  rrect,
  ringAt,
  rings,
  seg,
  type Ring,
  type Vec3,
} from "../../../../lib/hairline/iso.ts";
import {
  spring,
  stepS,
  tdone,
  tset,
  tval,
  tween,
} from "../../../../lib/hairline/motion.ts";
import { inset, lid, slab } from "../../../../lib/hairline/slab.ts";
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

// World units: the phone's width across x, its length down y (the top, with the speaker, is the far end), z up.
const PW = 64,
  PL = 124,
  PT = 5,
  SX0 = 5,
  SX1 = PW - 5,
  SY0 = 13,
  SY1 = 111;
const CX0 = 9,
  CX1 = PW - 9,
  CD = 23,
  PITCH = 28,
  CT = 1.4,
  MID = (SY0 + SY1) / 2;
const POSTS = 4,
  REST = 1,
  MAXLIFT = 10;

function camera() {
  const C = Cam(45, 0.5, 2.4);
  const pts: Vec3[] = [
    [0, 0, -PT],
    [PW, 0, -PT],
    [0, PL, -PT],
    [PW, PL, -PT],
    [CX0, MID - CD / 2, MAXLIFT + CT],
    [CX1, MID - CD / 2, MAXLIFT + CT],
  ];
  fit(C, pts, 200, 160);
  return C;
}
const CAM = camera();
/** The screen's far and near ends on screen, down its middle: the pointer's height between them scrolls the feed. */
const ENDS = (() => {
  const P = proj(CAM);
  return [P(PW / 2, SY0 + 10, 0)[1], P(PW / 2, SY1 - 10, 0)[1]];
})();
const AT = (k: number): [number, number] => [
  200,
  Math.round(ENDS[0] + ((ENDS[1] - ENDS[0]) * k) / (POSTS - 1)),
];

type Card = {
  el: Solid;
  avatar: SVGPathElement;
  text: SVGPathElement;
  key: string;
};

export const figure: SkillFigure = {
  label:
    "A phone showing a feed of four posts. The pointer's height scrolls the feed and the middle post lifts.",
  range: [4, 7, MAXLIFT],
  tour: [AT(0), AT(2), AT(3), null],
  mount: ({ stage, svg, read }, value) => {
    const bag = disposer();
    let lift = value;
    const C = CAM,
      P = proj(C),
      front = facing(C);

    // The phone: its body, the glass's edge, the speaker at the top, a side button and the home bar.
    const [bo] = lid(0, 0, PW, PL, 11, 2);
    put(solid(svg), slab(P, front, bo, inset(C, bo, 1.8), -PT, 0));
    mk(
      "path",
      {
        class: "nf lo",
        d: poly(ringAt(P, rrect(SX0, SY0, SX1, SY1, 5, 6), 0)),
      },
      svg,
    );
    mk(
      "path",
      {
        class: "nf sil",
        d:
          seg(P(PW / 2 - 7, 7, 0), P(PW / 2 + 7, 7, 0)) +
          seg(P(PW / 2 - 9, 117.5, 0), P(PW / 2 + 9, 117.5, 0)),
      },
      svg,
    );
    const [bb, bbi] = rings(PW - 0.6, 30, PW + 1.4, 46, 1, 0.4);
    put(solid(svg), slab(P, front, bb, bbi, -3.8, -1.2));

    // The cards, far to near, each with its avatar ring and its lines of text and picture.
    const cards: Card[] = Array.from({ length: POSTS }, () => {
      const el = solid(svg);
      return {
        el,
        text: mk("path", { class: "nf lo" }, el.g),
        avatar: mk("path", { class: "nf sil" }, el.g),
        key: "",
      };
    });
    const avatarRing = (x: number, y: number) =>
      circ(3.6, 24).map((q) => ({ ...q, u: q.u + x, v: q.v + y }));

    const f = spring(REST),
      amp = tween(0);
    function draw(now: number) {
      const a = tval(amp, now);
      cards.forEach((c, i) => {
        const yc = MID + (i - f.x) * PITCH,
          near = Math.max(0, 1 - Math.abs(yc - MID) / PITCH);
        const z = lift * a * near * near * (3 - 2 * near);
        // clamped to the glass: a card slides under the bezel rather than past it
        const y0 = Math.max(SY0 + 1.5, yc - CD / 2),
          y1 = Math.min(SY1 - 1.5, yc + CD / 2);
        const key = `${y0}|${y1}|${z}`;
        if (key === c.key) return;
        c.key = key;
        if (y1 - y0 < 1.5) {
          put(c.el, { sil: "", crease: "" });
          c.text.setAttribute("d", "");
          c.avatar.setAttribute("d", "");
          return;
        }
        const ring: Ring = rrect(
            CX0,
            y0,
            CX1,
            y1,
            Math.min(3, (y1 - y0) / 2),
            4,
          ),
          top = z + CT;
        const inner = y1 - y0 > 6 ? inset(C, ring, 0.8) : [];
        put(
          c.el,
          slab(P, front, ring, inner.length > 2 ? inner : null, z, top),
        );
        const t = yc - CD / 2,
          fits = (v0: number, v1: number) => t + v0 >= y0 && t + v1 <= y1;
        const L = (x0: number, v: number, x1: number) =>
          fits(v, v) ? seg(P(x0, t + v, top), P(x1, t + v, top)) : "";
        const pic = fits(10.5, 20)
          ? poly(
              ringAt(
                P,
                rrect(CX0 + 3.5, t + 10.5, CX1 - 3.5, t + 20, 1.5, 2),
                top,
              ),
            )
          : "";
        c.text.setAttribute(
          "d",
          L(CX0 + 11, 4.2, CX0 + 30) + L(CX0 + 11, 6.8, CX0 + 22) + pic,
        );
        c.avatar.setAttribute(
          "d",
          fits(1.8, 9)
            ? poly(ringAt(P, avatarRing(CX0 + 5.5, t + 5.4), top))
            : "",
        );
      });
    }

    const loop = register(stage, (dt, now) => {
      const moving = stepS(f, dt);
      draw(now);
      return moving || !tdone(amp, now);
    });
    bag.add(loop.unregister);

    // The pointer's height is a place in the feed: a spring follows it, with a pull toward whole posts so the feed
    // settles on one. The post named and lit is read from the target, never from where the cards are drawn now.
    let act = -2;
    function aim(raw: number | null) {
      const now = performance.now();
      if (raw === null) f.t = REST;
      else {
        const n = Math.round(raw);
        f.t = n + (raw - n) * 0.35;
      }
      tset(amp, raw === null ? 0 : 1, now, 0);
      const s = raw === null ? -1 : Math.round(f.t);
      if (s !== act) {
        act = s;
        cards.forEach((c, i) =>
          c.avatar.classList.toggle("hi", i === (s < 0 ? 0 : s)),
        );
        read.textContent = s < 0 ? "rest" : `post ${s + 1}`;
      }
      loop.wake();
    }
    aim(null);

    bag.add(
      pointer(stage, {
        move: ([, sy]) =>
          aim(
            Math.min(1, Math.max(0, (sy - ENDS[0]) / (ENDS[1] - ENDS[0]))) *
              (POSTS - 1),
          ),
        leave: () => aim(null),
      }),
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
