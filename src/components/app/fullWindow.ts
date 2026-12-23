"use client";

// A page that takes the whole window (the email editor): while one is open the sidebar steps aside and the page panel
// loses its margins. Each open page counts, so moving from one straight to another never flashes the sidebar.

import { useLayoutEffect, useSyncExternalStore } from "react";

let open = 0;
const heard = new Set<() => void>();
const tell = () => heard.forEach((f) => f());
const listen = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};

/** Takes the whole window while the component is on screen. */
export function useFullWindow(on = true) {
  useLayoutEffect(() => {
    if (!on) return;
    open += 1;
    tell();
    return () => {
      open -= 1;
      // The next page may take the window in the same breath.
      queueMicrotask(tell);
    };
  }, [on]);
}

export const useIsFullWindow = (): boolean => useSyncExternalStore(listen, () => open > 0, () => false);
