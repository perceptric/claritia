// The open wizards, the newest last (Wizard.tsx): only the top one answers Escape, and while any is open the page
// underneath can't be tabbed into. When the last one goes, the cursor goes back to where it was.

/** Sent on every move to another address in the app, so an open wizard leaves with the page it was on. */
export const NAVIGATE_EVENT = "claritia:navigate";

const open: { id: string; was: Element | null }[] = [];
const under = () => [...document.querySelectorAll<HTMLElement>("main[data-page], [data-full]")];

export const isTop = (id: string) => open.at(-1)?.id === id;

/** Of the wizards on the page, only the top one can be used. */
const settle = () => document.querySelectorAll<HTMLElement>("[data-wizard]").forEach((el) => (el.inert = !isTop(el.dataset.wizard ?? "")));

/** `was`: what had the cursor, when something in the new one takes it as it opens. */
export function enter(id: string, was: Element | null = document.activeElement): () => void {
  open.push({ id, was });
  for (const el of under()) el.inert = true;
  settle();
  return () => {
    const at = open.findIndex((w) => w.id === id);
    const [gone] = at < 0 ? [] : open.splice(at, 1);
    if (!open.length) for (const el of under()) el.inert = false;
    settle();
    if (gone?.was instanceof HTMLElement && gone.was.isConnected && gone.was !== document.body) gone.was.focus({ preventScroll: true });
  };
}

export type PanelBox = { left: number; top: number; right: number; bottom: number; full: boolean };
const WIDE_FROM = 768;

/** The page panel's place in the window; the whole window over a full-screen editor, or where there's no panel. */
export function panelBox(): PanelBox {
  const main = document.querySelector("main[data-page]");
  if (!main || document.querySelector("[data-full]")) return { left: 0, top: 0, right: 0, bottom: 0, full: true };
  const r = main.getBoundingClientRect();
  // The panel's own gap at the bottom, measured (it follows the text size): the right gap is the same, even with Tia
  // open beside the page.
  const edge = window.innerWidth >= WIDE_FROM ? Math.max(0, window.innerHeight - r.bottom) : 0;
  return { left: r.left, top: r.top, right: edge, bottom: edge, full: false };
}
