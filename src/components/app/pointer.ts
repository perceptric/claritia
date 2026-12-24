// Whether the person is using the pointer or the keyboard, marked on <html> as data-pointer. The focus ring
// (globals.css) shows only while it isn't there. A browser shows the ring when any key is pressed after a click, even
// Shift, so a clicked tab or row wore a black ring that looked like a bug.

const MOVES = new Set(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"]);

/** Whether a key moves the focus, so the ring is wanted. */
export const movesFocus = (key: string) => MOVES.has(key);

/** Follow the pointer and the keyboard until the returned function is called. */
export function watchPointer(doc: Document): () => void {
  const root = doc.documentElement;
  const down = () => root.setAttribute("data-pointer", "");
  const key = (e: KeyboardEvent) => {
    if (movesFocus(e.key)) root.removeAttribute("data-pointer");
  };
  doc.addEventListener("pointerdown", down, true);
  doc.addEventListener("keydown", key, true);
  return () => {
    doc.removeEventListener("pointerdown", down, true);
    doc.removeEventListener("keydown", key, true);
    root.removeAttribute("data-pointer");
  };
}
