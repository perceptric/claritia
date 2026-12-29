// The post editor's saving (docs/blog-plan.md): one save at a time, each naming the rev it started from. A change that
// didn't reach the server is kept, under anything written since, and sent again by itself. One the server refuses is
// kept too, but alone, so a slug someone else has doesn't hold back the words.

type Change = Record<string, unknown>;
type Saved = { rev: number };
const statusOf = (e: unknown) => (e as { status?: number } | null)?.status;
const CONFLICT = 409;
const isRefusal = (e: unknown) => {
  const s = statusOf(e);
  return s === 400 || s === 413 || s === 422;
};
const RETRY_MS = 2000;
const RETRY_MAX_MS = 60_000;

export type SaverOptions<P extends Saved> = {
  rev: number;
  /** Wait this long after a change for the next one. */
  waitMs: number;
  send: (change: Change, rev: number) => Promise<P>;
  onSaved: (p: P) => void;
  /** Someone saved first: load the post again. What was being saved is dropped. */
  onConflict: (e: unknown) => Promise<void>;
  /** A save failed: once for each refusal, and once for a run of lost ones. */
  onError: (e: unknown) => void;
};

export function makeSaver<P extends Saved>(o: SaverOptions<P>) {
  let rev = o.rev;
  let pending: Change = {};
  /** The values the server refused, by field, until they change. */
  let refused: Change = {};
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lost = 0;
  let closed = false;
  const later = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  };

  /** Sends one part. True when what's left can be sent too. */
  async function part(change: Change): Promise<boolean> {
    try {
      const p = await o.send(change, rev);
      rev = p.rev;
      lost = 0;
      o.onSaved(p);
      return true;
    } catch (e) {
      if (statusOf(e) === CONFLICT || isRefusal(e)) lost = 0;
      if (statusOf(e) === CONFLICT) {
        pending = {};
        refused = {};
        await o.onConflict(e);
        return false;
      }
      const fields = Object.entries(change);
      if (isRefusal(e) && fields.length > 1) {
        for (const [i, [k, v]] of fields.entries()) {
          if (await part({ [k]: v })) continue;
          // Lost, or someone saved first: the fields not sent yet wait with the rest.
          if (lost)
            pending = {
              ...Object.fromEntries(fields.slice(i + 1)),
              ...pending,
            };
          return false;
        }
        return true;
      }
      if (isRefusal(e)) {
        refused = { ...refused, ...change };
        o.onError(e);
        return true;
      }
      pending = { ...change, ...pending };
      if (!lost++) o.onError(e);
      if (!closed) later(Math.min(RETRY_MS * 2 ** (lost - 1), RETRY_MAX_MS));
      return false;
    }
  }

  /** Saves what's waiting. False when something still isn't saved. */
  async function flush(): Promise<boolean> {
    if (timer) clearTimeout(timer);
    timer = null;
    while (running) await running;
    if (Object.keys(pending).length) {
      const change = pending;
      pending = {};
      running = part(change).then(() => {
        running = null;
      });
      await running;
    }
    return !unsaved();
  }
  const unsaved = () =>
    !!running ||
    Object.keys(pending).length > 0 ||
    Object.keys(refused).length > 0;

  return {
    flush,
    unsaved,
    rev: () => rev,
    /** The post on screen is this rev. A newer one is the server's copy, in place of ours. */
    took: (r: number) => {
      if (r <= rev) return;
      rev = r;
      pending = {};
      refused = {};
    },
    change(c: Change, now = false) {
      pending = { ...pending, ...c };
      for (const k of Object.keys(c)) delete refused[k];
      if (now) void flush();
      else later(o.waitMs);
    },
    open: () => {
      closed = false;
    },
    /** The editor is closing: one last save, and no more tries after it. */
    close() {
      closed = true;
      void flush();
    },
  };
}
