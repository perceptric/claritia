"use client";

// Which side wins for each field (docs/salesforce-hygiene-plan.md H1, 221): one row per field with its rule. Email is
// locked to Both ways. Until the first sync runs, a line asks to check the rules first. The do-not-sync checkbox
// in Salesforce is set up once, by the steps under the table.

import { useState } from "react";
import { MODE_LABEL, RULE_FIELDS, type Mode } from "@/lib/sources/fieldRules";
import { Select } from "../Select";
import { Lock } from "../../Icons";
import { ErrorNote, errorText, must, Td, Th, type ViewProps } from "../ui";

type Sb = ViewProps["sb"];
type Settings = Record<string, unknown> & { fields?: Record<string, Mode> };

export function SalesforceFields({ sb, sourceId, name, owner, settings, firstRun, onSaved }: { sb: Sb; sourceId: string; name: string; owner: boolean; settings: Settings; firstRun: boolean; onSaved: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const rules = settings.fields ?? {};

  const pick = async (field: string, mode: Mode) => {
    setError("");
    setBusy(true);
    try {
      must(await sb.rpc("source_settings_save", { p_id: sourceId, p_name: name, p_settings: { ...settings, fields: { ...rules, [field]: mode } } }));
      onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {firstRun ? <p className="text-[13px] font-medium text-ink">Check these before your first sync</p> : null}
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full min-w-0 text-[13px]">
          <thead>
            <tr>
              <Th>Field</Th>
              <Th>Which side wins</Th>
            </tr>
          </thead>
          <tbody>
            {RULE_FIELDS.map((f) => {
              const mode = rules[f.key] ?? f.mode;
              return (
                <tr key={f.key}>
                  <Td>{f.label}</Td>
                  <Td>
                    {f.locked ? (
                      <span className="inline-flex items-center gap-1.5 text-muted">
                        <Lock size={13} />
                        {MODE_LABEL[mode]}
                      </span>
                    ) : (
                      <Select<Mode>
                        ariaLabel={`${f.label} rule`}
                        value={mode}
                        disabled={!owner || busy}
                        options={f.modes.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
                        onChange={(m) => void pick(f.key, m)}
                      />
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <details className="rounded-md bg-hover p-3 text-[13px] text-ink">
        <summary className="cursor-pointer font-medium">Keep someone out of the sync</summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1 pl-5 text-muted">
          <li>In Salesforce Setup, open Object Manager, then Lead, then Fields &amp; Relationships.</li>
          <li>Add a Checkbox field named Claritia Do Not Sync (API name Claritia_Do_Not_Sync__c).</li>
          <li>Do the same on Contact.</li>
          <li>Tick it on any record. Claritia stops syncing that person on the next run.</li>
        </ol>
      </details>
      <ErrorNote message={error} />
    </div>
  );
}
