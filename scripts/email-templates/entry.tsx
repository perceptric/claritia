// The email template gallery on a stand-in page, for scripts/email-templates-check.ts (docs/email-templates-plan.md):
// Workflows with its New workflow page (?view=home), the editor on an email step (?view=step) and the canvas's New
// email page (?view=compose), over a fake database. ?theme=dark, and ?industry=food for the brand's industry.

import { useState } from "react";
import { createRoot } from "react-dom/client";
import { DialogHost } from "../../src/components/app/Dialogs.tsx";
import { ComposeDialog } from "../../src/components/app/emails/canvas/ComposeDialog.tsx";
import { useTemplateBrand } from "../../src/components/app/emails/templates/brand.ts";
import { TemplateGallery } from "../../src/components/app/emails/templates/TemplateGallery.tsx";
import { WorkflowEditor } from "../../src/components/app/workflows/Editor.tsx";
import { WorkflowsHome } from "../../src/components/app/workflows/Home.tsx";
import { docFromBody } from "../../src/lib/design/email/doc.ts";
import type { Body, Step } from "../../src/lib/workflows/types.ts";

type Row = Record<string, unknown>;
const params = new URLSearchParams(location.search);
const view = params.get("view");
if (params.get("theme") === "dark") document.documentElement.dataset.theme = "dark";
const calls: { fn: string; body: unknown }[] = [];
(window as unknown as { calls: typeof calls }).calls = calls;

const kit = { id: "k1", tokens: { accent: "#1F5C46", text: "#17211C", muted: "#5B665F", background: "#FFFFFF", inputBg: "#F4F6F2", border: "#DCE3DC", buttonBg: "#1F5C46", buttonText: "#FFFFFF", buttonRadius: 10, radius: 10, font: "Inter, sans-serif" }, logo_url: null, design: {}, studio_profile: { industry: "realestate", sector: params.get("industry") ?? "real_estate", language: "en", country: "US" }, book_name: "Fern Homes" };
const body = { subject: "Thanks for reaching out", preheader: "", paragraphs: ["Someone will reply within a day."], cta_label: "", cta_url: "" };
const draft: Body = { trigger: { kind: "form", forms: ["f1"] }, steps: [{ id: "m1", kind: "email", email: { ...body, doc: docFromBody(body) }, from: "team", approved: false } as Step], goals: [], entry: { mode: "once", gapDays: 30 } };

const rpc = async (fn: string, a: Row) => {
  calls.push({ fn, body: a });
  if (fn === "workflow_save") return { data: { id: "w1", revision: 1 }, error: null };
  if (fn === "workflow_email_ensure") return { data: (a.p_steps as Row[]).map((s) => ({ id: `copy-${String(s.step)}`, ...s, made: false })), error: null };
  if (fn === "email_draft_save") return { data: "dddddddd-0000-4000-8000-000000000009", error: null };
  return { data: fn === "email_campaigns" ? [] : null, error: null };
};
function query(table: string) {
  const q: Record<string, unknown> = {};
  let one = false;
  for (const k of ["select", "eq", "neq", "in", "is", "order", "limit", "or", "not"]) q[k] = () => q;
  q.maybeSingle = () => ((one = true), q);
  const rows: Row[] = table === "brand_kits" ? [kit] : [];
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: one ? (rows[0] ?? null) : rows, count: rows.length, error: null }).then(ok);
  return q;
}
const sb = { from: query, rpc } as never;
const session = { access_token: "t", user: { id: "u1" } } as never;
const ws = { id: "ws1", name: "Fern Homes", features: [] } as never;

function Home() {
  const [id, setId] = useState(params.get("id") ?? "");
  return <WorkflowsHome sb={sb} session={session} ws={ws} role="owner" id={id} navigate={((r: string, i = "") => (calls.push({ fn: "navigate", body: { r, i } }), r === "workflows" && setId(i))) as never} />;
}
function Compose() {
  const brand = useTemplateBrand(sb, "ws1", "Fern Homes");
  const [open, setOpen] = useState<{ start: string | null } | null>(null);
  const close = () => setOpen(null);
  return open ? <TemplateGallery session={session} ws="ws1" brand={brand} start={open.start} onMade={(e) => (calls.push({ fn: "made", body: e }), close())} onClose={close} /> : <ComposeDialog busy={false} error={null} onWrite={() => {}} onBlank={() => {}} onClose={() => {}} brand={brand} onTemplate={(start) => setOpen({ start })} />;
}
const data = {
  wf: { id: "99999999-0000-4000-8000-000000000001", name: "Contact us follow-up", status: "draft" as const, draft, draft_revision: 0, live_version: null, updated_at: new Date().toISOString(), meeting_kind: null },
  draft,
  live: null,
  versions: [],
  names: { forms: [{ id: "f1", name: "Contact us" }], types: [], members: [], templates: [] },
  words: { forms: { f1: "Contact us" } },
  form: null, stats: { entered: 0, active: 0, steps: {} },
};
createRoot(document.getElementById("root")!).render(
  <>
    <DialogHost />
    {view === "step" ? (
      <div style={{ height: "100%", display: "flex", flexDirection: "column" }}>
        <WorkflowEditor role="owner" sb={sb} session={session} ws={ws} navigate={() => {}} data={data} reload={async () => {}} />
      </div>
    ) : view === "compose" ? (
      <Compose />
    ) : (
      <Home />
    )}
  </>,
);
