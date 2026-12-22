"use client";

// New workflow (docs/email-workflows-plan.md): "Choose a trigger" Send once makes a one-time send and opens its page,
// blank or from an email template (docs/email-templates-plan.md);
// the rest make a workflow with that trigger and open it in the editor. Tia can build one from a sentence instead, and
// Templates opens the template picker.

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyBody, type Trigger } from "@/lib/workflows/types";
import { ArrowRight, Code, Cursor, FormIcon, ListIcon, Send } from "../../Icons";
import { AiMark } from "../Ai";
import { blankDoc } from "../emails/Campaigns";
import type { TemplateBrand } from "../emails/templates/brand";
import { Suggested } from "../emails/templates/lazy";
import type { MadeEmail } from "../emails/templates/TemplateGallery";
import { Button, ErrorNote, errorText, invalidate, must } from "../ui";
import { Choice, Wizard } from "../Wizard";
import { FlowPicture } from "../WizardPictures";

export type StartKey = "send" | "form" | "list" | "clicked" | "event";

type IconT = (p: { size?: number; className?: string }) => React.ReactNode;
const STARTS: { key: StartKey; label: string; icon: IconT }[] = [
  { key: "send", label: "Send once", icon: Send },
  { key: "form", label: "Form is filled", icon: FormIcon },
  { key: "list", label: "Joins a list", icon: ListIcon },
  { key: "clicked", label: "Link is clicked", icon: Cursor },
  { key: "event", label: "Event from your app", icon: Code },
];

/** The trigger each choice starts with; Send once has none. */
const TRIGGER: Record<Exclude<StartKey, "send">, () => Trigger> = {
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

/** Makes what was picked, files it in the folder, and says where to open it. */
export async function createStart(sb: SupabaseClient, ws: string, start: StartKey, folder: string | null): Promise<{ route: "emails" | "workflows"; id: string }> {
  if (start === "send") return createSend(sb, ws, folder);
  const trigger = TRIGGER[start]();
  const body = { ...emptyBody(), trigger };
  const saved = must(await sb.rpc("workflow_save", { p_ws: ws, p_id: null, p_name: "Untitled workflow", p_draft: body, p_revision: null })) as { id: string };
  if (folder) await sb.rpc("workflow_set_folder", { p_ws: ws, p_id: saved.id, p_folder: folder });
  return { route: "workflows", id: saved.id };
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
  onDescribe?: () => void;
  onTemplates: () => void;
  brand: TemplateBrand | null;
  /** Opens the email template gallery, on one template or on all of them. */
  onEmail: (slug: string | null) => void;
}) {
  const [pick, setPick] = useState<StartKey>("send");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const s = STARTS.find((x) => x.key === pick)!;
  const begins = pick === "send" ? null : { icon: <s.icon size={18} />, label: s.label };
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
            {pick === "send" ? "Start blank" : "Continue"}
          </Button>
          {onDescribe ? (
            <Button variant="ghost" onClick={onDescribe} icon={<AiMark size={13} />}>
              Describe it to Tia
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onTemplates}>
            Workflow templates
          </Button>
          {pick === "send" ? <Suggested brand={brand} sends="you" onPick={onEmail} onAll={() => onEmail(null)} /> : null}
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
