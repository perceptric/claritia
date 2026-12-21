// When a side sheet docks beside the page instead of covering it (Sheet.tsx): kept apart so the rule has a test.

/** The page keeps at least this much width (sidebar included) beside a docked sheet. */
export const PAGE_MIN = 800;
const GAP = 16;

/** Whether a sheet this wide docks beside the page in a window this wide. */
export const docks = (sheet: number, win: number) =>
  win - sheet - GAP >= PAGE_MIN;
