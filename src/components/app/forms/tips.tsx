"use client";

// The one plain line under each part of a form's screens (docs/forms-guided.md): what it's for, with an example. The
// more menu's Hide explanations puts them away on this device, for someone who knows their way around. Form Studio
// draws its own and follows the same choice (tipsStore.ts).

import { useSyncExternalStore } from "react";
import { TIPS_EVENT, tipsOn } from "./tipsStore";

const subscribe = (changed: () => void) => {
  window.addEventListener(TIPS_EVENT, changed);
  return () => window.removeEventListener(TIPS_EVENT, changed);
};
const onServer = () => true;

export const useTips = () => useSyncExternalStore(subscribe, tipsOn, onServer);

/** A line that explains the part it sits under. */
export function Tip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return useTips() ? <p data-form-tip="" className={`text-[13px] leading-[1.5] text-muted ${className}`}>{children}</p> : null;
}
