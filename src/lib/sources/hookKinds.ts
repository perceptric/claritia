// Which tools' webhooks come in (src/lib/sources/hooks.ts). Data only, so tests and the browser can load it.

import { entryOf } from "./catalog.ts";

/** The tool groups whose webhooks come in, and the ecommerce, sign-in and website tools (G3 to G5). */
const HOOK_GROUPS = new Set(["form", "event", "api"]);
export function takesHooks(kind: string) {
  const e = entryOf(kind);
  if (!e || e.guide) return false;
  return HOOK_GROUPS.has(e.group) || !!(e.shop || e.auth || e.site);
}
