"use client";

// New workflow (docs/email-workflows-plan.md): "What starts it?" Send once makes a one-time send and opens its page;
// the rest make a workflow with that trigger and open it in the editor. Tia can build one from a sentence instead, and
// Templates opens the template picker.

import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyBody, type Trigger } from "@/lib/workflows/types";
import { CalendarIcon, Code, Cursor, FormIcon, ListIcon, Send } from "../../Icons";
import { AiMark } from "../Ai";
import { blankDoc } from "../emails/Campaigns";
import { Modal } from "../meetings/parts";
import { Select } from "../Select";
import { Button, ErrorNote, errorText, invalidate, must } from "../ui";

export type StartKey = "send" | "form" | "meeting" | "list" | "clicked" | "event";

type IconT = (p: { size?: number; className?: string }) => React.ReactNode;
const STARTS: { key: StartKey; label: string; icon: IconT }[] = [
  { key: "send", label: "Send once", icon: Send },
  { key: "form", label: "Form is filled", icon: FormIcon },
  { key: "meeting", label: "Meeting is booked", icon: CalendarIcon },
  { key: "list", label: "Joins a list", icon: ListIcon },
  { key: "clicked", label: "Link is clicked", icon: Cursor },
  { key: "event", label: "Event from your app", icon: Code },
];

/** The trigger each choice starts with; Send once has none. */
const TRIGGER: Record<Exclude<StartKey, "send">, () => Trigger> = {
  form: () => ({ kind: "form", forms: [] }),
  meeting: () => ({ kind: "meeting", events: ["booked"], types: [] }),
  list: () => ({ kind: "list", lists: [] }),
  clicked: () => ({ kind: "clicked", emails: [] }),
  event: () => ({ kind: "event", name: "" }),
};

/** Makes what was picked, files it in the folder, and says where to open it. */
export async function createStart(sb: SupabaseClient, ws: string, start: StartKey, folder: string | null, types: string[] = []): Promise<{ route: "emails" | "workflows"; id: string }> {
  if (start === "send") {
    const id = must(await sb.rpc("email_draft_save", { p_ws: ws, p_id: null, p_name: "Untitled email", p_subject: "", p_preheader: "", p_doc: blankDoc() })) as string;
    if (folder) await sb.rpc("email_set_folder", { p_ws: ws, p_id: id, p_folder: folder });
    invalidate(`email_campaigns:${ws}`);
    return { route: "emails", id: `campaigns/${id}` };
  }
  const trigger = TRIGGER[start]();
  const body = { ...emptyBody(), trigger: trigger.kind === "meeting" ? { ...trigger, types } : trigger };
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
}: {
  sb: SupabaseClient;
  ws: string;
  folder: string | null;
  onClose: () => void;
  open: (to: { route: "emails" | "workflows"; id: string }) => void;
  onDescribe?: () => void;
  onTemplates: () => void;
}) {
  const [pick, setPick] = useState<StartKey>("send");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
    <Modal
      title="What starts it?"
      onClose={onClose}
      wide
      footer={
        <>
          {onDescribe ? (
            <Button variant="ghost" onClick={onDescribe}>
              <AiMark size={13} /> Describe it to Tia
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onTemplates}>
            Templates
          </Button>
          <span className="flex-1" />
          <Button variant="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void go()} busy={busy}>
            Continue
          </Button>
        </>
      }
    >
      <div className="pb-2">
        <Select<StartKey>
          ariaLabel="What starts it?"
          className="w-full h-9 rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input"
          value={pick}
          options={STARTS.map((s) => ({ value: s.key, label: s.label, icon: <s.icon size={14} /> }))}
          onChange={setPick}
        />
      </div>
      {error ? <ErrorNote message={error} onClose={() => setError("")} className="mt-2" /> : null}
    </Modal>
  );
}
