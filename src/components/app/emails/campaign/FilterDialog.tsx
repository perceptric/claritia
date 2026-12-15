"use client";

// Who gets a campaign (docs/campaign-page-plan.md 2), opened from the Overview's Edit filter, laid out like Conversion's.
// Left: groups of conditions (All of these or Any of these; groups count when any of them matches), Add group, the
// groups to leave out, and Tia's box, where a sentence becomes conditions (/api/emails/rule). Right: Add a condition,
// in the three groups of CAMPAIGN_KINDS; a pick goes into the group last touched. The count is email_campaign_preview
// for the rule on screen, a pause after the last change, under the same key the page reads so a saved rule shows at
// once. Use this filter saves the rule on the draft; no conditions means everyone.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cleanRule } from "@/lib/emails/campaignRule";
import { CAMPAIGN_KINDS, checkRule, emptyRule, MAX_CONDS, MAX_GROUPS, newCond, type Cond, type CondKind, type Group, type Rule } from "@/lib/emails/segmentSql";
import { ArrowRight, Branch, CalendarIcon, Code, FormIcon, Funnel, Globe, Hash, ListIcon, Mail, Plus, Send, Signpost, Star, User, X } from "../../../Icons";
import { AiMark, AiTag } from "../../Ai";
import { isoDay } from "../../DatePick";
import { Select } from "../../Select";
import { Button, ErrorNote, errorText, IconButton, must, postJson, Segmented, useDebounced, useQuery } from "../../ui";
import { CondParts, useChoices } from "../AudienceSetup";
import type { CampaignProps, Preview } from "./types";

const COUNT_PAUSE_MS = 400;
const ICON = 14;
const TEXT_MAX = 500;
const n = (x: number) => x.toLocaleString("en-US");
const MATCH: { value: Group["match"]; label: string }[] = [
  { value: "all", label: "All of these" },
  { value: "any", label: "Any of these" },
];

/** Each kind's icon, in the palette and on its condition. */
export const KIND_ICON: Record<CondKind, React.ReactNode> = {
  field: <User size={ICON} />,
  tag: <Hash size={ICON} />,
  country: <Globe size={ICON} />,
  added: <CalendarIcon size={ICON} />,
  list: <ListIcon size={ICON} />,
  segment: <Funnel size={ICON} />,
  workflow: <Branch size={ICON} />,
  recent: <Mail size={ICON} />,
  post: <Send size={ICON} />,
  form: <FormIcon size={ICON} />,
  meeting: <CalendarIcon size={ICON} />,
  event: <Code size={ICON} />,
  status: <Star size={ICON} />,
  stars: <Star size={ICON} />,
  joined: <CalendarIcon size={ICON} />,
  came_from: <Signpost size={ICON} />,
  paid: <Star size={ICON} />,
};
const KIND_OPTIONS = CAMPAIGN_KINDS.flatMap((g) => g.kinds.map((k) => ({ value: k.kind, label: k.label, group: g.group })));
const kindLabel = (k: CondKind) => KIND_OPTIONS.find((o) => o.value === k)?.label ?? "Condition";

/** The list with item i swapped for x, or taken out when x is null. */
const replaceAt = <T,>(list: T[], i: number, x: T | null): T[] => [...list.slice(0, i), ...(x ? [x] : []), ...list.slice(i + 1)];
const startRule = (r: Rule | null | undefined): Rule => (r && r.groups.length ? r : emptyRule());

export function FilterDialog(props: CampaignProps & { onClose: () => void }) {
  const { sb, session, ws, setup, saveSetup, onClose } = props;
  const [rule, setRuleRaw] = useState<Rule>(() => startRule(setup.rule));
  const [active, setActive] = useState(0);
  const [byTia, setByTia] = useState(false);
  const [ask, setAsk] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState("");
  const choices = useChoices(sb, ws.id);

  const setRule = (r: Rule) => {
    setRuleRaw(r);
    setByTia(false);
  };
  const cleaned = cleanRule(rule);
  const checked = cleaned ? checkRule(cleaned) : null;
  const problem = checked && "error" in checked ? checked.error : "";
  const sendable: Rule | null = checked && "rule" in checked ? checked.rule : null;
  const condCount = rule.groups.reduce((t, g) => t + g.conds.length, 0);

  // The count, a pause after the last change, for a rule the whitelist takes (the page's own key and call).
  const ruleKey = useDebounced(problem ? null : JSON.stringify(sendable), COUNT_PAUSE_MS);
  const count = useQuery(
    ruleKey === null ? null : `email_campaign_preview:${ws.id}:${ruleKey}:${setup.topic_id ?? ""}:${setup.important === true}`,
    async () => must(await sb.rpc("email_campaign_preview", { p_ws: ws.id, p_rule: JSON.parse(ruleKey ?? "null"), p_topic: setup.topic_id ?? null, p_important: setup.important === true })) as Preview,
    { staleMs: 0 },
  );

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector('[role="listbox"]')) return;
      onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const ids = {
    tag: choices.tags[0]?.value,
    field: choices.fields[0]?.value,
    list: choices.lists[0]?.value,
    segment: choices.segments[0]?.value,
    workflow: choices.workflows[0]?.value,
    email: choices.posts[0]?.value,
    event: choices.events[0]?.value,
  };
  const setGroup = (gi: number, g: Group | null) => setRule({ groups: replaceAt(rule.groups, gi, g) });
  const addCond = (gi: number, kind: CondKind) => {
    if (condCount >= MAX_CONDS) return;
    const at = rule.groups[gi] ? gi : 0;
    const g = rule.groups[at] ?? { match: "all" as const, exclude: false, conds: [] };
    setRule({ groups: replaceAt(rule.groups.length ? rule.groups : [g], at, { ...g, conds: [...g.conds, newCond(kind, ids)] }) });
    setActive(at);
  };
  const addGroup = (exclude: boolean) => {
    if (rule.groups.length >= MAX_GROUPS) return;
    setRule({ groups: [...rule.groups, { match: "all", exclude, conds: [] }] });
    setActive(rule.groups.length);
  };

  const askTia = async () => {
    const text = ask.trim();
    if (!text || asking) return;
    setAsking(true);
    setAskError("");
    try {
      const r = await postJson<{ rule: Rule | null }>(session, "/api/emails/rule", { workspaceId: ws.id, text: text.slice(0, TEXT_MAX), rule: sendable, today: isoDay(new Date()) });
      setRuleRaw(startRule(r.rule));
      setByTia(true);
      setActive(0);
      setAsk("");
    } catch (e) {
      setAskError(errorText(e));
    } finally {
      setAsking(false);
    }
  };

  const use = () => {
    if (problem) return;
    saveSetup({ rule: sendable });
    onClose();
  };

  const indexed = rule.groups.map((g, gi) => ({ g, gi }));
  const keep = indexed.filter((x) => !x.g.exclude);
  const leave = indexed.filter((x) => x.g.exclude);
  const groupBox = ({ g, gi }: { g: Group; gi: number }) => (
    <GroupBox
      key={gi}
      group={g}
      picked={active === gi}
      removable={rule.groups.length > 1}
      full={condCount >= MAX_CONDS}
      choices={choices}
      onPick={() => setActive(gi)}
      onChange={(x) => setGroup(gi, x)}
      onAdd={(k) => addCond(gi, k)}
    />
  );
  const people = count.data ? count.data.ready : null;

  const node = (
    <>
      <div className="anim-fade fixed inset-0 z-[87] bg-scrim" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label="Recipients" className="anim-rise-sm fixed inset-x-2 top-1/2 z-[88] mx-auto flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-[1000px] -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-card shadow-float">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row">
          <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold text-ink">Recipients</h2>
              {byTia ? <AiTag /> : null}
              <span className="flex-1" />
              {people === null ? null : (
                <span className="text-[13px] text-muted tabular-nums" aria-live="polite">
                  <b className="font-semibold text-ink">{n(people)}</b> {people === 1 ? "person" : "people"}
                </span>
              )}
            </div>
            {keep.map((x, i) => (
              <div key={x.gi} className="flex min-w-0 flex-col gap-2.5">
                {i ? <Divider word="or" /> : null}
                {groupBox(x)}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" size="sm" onClick={() => addGroup(false)} disabled={rule.groups.length >= MAX_GROUPS}>
                <Plus size={13} /> Add group
              </Button>
              {leave.length ? null : (
                <Button variant="plain" size="sm" onClick={() => addGroup(true)} disabled={rule.groups.length >= MAX_GROUPS}>
                  <Plus size={13} /> Leave some out
                </Button>
              )}
            </div>
            {leave.length ? (
              <div className="flex min-w-0 flex-col gap-2.5">
                <Divider word="Leave these out" />
                {leave.map(groupBox)}
              </div>
            ) : null}
            <span className="min-h-2 flex-1" />
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void askTia();
              }}
              className="flex min-w-0 flex-col gap-2 rounded-xl bg-card p-2.5 shadow-rest"
            >
              <div className="flex min-w-0 items-center gap-2 pl-1.5">
                <AiMark working={asking} />
                <input value={ask} onChange={(e) => setAsk(e.target.value)} maxLength={TEXT_MAX} placeholder="Describe who gets it" aria-label="Describe who gets it" className="h-8 min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-faint" />
                <IconButton type="submit" label="Write the filter" disabled={!ask.trim() || asking}>
                  <ArrowRight size={15} />
                </IconButton>
              </div>
              <ErrorNote message={askError} />
            </form>
          </div>
          <aside aria-label="Add a condition" className="flex shrink-0 flex-col border-t border-line p-5 md:w-[320px] md:border-t-0 md:border-l">
            <div className="flex items-center gap-2">
              <h2 className="min-w-0 flex-1 text-[13px] font-semibold text-ink">Add a condition</h2>
              <IconButton label="Close" onClick={onClose} className="-mr-2">
                <X size={15} />
              </IconButton>
            </div>
            {CAMPAIGN_KINDS.map((grp) => (
              <div key={grp.group} className="flex flex-col">
                <span className="mt-3.5 mb-1.5 text-[12px] font-medium text-muted">{grp.group}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {grp.kinds.map((k) => (
                    <button
                      key={k.kind}
                      type="button"
                      disabled={condCount >= MAX_CONDS}
                      onClick={() => addCond(active, k.kind)}
                      className="press flex min-h-8 min-w-0 items-center gap-2 rounded-sm bg-card px-2.5 py-1.5 text-left text-[13px] font-medium text-ink shadow-outline transition-colors duration-[150ms] hover:bg-paper disabled:opacity-45"
                    >
                      <span className="shrink-0 text-muted">{KIND_ICON[k.kind]}</span>
                      <span className="min-w-0 break-words">{k.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </aside>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3.5">
          <span className="min-w-0 flex-1 text-[13px] break-words text-muted">{problem || count.error}</span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={use} disabled={!!problem}>
            Use this filter
          </Button>
        </div>
      </div>
    </>
  );
  return typeof document === "undefined" ? node : createPortal(node, document.body);
}

function Divider({ word }: { word: string }) {
  return (
    <div className="flex items-center gap-2 px-2">
      <span className="text-[12px] font-medium text-muted">{word}</span>
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

type Choices = ReturnType<typeof useChoices>;

function GroupBox({
  group,
  picked,
  removable,
  full,
  choices,
  onPick,
  onChange,
  onAdd,
}: {
  group: Group;
  picked: boolean;
  removable: boolean;
  full: boolean;
  choices: Choices;
  onPick: () => void;
  onChange: (g: Group | null) => void;
  onAdd: (k: CondKind) => void;
}) {
  const setCond = (ci: number, c: Cond | null) => onChange({ ...group, conds: replaceAt(group.conds, ci, c) });
  return (
    <section
      onPointerDownCapture={onPick}
      onFocusCapture={onPick}
      aria-label={group.exclude ? "Leave these out" : "Conditions"}
      className={`flex min-w-0 flex-col gap-1.5 rounded-[10px] bg-paper p-2 transition-shadow duration-[150ms] ${picked ? "shadow-[0_0_0_1px_var(--color-line-strong)]" : "shadow-rest"}`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Segmented<Group["match"]> value={group.match} options={MATCH} onChange={(match) => onChange({ ...group, match })} label="Match" size="sm" />
        <span className="flex-1" />
        {removable ? (
          <IconButton label="Remove group" onClick={() => onChange(null)}>
            <X size={14} />
          </IconButton>
        ) : null}
      </div>
      {group.conds.map((c, ci) => (
        <div key={ci} className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-md bg-card px-2 py-1.5 shadow-input">
          <span className="inline-flex h-[26px] shrink-0 items-center gap-1.5 rounded-sm bg-paper-deep px-2 text-[12.5px] font-medium text-ink">
            <span className="text-muted">{KIND_ICON[c.kind]}</span>
            {kindLabel(c.kind)}
          </span>
          <CondParts cond={c} choices={choices} onChange={(x) => setCond(ci, x)} />
          <span className="flex-1" />
          <IconButton label="Remove condition" onClick={() => setCond(ci, null)}>
            <X size={14} />
          </IconButton>
        </div>
      ))}
      <div className="flex flex-wrap">
        <Select<CondKind>
          value={"" as CondKind}
          options={KIND_OPTIONS}
          onChange={onAdd}
          placeholder="Add condition"
          plainPlaceholder
          down
          disabled={full}
          ariaLabel="Add condition"
          className="h-7 rounded-sm px-2 text-[12.5px] font-medium text-body hover:bg-hover hover:text-ink"
        />
      </div>
    </section>
  );
}
