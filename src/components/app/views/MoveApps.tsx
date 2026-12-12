"use client";

// Move from another tool (docs/audienceful-gaps-plan.md G7). Filled in with the imports.

import type { ViewProps } from "../ui";

export const MOVE_TOOLS = [
  { id: "mailchimp", name: "Mailchimp", domain: "mailchimp.com" },
  { id: "kit", name: "Kit", domain: "kit.com" },
  { id: "beehiiv", name: "beehiiv", domain: "beehiiv.com" },
] as const;

export function MoveApps(_props: ViewProps) {
  return null;
}
