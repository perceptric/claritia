// What the owner asked Tia for before the form existed (a template's page, docs/form-templates.md): kept in this
// browser tab under the form's id, and sent to Tia once when the form opens in Form Studio.

const key = (formId: string) => `clr-first-ask:${formId}`;
/** Where the tab's storage is blocked, the request still reaches the form opened next. */
const held = new Map<string, string>();
/** As long as the Studio's own box takes. */
export const FIRST_ASK = 2000;

export function keepFirstAsk(formId: string, text: string) {
  const words = text.trim().slice(0, FIRST_ASK);
  if (!words) return;
  held.set(formId, words);
  try {
    sessionStorage.setItem(key(formId), words);
  } catch {}
}

export function firstAsk(formId: string): string {
  try {
    return held.get(formId) ?? sessionStorage.getItem(key(formId)) ?? "";
  } catch {
    return held.get(formId) ?? "";
  }
}

/** Called as it's sent, so a refresh never asks twice. */
export function dropFirstAsk(formId: string) {
  held.delete(formId);
  try {
    sessionStorage.removeItem(key(formId));
  } catch {}
}
