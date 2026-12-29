import vm from "node:vm";

/** Long enough for the biggest real page; the web server answers nobody else while a page is read. */
const READ_MS = 2000;

/**
 * Runs work that reads someone else's text, stopping it after `ms`: null when it took too long. Patterns that are quick
 * on a real page can take minutes on one written to be slow, and nothing else can interrupt them.
 */
export function inTime<T>(work: () => T, ms = READ_MS): T | null {
  try {
    return vm.runInNewContext("work()", { work }, { timeout: ms }) as T;
  } catch (e) {
    if ((e as { code?: string }).code === "ERR_SCRIPT_EXECUTION_TIMEOUT") return null;
    throw e;
  }
}
