"use client";

// New workflow (docs/email-workflows-plan.md): "Choose a trigger" Send once makes a one-time send and opens its page,
// blank or from an email template (docs/email-templates-plan.md);
// Transactional email makes a workflow with that one email, blank or from a template (docs/transactional-workflows.md);
// the rest make a workflow with that trigger and open it in the editor. Tia can build one from a sentence instead, and
// Templates opens the template picker.

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withoutFooter } from "@/lib/workflows/stepEmails";
import { emptyBody, emptyEmail, newStep, type Body, type Step, type Trigger } from "@/lib/workflows/types";
import { ArrowRight, Code, Cursor, FormIcon, ListIcon, Mail, Send } from "../../Icons";
import { AiMark } from "../Ai";
import { blankDoc } from "../emails/Campaigns";
import type { TemplateBrand } from "../emails/templates/brand";
import { Suggested } from "../emails/templates/lazy";
import type { MadeEmail } from "../emails/templates/TemplateGallery";
import { Button, ErrorNote, errorText, invalidate, must } from "../ui";
import { Choice, Wizard } from "../Wizard";
import { FlowPicture } from "../WizardPictures";

export type StartKey = "send" | "tx" | "form" | "list" | "clicked" | "event";

type IconT = (p: { size?: number; className?: string }) => React.ReactNode;
const STARTS: { key: StartKey; label: string; icon: IconT }[] = [
  { key: "send", label: "Send once", icon: Send },
  { key: "tx", label: "Transactional email", icon: Mail },
  { key: "form", label: "Form is filled", icon: FormIcon },
  { key: "list", label: "Joins a list", icon: ListIcon },
  { key: "clicked", label: "Link is clicked", icon: Cursor },
  { key: "event", label: "Event from your app", icon: Code },
];

/** The trigger each choice starts with; Send once has none, and a transactional email makes its own (txBody). */
const TRIGGER: Record<Exclude<StartKey, "send" | "tx">, () => Trigger> = {
  form: () => ({ kind: "form", forms: [] }),
  list: () => ({ kind: "list", lists: [] }),
  clicked: () => ({ kind: "clicked", emails: [] }),
  event: () => ({ kind: "event", name: "" }),
};

/** Makes a one-time send, blank or from a template, files it in the folder, and says where to open it. */
export async function createSend(sb: SupabaseClient, ws: string, folder: string | null, made?: MadeEmail): Promise<{ route: "emails"; id: string }> {
  const id = must(await sb.rpc("email_draft_save", { p_ws: ws, p_id: null, p_name: made?.name ?? "Untitled email", p_subject: made?.subject ?? "", p_preheader: made?.preheader ?? "", p_doc: made?.doc ?? blankDoc() })) as string;
  if (folder) await sb.rpc("email_set_folder", { p_ws: ws, p_id: id, p_folder: folder });
  invalidate(`email_campaigns:${ws}`);
  return { route: "emails", id: `campaigns/${id}` };
}

const EVENT_MAX = 60;
/** An event's name from the email's: "Order receipt" is order_receipt. */
const eventName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, EVENT_MAX);

/** A transactional workflow: an event from the app, then its email, blank or a template's. */
export function txBody(made?: Pick<MadeEmail, "name" | "subject" | "preheader" | "doc">): Body {
  const step = newStep("email") as Extract<Step, { kind: "email" }>;
  const email = made ? { ...emptyEmail(), subject: made.subject, preheader: made.preheader, doc: withoutFooter(made.doc) } : step.email;
  return { ...emptyBody(), trigger: { kind: "event", name: made ? eventName(made.name) : "" }, steps: [{ ...step, email }], entry: { mode: "repeat", gapDays: 1 }, tx: { hide: true } };
}

/** Saves a new workflow, files it in the folder, and says where to open it. */
async function saveNew(sb: SupabaseClient, ws: string, folder: string | null, name: string, body: Body): Promise<{ route: "workflows"; id: string }> {
  const saved = must(await sb.rpc("workflow_save", { p_ws: ws, p_id: null, p_name: name, p_draft: body, p_revision: null })) as { id: string };
  if (folder) await sb.rpc("workflow_set_folder", { p_ws: ws, p_id: saved.id, p_folder: folder });
  return { route: "workflows", id: saved.id };
}

/** Makes a transactional workflow, blank or from an email template. */
export const createTx = (sb: SupabaseClient, ws: string, folder: string | null, made?: MadeEmail) => saveNew(sb, ws, folder, made?.name ?? "Untitled workflow", txBody(made));

/** Makes what was picked, files it in the folder, and says where to open it. */
export async function createStart(sb: SupabaseClient, ws: string, start: StartKey, folder: string | null): Promise<{ route: "emails" | "workflows"; id: string }> {
  if (start === "send") return createSend(sb, ws, folder);
  if (start === "tx") return createTx(sb, ws, folder);
  return saveNew(sb, ws, folder, "Untitled workflow", { ...emptyBody(), trigger: TRIGGER[start]() });
}

export function NewWorkflowDialog({
  sb,
  ws,
  folder,
  onClose,
  open,
  onDescribe,
  onTemplates,
  brand,
  onEmail,
}: {
  sb: SupabaseClient;
  ws: string;
  folder: string | null;
  onClose: () => void;
  open: (to: { route: "emails" | "workflows"; id: string }) => void;
  /** Tia builds it from words; `tx` when it's a transactional email. */
  onDescribe?: (tx: boolean) => void;
  onTemplates: () => void;
  brand: TemplateBrand | null;
  /** Opens the email template gallery, on one template or on all of them, for a one-time send or a transactional email. */
  onEmail: (slug: string | null, tx: boolean) => void;
}) {
  const [pick, setPick] = useState<StartKey>("send");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const s = STARTS.find((x) => x.key === pick)!;
  const email = pick === "send" || pick === "tx";
  const begins = email ? null : { icon: <s.icon size={18} />, label: s.label };
  const go = async () => {
    setBusy(true);
    setError("");
    try {
      open(await createStart(sb, ws, pick, folder));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Wizard
      name="New workflow"
      title="Choose a trigger"
      stage={<FlowPicture start={begins} />}
      onClose={onClose}
      footer={
        <>
          <Button onClick={() => void go()} busy={busy} icon={<ArrowRight size={14} />}>
            {email ? "Start blank" : "Continue"}
          </Button>
          {onDescribe ? (
            <Button variant="ghost" onClick={() => onDescribe(pick === "tx")} icon={<AiMark size={13} />}>
              Describe it to Tia
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onTemplates}>
            Workflow templates
          </Button>
          {email ? <Suggested key={pick} brand={brand} sends={pick === "tx" ? "tx" : "you"} onPick={(t) => onEmail(t, pick === "tx")} onAll={() => onEmail(null, pick === "tx")} /> : null}
        </>
      }
    >
      <div role="radiogroup" aria-label="Trigger" className="flex flex-col gap-2.5">
        {STARTS.map((s) => (
          <Choice key={s.key} on={pick === s.key} onPick={() => setPick(s.key)} icon={<s.icon size={18} />} title={s.label} />
        ))}
      </div>
      <ErrorNote message={error} onClose={() => setError("")} className="mt-3" />
    </Wizard>
  );
}
