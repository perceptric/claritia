// The open wizards, the newest last (Wizard.tsx): only the top one answers Escape, and while any is open the page
// underneath can't be tabbed into. When the last one goes, the cursor goes back to where it was.

/** Sent on every move to another address in the app, so an open wizard leaves with the page it was on. */
export const NAVIGATE_EVENT = "claritia:navigate";

const open: { id: string; was: Element | null }[] = [];
const under = () => [...document.querySelectorAll<HTMLElement>("main[data-page], [data-full]")];

export const isTop = (id: string) => open.at(-1)?.id === id;

export function enter(id: string): () => void {
  open.push({ id, was: document.activeElement });
  for (const el of under()) el.inert = true;
  return () => {
    const at = open.findIndex((w) => w.id === id);
    const [gone] = at < 0 ? [] : open.splice(at, 1);
    if (!open.length) for (const el of under()) el.inert = false;
    if (gone?.was instanceof HTMLElement && gone.was.isConnected && gone.was !== document.body) gone.was.focus({ preventScroll: true });
  };
}
