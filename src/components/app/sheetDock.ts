// When something docks beside the page instead of covering it (Sheet.tsx, tiaRoom.tsx), and where a note at the bottom
// sits: kept apart so the rules have a test.

/** The page keeps at least this much width (sidebar included) beside a docked sheet. */
export const PAGE_MIN = 800;
const GAP = 16;

/** Whether a sheet this wide docks beside the page in a window this wide. */
export const docks = (sheet: number, win: number) =>
  win - sheet - GAP >= PAGE_MIN;

/** Tia's column, the width in globals.css (`--tia-side`). */
export const TIA_SIDE = 380;
/** The page area keeps at least this much beside her. */
export const BESIDE_MIN = 560;

/** Whether Tia's chat fits beside a page area this wide (sidebar left out). */
export const besidePage = (page: number) => page - TIA_SIDE >= BESIDE_MIN;

type Box = { top: number; left: number; right: number; bottom: number };

/** How far up a note at the bottom middle sits, so it clears what's at the foot there (Tia's box, a reply box, a toolbar). */
export const noteRoom = (feet: Box[], win: { width: number; height: number }, gap = 24) =>
  Math.max(
    gap,
    ...feet
      .filter((f) => f.bottom > f.top && f.left < win.width / 2 && f.right > win.width / 2 && f.bottom > win.height - NEAR_FOOT)
      .map((f) => win.height - f.top + GAP / 2),
  );
/** A foot this close to the window's bottom is in the way of a note. */
const NEAR_FOOT = 120;

/** `noteRoom` for what's on screen now: everything marked `data-foot`. */
export const roomNow = () =>
  typeof document === "undefined"
    ? undefined
    : noteRoom([...document.querySelectorAll("[data-foot]")].map((e) => e.getBoundingClientRect()), { width: window.innerWidth, height: window.innerHeight });
