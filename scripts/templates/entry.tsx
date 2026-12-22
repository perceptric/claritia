// Templates for scripts/templates-check.ts and scripts/email-templates-check.ts: the real page (Forms and Emails) with
// a fake database (one workspace brand) and a fake server. The page's address is the app's
// (/templates/forms/<slug>?theme=<style>), and moving to another section works as in the app; every call goes to
// window.calls and every move to window.nav. ?dark=1 shows it dark.

import { createRoot } from "react-dom/client";
import type { SupabaseClient, Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { TemplatesView } from "../../src/components/app/templates/TemplatesView";
import { DialogHost } from "../../src/components/app/Dialogs";
import { PageLookProvider } from "../../src/components/app/Hue";
import { NAVIGATE_EVENT } from "../../src/components/app/wizardStack";
import { Grid } from "../../src/components/Icons";
import { hueOf, NAV, resolveRoute } from "../../src/lib/nav";

type W = Window & { calls: { path: string; body: Record<string, unknown> }[]; nav: unknown[][] };
const w = window as unknown as W;
w.calls = [];
w.nav = [];
// A workspace brand read from its site, with a teal stage.
const KIT = { id: "11111111-1111-4111-8111-111111111111", name: "acme.com", studio_css: ":root{--brand-primary:#0f766e;--brand-bg:#ccfbf1;--brand-text:#111}", logo_url: null, source_url: "https://acme.com", notes: [] };

function from(table: string) {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "order", "limit", "in"]) q[k] = () => q;
  const rows = table === "brand_kits" ? [KIT] : [];
  q.maybeSingle = () => Promise.resolve({ data: rows[0] ?? null, error: null });
  q.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(res, rej);
  return q;
}
const sb = { from, rpc: () => Promise.resolve({ data: null, error: null }) } as unknown as SupabaseClient;

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const path = String(input).replace(location.origin, "").split("?")[0]!;
  const body = init?.body && typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
  w.calls.push({ path, body });
  return new Response(JSON.stringify(path === "/api/forms/templates" ? { id: "f1", workflows: 0 } : path === "/api/forms/templates/match" ? { ids: ["general.contact-us"] } : {}), { status: 200, headers: { "content-type": "application/json" } });
};

const session = { access_token: "t", user: { id: "u1", email: "me@acme.com" } } as unknown as Session;
const ws = { id: "00000000-0000-4000-8000-000000000001", name: "Acme", features: [] } as never;
if (new URLSearchParams(location.search).get("dark")) document.documentElement.dataset.theme = "dark";
const at = () => {
  const [, first = "", ...rest] = location.pathname.split("/");
  return resolveRoute(first, rest.join("/")).id;
};

function App() {
  const [id, setId] = useState(at);
  useEffect(() => {
    const back = () => setId(at());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const navigate = (route: string, to = "", query = "") => {
    w.nav.push(query ? [route, to, query] : [route, to]);
    if (route !== "templates") return;
    history.pushState(null, "", `/templates/${to}${query ? `?${query}` : ""}`);
    setId(at());
    window.dispatchEvent(new Event(NAVIGATE_EVENT));
  };
  return (
    <PageLookProvider look={{ hue: hueOf(NAV.find((n) => n.route === "templates")!), icon: <Grid size={14} />, name: "Templates" }}>
      <main data-page="" style={{ height: "100vh", overflow: "hidden" }} className="bg-card">
        <TemplatesView sb={sb} session={session} ws={ws} role="owner" navigate={navigate as never} id={id} />
      </main>
      <DialogHost />
    </PageLookProvider>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
