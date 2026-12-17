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
      <div role="radiogroup" aria-label="What starts it?" className="grid grid-cols-1 gap-2 pb-2 sm:grid-cols-2">
        {STARTS.map((s) => {
          const on = pick === s.key;
          const Icon = s.icon;
          return (
            <button
              key={s.key}
              type="button"
              role="radio"
              aria-checked={on}
              data-start={s.key}
              onClick={() => setPick(s.key)}
              onDoubleClick={() => (setPick(s.key), void go())}
              className={`press flex min-h-12 items-center gap-3 rounded-md bg-card px-3 py-2 text-left text-[13px] font-medium text-ink ${on ? "shadow-focus" : "shadow-chip hover:bg-hover"}`}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-paper text-muted">
                <Icon size={15} />
              </span>
              <span className="min-w-0 break-words">{s.label}</span>
            </button>
          );
        })}
      </div>
      {error ? <ErrorNote message={error} onClose={() => setError("")} className="mt-2" /> : null}
    </Modal>
  );
}
