// Whether the lines that explain a form's screens show on this device (tips.tsx, and Form Studio, which is plain DOM).

const KEY = "clr-form-tips";
export const TIPS_EVENT = "claritia:form-tips";

export function tipsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export function setTips(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {}
  window.dispatchEvent(new CustomEvent(TIPS_EVENT));
}
