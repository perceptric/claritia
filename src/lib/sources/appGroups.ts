// The groups the Apps page and setup's Connect your tools step sort tools into (docs/audienceful-gaps-plan.md G1, G2).
// Data only, so the browser and tests can load it.

import type { Entry } from "./catalog.ts";

/** The page's categories, in the order the dropdown and the Apps page's groups list them. */
export const CATS = [
  { id: "content", label: "Social and blog" },
  { id: "crm", label: "CRMs" },
  { id: "email", label: "Email lists" },
  { id: "sheets", label: "Sheets and databases" },
  { id: "work", label: "Tasks and tickets" },
  { id: "docs", label: "Documents and files" },
  { id: "chat", label: "Messages and texts" },
  { id: "form", label: "Forms" },
  { id: "event", label: "Meetings" },
  { id: "pay", label: "Payments" },
  { id: "shop", label: "Ecommerce" },
  { id: "auth", label: "Sign-in" },
  { id: "site", label: "Website" },
  { id: "growth", label: "Analytics and ads" },
  { id: "warehouse", label: "Data warehouses" },
  { id: "automation", label: "Automation" },
  { id: "other", label: "Other" },
] as const;
export type Cat = (typeof CATS)[number]["id"];

export function catOf(e: Entry): Cat {
  if (e.content) return "content";
  if (e.shop) return "shop";
  if (e.auth) return "auth";
  if (e.site) return "site";
  if (e.meetPay && e.group !== "event") return "pay";
  if (e.group === "crm") return "crm";
  if (e.lists || e.group === "email") return "email";
  if (e.rows && !e.work) return "sheets";
  if (e.work) return "work";
  if (e.docs || e.files) return "docs";
  if (e.chat || e.texts) return "chat";
  if (e.group === "form") return "form";
  if (e.group === "event") return "event";
  if (e.analytics || e.ads) return "growth";
  if (e.warehouse) return "warehouse";
  return "other";
}

