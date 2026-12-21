// Where the / skill menu opens beside a Tia box (parts.tsx SlashMenu): kept apart so the rule has a test.

export const MENU_MAX = 340;
const MENU_MIN = 160;
const MENU_GAP = 16;

/**
 * Where the skill menu opens: above the box while there's room for all of it, else on the side with more room,
 * no taller than that room allows.
 */
export function menuPlace(
  above: number,
  below: number,
): { below: boolean; max: number } {
  const room = (n: number) =>
    Math.max(MENU_MIN, Math.min(MENU_MAX, Math.floor(n - MENU_GAP)));
  if (above - MENU_GAP >= MENU_MAX || above >= below)
    return { below: false, max: room(above) };
  return { below: true, max: room(below) };
}
