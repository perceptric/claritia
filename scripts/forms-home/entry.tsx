// Forms' first screen and its list for scripts/forms-home-check.ts: the real page with a fake database. ?forms=1 has
// two forms, ?dark=1 is dark. Every move goes to window.nav.
import { createRoot } from "react-dom/client";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { DialogHost } from "../../src/components/app/Dialogs";
import { FormHome } from "../../src/components/app/forms/FormHome";
import { ToastHost } from "../../src/components/app/Toaster";

const w = window as unknown as { nav: unknown[][] };
w.nav = [];
const qs = new URLSearchParams(location.search);
if (qs.get("dark")) document.documentElement.dataset.theme = "dark";
const form = (id: string, name: string, status: string) => ({ id, name, status, kind: "built", version: 1, updated_at: "2026-12-20T10:00:00Z", brand_kit_id: null, failed: 0, check: null, edited: false, last_fill: null, views: 0, starts: 0, fills: 0, fills_before: 0, booked: 0, per_day: [], lives: {} });
const forms = qs.get("forms") ? [form("f1", "Book a demo", "live"), form("f2", "Contact us", "draft")] : [];
const sb = { rpc: async (fn: string) => ({ data: fn === "forms_overview" ? { days: 30, strip: {}, forms } : [], error: null }) } as unknown as SupabaseClient;
const session = { access_token: "t", user: { id: "u1", email: "me@acme.com" } } as unknown as Session;
const props = { sb, session, ws: { id: "00000000-0000-4000-8000-000000000001", name: "Acme", features: [] }, role: "owner", id: "", navigate: (...a: unknown[]) => void w.nav.push(a) };

createRoot(document.getElementById("root")!).render(
  <div className="flex h-screen flex-col bg-shell p-2">
    <main data-page="" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-auto rounded-xl bg-card">
      <FormHome {...(props as unknown as Parameters<typeof FormHome>[0])} />
    </main>
    <DialogHost />
    <ToastHost />
  </div>,
);
