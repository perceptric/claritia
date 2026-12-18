"use client";

// Campaign templates (219 campaign_template_save, campaign_from_template): a campaign saved with its brief, docs,
// pieces and tasks, every date kept as days from its start. Use lays the dates out again from the day you pick.

import { useState } from "react";
import { fromTemplate, homeKey, loadTemplates } from "@/lib/campaigns/client";
import { Copy, Trash } from "../../Icons";
import { DatePick } from "../DatePick";
import { askConfirm } from "../Dialogs";
import { Button, Empty, ErrorNote, errorText, invalidate, Loading, must, Page, Td, Th, useQuery, type ViewProps } from "../ui";
import { fmtDay } from "./CampaignsView";

const DAY_CHARS = 10;
const today = () => new Date().toISOString().slice(0, DAY_CHARS);

export function Templates(props: ViewProps) {
  const { sb, ws, navigate } = props;
  const key = `campaign_templates:${ws.id}`;
  const q = useQuery(key, () => loadTemplates(sb, ws.id));
  const [starts, setStarts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const back = { label: "Campaigns", onClick: () => navigate("campaigns") };
  const use = async (id: string, name: string) => {
    setBusy(id);
    setError("");
    try {
      const made = await fromTemplate(sb, id, starts[id] ?? today(), name);
      invalidate(homeKey(ws.id));
      navigate("campaigns", made);
    } catch (e) {
      setError(errorText(e));
    }
    setBusy("");
  };
  const remove = async (id: string, name: string) => {
    if (!(await askConfirm(`Delete the template ${name}?`, { ok: "Delete", danger: true }))) return;
    try {
      must(await sb.from("campaign_plans").delete().eq("id", id).eq("is_template", true));
    } catch (e) {
      setError(errorText(e));
    }
    q.reload();
  };
  return (
    <Page title="Templates" icon={<Copy size={16} />} trail={[back]}>
      <div className="mx-auto flex w-full max-w-[880px] min-w-0 flex-col gap-4 pb-16">
        <ErrorNote message={error} onClose={() => setError("")} />
        {q.error ? <ErrorNote message={errorText(q.error)} onRetry={q.reload} /> : null}
        {!q.data && !q.error ? <Loading /> : null}
        {q.data && !q.data.length ? <Empty title="No templates yet">Open a campaign and pick Save as template from its menu.</Empty> : null}
        {q.data?.length ? (
          <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr>
                  <Th>Template</Th>
                  <Th>Starts on</Th>
                  <Th className="text-right">{""}</Th>
                </tr>
              </thead>
              <tbody>
                {q.data.map((t) => (
                  <tr key={t.id}>
                    <Td className="py-2 whitespace-normal">
                      <span className="font-medium break-words text-ink">{t.name}</span>
                      {t.goal ? <span className="block text-[12px] text-muted">{t.goal}</span> : null}
                      {t.starts_on ? <span className="block text-[12px] text-faint">{`Saved from ${fmtDay(t.starts_on)}`}</span> : null}
                    </Td>
                    <Td>
                      <DatePick label="Starts on" value={starts[t.id] ?? today()} onChange={(v) => setStarts((m) => ({ ...m, [t.id]: v }))} />
                    </Td>
                    <Td className="text-right">
                      <span className="inline-flex flex-wrap justify-end gap-1.5">
                        <Button size="sm" variant="ghost" icon={<Trash size={13} />} onClick={() => void remove(t.id, t.name)}>
                          Delete
                        </Button>
                        <Button size="sm" variant="primary" busy={busy === t.id} onClick={() => void use(t.id, t.name)}>
                          Use
                        </Button>
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </Page>
  );
}
