// The boards an email shows on (docs/email-editor-framer.md): its desktop board, keyed by the email's id, and its phone
// board, keyed by the id with @phone. Side by side by default, so a change shows on both at once.

export type ViewMode = "both" | "desktop" | "phone";
export const PHONE = 390;
/** The room between an email's desktop and phone boards; emails stand further apart (GAP in src/lib/canvas/view.ts). */
export const PAIR_GAP = 40;
const MARK = "@phone";

export const boardKey = (email: string, phone: boolean): string => (phone ? email + MARK : email);
export const boardOf = (key: string): { email: string; phone: boolean } => (key.endsWith(MARK) ? { email: key.slice(0, -MARK.length), phone: true } : { email: key, phone: false });
