// One page or multi-page, as last picked over a gallery (docs/form-templates.md, Pages): kept on this computer, so
// the Form Studio's picker and Forms › Templates open the way they were left. Browser.

import { isPagesMode, type PagesMode } from "./pages.ts";

const KEY = "claritia.templatePages";

/** The pick, or one page before there is one. A browser that blocks storage starts on one page each time. */
export function pickedPages(): PagesMode {
  try {
    const v = localStorage.getItem(KEY);
    return isPagesMode(v) ? v : "one";
  } catch {
    return "one";
  }
}

export function pickPages(m: PagesMode) {
  try {
    localStorage.setItem(KEY, m);
  } catch {
    // Storage is off: the pick lasts until the page closes.
  }
}
