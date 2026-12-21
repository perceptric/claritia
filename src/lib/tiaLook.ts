// Where Tia's pupils go for a pointer (src/components/app/Tia.tsx): toward it, up to the edge of the eye.

/** How far the pupils move toward the pointer, in drawing units. */
export const REACH = 2.6;
/** How far the pointer is, in pixels, when the pupils reach the edge of the eye. */
export const FAR = 420;

const clamp = (n: number) => Math.max(-1, Math.min(1, n));

/** The pupils' move, in drawing units, for a pointer at (x, y) and Tia's box on the page. */
export function lookAt(
  at: { x: number; y: number },
  box: { left: number; top: number; width: number; height: number },
) {
  return {
    dx: clamp((at.x - (box.left + box.width / 2)) / FAR) * REACH,
    dy: clamp((at.y - (box.top + box.height / 2)) / FAR) * REACH,
  };
}
