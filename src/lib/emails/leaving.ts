// A campaign's page and its email in the editor are two screens over one draft. Each saves what's left as it closes;
// the next one waits for that save before it reads the email, so neither opens on an older copy.

let last: Promise<unknown> = Promise.resolve();

/** A save still going as a screen closes. */
export function keepSaving(p: Promise<unknown>) {
  last = Promise.allSettled([last, p]);
}

/** Resolves once every such save is done. A stuck one is waited on for 8 seconds at most. */
export const savesDone = (): Promise<void> => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([last.then(() => undefined), new Promise<void>((r) => (t = setTimeout(r, 8000)))]).finally(() => clearTimeout(t));
};
