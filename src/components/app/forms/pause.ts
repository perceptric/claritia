import { askConfirm } from "../Dialogs";

// Pause the form (the form page's and the Forms list's more menu): a pop-up says what pausing does before it happens.

export const confirmPause = (name: string) =>
  askConfirm(`Pause ${name}`, {
    body: "The form displays \"This form is closed.\" and stops accepting submissions. Existing data and settings are kept, and you can resume it at any time.",
    ok: "Pause form",
  });
