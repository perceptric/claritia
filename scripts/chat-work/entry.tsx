// The Chat page for scripts/chat-work-check.ts: the real sidebar, chat and preview, with a server and a database made up
// here. Asking makes a form (then changes it, then an email); every move goes to window.nav and every call to
// window.calls. ?dark=1 opens it dark, ?at=<chat id> on a chat, ?old=1 on one from before the tools said what they made.

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { templateDoc } from "../../src/lib/design/email/gallery/kit";
import { emailTemplateBySlug } from "../../src/lib/design/email/gallery/catalog";
import { DEFAULT_BRAND_CSS } from "../../src/lib/studio/brandDefault";
import { TEMPLATES } from "../../src/lib/forms/templates";
import { formToPage } from "../../src/lib/studio/fromForm";
import { pageForm } from "../../src/lib/studio/page";
import { ChatView } from "../../src/components/app/ChatView";
import { DialogHost } from "../../src/components/app/Dialogs";
import { PageLookProvider } from "../../src/components/app/Hue";
import { Chat } from "../../src/components/Icons";
import type { FormSpec } from "../../src/lib/agent/chatForm";
import { Sidebar } from "../../src/components/app/Sidebar";

type Body = Record<string, unknown> & { page?: { route: string; id: string; title: string } };
type W = Window & { calls: { method: string; path: string; body: Body }[]; nav: unknown[][] };
const w = window as unknown as W;
w.calls = [];
w.nav = [];
const search = new URLSearchParams(location.search);
const F = "80e9f9aa-d3f3-43a4-80b5-416f26709236";
const E = "22222222-2222-4222-8222-222222222222";
const CHAT = "00000000-0000-4000-8000-000000000001";

// A demo form as create_form makes it: a template turned into a Studio page in the plain brand look.
const page = formToPage(TEMPLATES.find((t) => t.key === "demo")!.form());
const submit = />([^<>]+)<\/button>/;
const draft = (button: string) => pageForm({ html: page.html.replace(submit, `>${button}</button>`), css: page.css, brand: DEFAULT_BRAND_CSS, after: page.after, title: "Book a Demo" }).form;
const db: Record<string, Record<string, unknown>[]> = {
  forms: search.get("gone") ? [] : [{ id: F, workspace_id: "ws", name: "Book a Demo", status: "draft", draft: draft("Book my demo"), brand_kit_id: null }],
  emails: [{ id: E, workspace_id: "ws", name: "Demo booked", subject: "Your demo is booked", preheader: "Here's what to expect", status: "draft", doc: templateDoc(emailTemplateBySlug("welcome")!), html: "" }],
  brand_kits: [],
  workspaces: [],
  form_chats: [],
};
const sb = {
  from(table: string) {
    const tests: [string, unknown][] = [];
    let one = false;
    const q: Record<string, unknown> = {};
    for (const k of ["select", "order", "limit"]) q[k] = () => q;
    q.eq = (k: string, v: unknown) => (k === "id" && tests.push([k, v]), q);
    q.maybeSingle = () => ((one = true), q);
    q.then = (ok: (v: unknown) => unknown) => {
      const rows = (db[table] ?? []).filter((r) => tests.every(([k, v]) => r[k] === v));
      return new Promise((r) => setTimeout(r, 60)).then(() => ({ data: one ? (rows[0] ?? null) : rows, error: null })).then(ok);
    };
    return q;
  },
} as unknown as SupabaseClient;

type Msg = { role: string; text: string; made?: object[]; skill?: object };
type Chat = { id: string; title: string; messages: Msg[]; pending: { token: string; summary: string; form?: FormSpec } | null };
const formMade = (verb: string) => ({ verb, kind: "Form", name: "Book a Demo", href: `/forms/${F}` });
const skill = { key: "system:build-a-lead-form", title: "Build a lead form" };
let chat: Chat | null = search.get("old")
  ? { id: CHAT, title: "Getting started with forms", pending: null, messages: [{ role: "user", text: "Can you cook a form? Book a Demo form?" }, { role: "assistant", skill, text: `I made the Book a Demo form as a draft, and it isn't live yet.\n\nYou can see it here: https://app.tryclaritia.com/forms/${F}\n\nWant me to publish it?` }] }
  : null;
const personForm: FormSpec = {
  title: "Add contact",
  ok: "Add contact",
  fields: [
    { key: "email", label: "Email", type: "email", required: true },
    { key: "first_name", label: "First name", type: "text", value: "Ana" },
    { key: "last_name", label: "Last name", type: "text" },
    { key: "phone", label: "Phone", type: "phone" },
    { key: "f.plan", label: "Plan", type: "select", options: [{ value: "pro", label: "Pro" }, { value: "free", label: "Free" }] },
    { key: "f.renews", label: "Renewal date", type: "date", value: "2027-03-31" },
    { key: "f.topics", label: "Topics", type: "multi_select", options: [{ value: "a", label: "Baking" }, { value: "b", label: "Catering" }], value: ["a"] },
    { key: "f.notes", label: "Notes", type: "long_text" },
    { key: "consent", label: "This contact consented to receive email", type: "checkbox" },
  ],
};
function answer(message: string): Msg {
  if (/add a person/i.test(message)) return { role: "assistant", text: "Fill in what you know about Ana, and I'll add her to Audiences." };
  if (/green/.test(message)) {
    db.forms![0]!.draft = draft("Reserve my demo");
    return { role: "assistant", text: "Done. The button now says \"Reserve my demo\".", made: [formMade("Changed")] };
  }
  if (/email/.test(message)) return { role: "assistant", text: "I wrote the confirmation email as a draft. Check the reply time before you send it.", made: [{ verb: "Made", kind: "Email", name: "Demo booked", href: `/emails/campaigns/${E}` }] };
  if (/publish/i.test(message)) return { role: "assistant", text: "This makes the form live." };
  return { role: "assistant", skill, text: "I made the Book a Demo form as a draft, and it isn't live yet. It asks for work email, first and last name, company size and what they're looking for.\n\nThe \"within a day\" promise is my guess, so change it if your reply time is different. Want me to publish it?", made: [formMade("Made")] };
}
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input), location.origin);
  const method = init?.method ?? "GET";
  const body = init?.body && typeof init.body === "string" ? (JSON.parse(init.body) as Body) : {};
  w.calls.push({ method, path: url.pathname, body });
  let out: unknown = {};
  if (url.pathname === "/api/agent") {
    if (method === "GET") out = url.searchParams.get("list") ? { chats: chat ? [{ id: CHAT, title: chat.title, topic: "forms", place: null, updatedAt: "2026-12-25T12:00:00Z", named: true }] : [] } : { chat };
    else if (Array.isArray(body.name)) out = { named: [] };
    else {
      await new Promise((r) => setTimeout(r, 150));
      const said = chat?.messages ?? [];
      if (body.confirm) {
        db.forms![0]!.status = "live";
        chat = { ...chat!, pending: null, messages: [...said, { role: "assistant", text: "Book a Demo is live (version 1).", made: [formMade("Published")] }] };
      } else if (body.submit) {
        chat = { ...chat!, pending: null, messages: [...said, { role: "assistant", text: "Added Ana (ana@acme.com).", made: [{ verb: "Made", kind: "Contact", name: "Ana", href: "/emails/audiences/everyone" }] }] };
      } else if (body.cancel) {
        chat = { ...chat!, pending: null, messages: [...said, { role: "assistant", text: "Canceled. Nothing was changed." }] };
      } else {
        const message = String(body.message);
        chat = { id: CHAT, title: "Book a Demo form", pending: /add a person/i.test(message) ? { token: "f", summary: "Add contact", form: personForm } : /publish/i.test(message) ? { token: "t", summary: "Publish a form · form: Book a Demo" } : null, messages: [...said, { role: "user", text: message }, answer(message)] };
      }
      out = { chat };
    }
  }
  if (url.pathname === "/api/skills") out = { skills: [] };
  return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
};

const session = { access_token: "t", user: { id: CHAT, email: "me@acme.com" } } as unknown as Session;
const ws = { id: "ws", name: "Acme" };

function App() {
  const [at, setAt] = useState<[string, string]>(["chat", search.get("at") ?? ""]);
  useEffect(() => {
    document.documentElement.dataset.theme = search.get("dark") ? "dark" : "light";
  }, []);
  const navigate = (r: string, i = "") => (w.nav.push([r, i]), setAt([r, i]));
  return (
    <div className="flex h-screen flex-col bg-shell md:flex-row">
      <Sidebar route={at[0] as never} id={at[1]} navigate={navigate as never} counts={{}} wsName="Acme" wsId="ws" email="me@acme.com" theme="light" onTheme={() => {}} onSignOut={() => {}} create={[]} session={session} onNewChat={() => setAt(["chat", ""])} bell={null} />
      <main data-page="" className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-card md:my-2 md:mr-2 md:rounded-xl md:shadow-rest">
        {at[0] === "chat" ? (
          <PageLookProvider look={{ hue: "lilac", icon: <Chat size={16} /> }}>
            <ChatView {...({ sb, session, ws, id: at[1], navigate } as unknown as Parameters<typeof ChatView>[0])} />
          </PageLookProvider>
        ) : (
          <h1>{at.join("/")}</h1>
        )}
      </main>
      <DialogHost />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
