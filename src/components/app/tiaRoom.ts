"use client";

import { useEffect } from "react";

/** Gap between the last thing in a scrolling area and the Tia box. */
const GAP = 8;
/** How far under the box an area must reach before it gets room. */
const REACH = 4;
/** A pane taller than its area less this is a split view: its own scrolling parts get the room. */
const FILLS = 48;
const PAD = "data-tia-pad";
const HEIGHT = "--tia-h";

/** True when the element scrolls up and down. */
const scrollsDown = (el: HTMLElement) => {
  const y = getComputedStyle(el).overflowY;
  return y === "auto" || y === "scroll";
};

/**
 * The Tia box floats over the bottom of the page (like Omniscient's Otto), so it must never cover anything. Every
 * scrolling area that reaches under the box and has more than fits gets room at its end as tall as the box
 * (data-tia-pad in globals.css): scrolled to the end, the last row sits above the box with a gap. The box's height is
 * kept in --tia-h, so a taller box (a page chip, a long question) makes more room.
 */
export function useTiaRoom(dockBox: React.RefObject<HTMLDivElement | null>, showing: boolean) {
  useEffect(() => {
    const main = dockBox.current?.parentElement;
    if (!main || !showing) return;
    const clear = () => {
      main.style.removeProperty(HEIGHT);
      main.querySelectorAll(`[${PAD}]`).forEach((el) => el.removeAttribute(PAD));
    };
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const dock = dockBox.current;
        if (!dock) return;
        const box = dock.getBoundingClientRect();
        const room = Math.ceil(box.height);
        // Set only on a change: the style change would wake this check again.
        if (main.style.getPropertyValue(HEIGHT) !== `${room}px`) main.style.setProperty(HEIGHT, `${room}px`);
        main.querySelectorAll<HTMLElement>('[class*="overflow"]').forEach((el) => {
          if (dock.contains(el)) return;
          const r = el.getBoundingClientRect();
          const marked = el.hasAttribute(PAD);
          const under = r.height > 0 && r.top < box.top && r.bottom > box.top + REACH && r.right > box.left && r.left < box.right && scrollsDown(el);
          let fits = false;
          if (under) {
            const pad = marked ? room + GAP : 0;
            const inner = el.clientHeight;
            // More than fits, or a short list whose last item ends under the box.
            const last = el.lastElementChild?.getBoundingClientRect();
            const end = last ? last.bottom - r.top + el.scrollTop : 0;
            const fills = !!last && last.height >= inner - pad - FILLS;
            fits = el.scrollHeight - pad > inner + 1 || (!fills && end > inner - room);
          }
          if (fits && !marked) el.setAttribute(PAD, "");
          else if (!fits && marked) el.removeAttribute(PAD);
        });
      });
    };
    fit();
    const sizes = new ResizeObserver(fit);
    sizes.observe(main);
    if (dockBox.current) sizes.observe(dockBox.current);
    // Content that grows on its own (an email frame, a picture arriving) changes a style or fires a load; scrolling
    // checks again too, so nothing is missed.
    const changes = new MutationObserver(fit);
    changes.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "height"] });
    main.addEventListener("scroll", fit, true);
    main.addEventListener("load", fit, true);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      changes.disconnect();
      main.removeEventListener("scroll", fit, true);
      main.removeEventListener("load", fit, true);
      clear();
    };
  }, [dockBox, showing]);
}
