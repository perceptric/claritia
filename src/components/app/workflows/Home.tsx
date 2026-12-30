"use client";

// Emails › Workflows (docs/email-workflows-plan.md): every workflow, one-time send and transactional email
// (docs/transactional-workflows.md) in one list. A rail of
// folders on the left (Workflows for all of them, each folder with its count and menu, New folder), tabs for All,
// Live, Scheduled, Paused and Drafts and a search over the table. Each row shows what starts it, its state, its
// emails, how many went and the share opened and clicked, and when it last changed; its menu opens, renames,
// duplicates, moves, tests, pauses, resumes or deletes it. Picking rows shows Publish,
// Move, Duplicate, Pause and Delete; the ones that couldn't be published stay picked, each with its reason. New workflow asks what starts it. A workflow opens in the editor at full width, a
// one-time send on its own page. Addresses: /emails/automations (all), /emails/automations/folder/<id> (one folder;
// "none" for no folder), /emails/automations/<id>.

import { useTemplateBrand } from "../emails/templates/brand";
import { TemplateGallery } from "../emails/templates/lazy";
import { useCallback, useState } from "react";
import type { Trigger } from "@/lib/workflows/types";
import { Bolt, Code, Cursor, Folder, FolderPlus, FormIcon, ListIcon, Plug, Plus, Send, Signpost } from "../../Icons";
import { AiMark } from "../Ai";
import { askConfirm, askText } from "../Dialogs";
import { Select } from "../Select";
import { MoreMenu } from "../StatCards";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, Checkbox, Empty, ErrorNote, invalidate, Loading, Page, postJson, Tabs, Td, Th, useQuery, type Tone, type ViewProps } from "../ui";
import { useToast } from "../useToast";
import { Wizard } from "../Wizard";
import { FlowPicture, NamePicture } from "../WizardPictures";
import { CAMPAIGN_LABEL, CAMPAIGN_TONE } from "../emails/Campaigns";
import { dayWords, ListBar, PickedBar, SearchBox } from "../emails/ListBar";
import { loadWorkflow } from "./data";
import { WorkflowEditor } from "./Editor";
import { inTab, itemsOf, LIST_TABS, loadList, loadStats, numbersOf, startsWords, TAB_LABEL, type FlowRow, type FolderRow, type Item, type ListData, type ListTab, type Stats } from "./listData";
import { flowOn, flowWord, setFlow } from "./formFlow";
import { createSend, createTx, NewWorkflowDialog } from "./NewWorkflow";
import { isUuid } from "@/lib/uuid";
import { errorText } from "@/lib/attempt";
import { limited } from "@/lib/limited";
import { dbError } from "@/lib/errors";

type Result = { error: { message: string } | null };
type IconT = (p: { size?: number; className?: string }) => React.ReactNode;

const NONE = "none";
/** The forms' own workflows (234): a group of their own, not a folder. */
const FORMS = "forms";
const ALL = "";
const FOLDER_PREFIX = "folder/";
const PER_MILLE = 1000;
const TENTHS = 10;
/** Workflows published at once: each one's emails are built on the server. */
const PUBLISH_AT_ONCE = 4;
const STATS_STALE_MS = 60_000;
const FLOW_STATUS: Record<string, [string, Tone]> = { live: ["Live", "green"], paused: ["Paused", "amber"], draft: ["Draft", "gray"] };
const TRIGGER_ICON: Record<Trigger["kind"], IconT> = { form: FormIcon, routed: Signpost, clicked: Cursor, list: ListIcon, product: Bolt, event: Code };
const n = (x: number) => x.toLocaleString("en-US");
const plural = (k: number, one: string, many: string) => `${n(k)} ${k === 1 ? one : many}`;
const rate = (part: number, whole: number) => `${Math.round((part / whole) * PER_MILLE) / TENTHS}%`;

/** A row's state: a workflow's Live, Paused or Draft, a one-time send's Sent, Scheduled and the rest. */
function statusOf(it: Item): [string, Tone] {
  if (it.kind === "send") return [CAMPAIGN_LABEL[it.status] ?? it.status, CAMPAIGN_TONE[it.status] ?? "gray"];
  if (it.form) return flowWord({ status: it.status as FlowRow["status"], formDraft: it.form.draft });
  if (it.tx?.sender_state === "no_sender") return ["No sender", "amber"];
  if (it.tx?.sender_state === "no_domain") return ["Domain not ready", "amber"];
  if (it.quiet && it.status === "live") return ["Events stopped", "amber"];
  return FLOW_STATUS[it.status] ?? FLOW_STATUS.draft!;
}

/** The forms' own workflows, the folders in order, then "No folder" when some rows have none, each with its count. */
function railOf(items: Item[], folders: FolderRow[]) {
  const ids = new Set(folders.map((f) => f.id));
  const out = [...folders].sort((a, b) => a.position - b.position).map((f) => ({ id: f.id, name: f.name, folder: f as FolderRow | null, count: items.filter((r) => r.folder === f.id).length }));
  const loose = items.filter((r) => !r.form && (!r.folder || !ids.has(r.folder))).length;
  const forms = items.filter((r) => r.form).length;
  const group = forms ? [{ id: FORMS, name: "Forms", folder: null, count: forms }] : [];
  return [...group, ...out, ...(loose ? [{ id: NONE, name: "No folder", folder: null, count: loose }] : [])];
}

export function WorkflowsHome(props: ViewProps & { describe?: (done: () => void, tx: boolean) => React.ReactNode }) {
  const { sb, ws, navigate } = props;
  const id = props.id ?? "";
  const data = useQuery(`workflows_home:${ws.id}`, () => loadList(sb, ws.id), { staleMs: 0 });
  const flows = data.data?.flows ?? null;
  const tx = data.data?.tx ?? [];
  const counted = [...(flows ?? []), ...tx].map((r) => r.id).join(",");
  // One open workflow shows none of the list's numbers.
  const stats = useQuery(counted && !isUuid(id) ? `workflows_stats:${ws.id}:${counted}` : null, () => loadStats(sb, ws.id, flows ?? [], tx), { staleMs: STATS_STALE_MS });

  // One workflow, at full width.
  if (isUuid(id)) {
    const row = data.data?.flows.find((r) => r.id === id);
    const folder = row?.folder_id ? data.data?.folders.find((f) => f.id === row.folder_id) : null;
    const back = () => (data.reload(), navigate("workflows", folder ? `${FOLDER_PREFIX}${folder.id}` : ALL));
    // From its form, or the forms list, it goes back there.
    const cameFrom = typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("from") ?? "");
    const home =
      cameFrom === "forms"
        ? { label: "Forms", go: () => navigate("forms") }
        : cameFrom === "form" && row?.form_id
          ? { label: "Form", go: () => navigate("forms", row.form_id!) }
          : row?.form_id
            ? { label: "Forms", go: () => (data.reload(), navigate("workflows", `${FOLDER_PREFIX}${FORMS}`)) }
            : { label: folder?.name ?? "Workflows", go: back };
    return <OpenWorkflow key={id} {...props} id={id} back={home} />;
  }
  if (!data.data)
    return (
      <Page title="Workflows">
        <ErrorNote message={data.error} onRetry={data.reload} />
        {data.error ? null : <Loading />}
      </Page>
    );
  return <WorkflowList {...props} data={data.data} stats={stats.data ?? undefined} reload={data.reload} at={id.startsWith(FOLDER_PREFIX) ? id.slice(FOLDER_PREFIX.length) : null} />;
}

type ListProps = ViewProps & { describe?: (done: () => void, tx: boolean) => React.ReactNode; data: ListData; stats: Stats | undefined; reload: () => void; at: string | null };

function WorkflowList({ sb, session, ws, navigate, describe, data, stats, reload, at }: ListProps) {
  const [dialog, setDialog] = useState<"new" | "describe" | "emails" | null>(null);
  // The email template the gallery opens on: the card that was picked.
  const [template, setTemplate] = useState<string | null>(null);
  // The new workflow is a transactional email.
  const [forTx, setForTx] = useState(false);
  const brand = useTemplateBrand(sb, ws.id, ws.name);
  const [moving, setMoving] = useState<Item[] | null>(null);
  const [tab, setTab] = useState<ListTab>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  // Publishing the picked drafts: how many are through, and the ones that couldn't go live.
  const [publishing, setPublishing] = useState<{ done: number; of: number } | null>(null);
  const [unpublished, setUnpublished] = useState<{ it: Item; text: string }[]>([]);
  const toast = useToast();
  const { folders } = data;
  const items = itemsOf(data);
  const known = new Set(folders.map((f) => f.id));
  const folderOf = (it: Item) => (it.form ? FORMS : it.folder && known.has(it.folder) ? it.folder : NONE);
  const folder = at ? (folders.find((f) => f.id === at) ?? null) : null;
  const folderId = folder?.id ?? null;

  const act = useCallback(
    async (fn: () => PromiseLike<Result | Result[]>) => {
      setError("");
      try {
        const out = await fn();
        const failed = (Array.isArray(out) ? out : [out]).find((r) => r.error);
        if (failed?.error) setError(errorText(dbError(failed.error)));
      } catch (e) {
        setError(errorText(e));
      }
      setPicked(new Set());
      invalidate(`tx_emails:${ws.id}`);
      reload();
    },
    [reload, ws.id],
  );

  const openItem = (it: Item) => (it.kind === "send" ? navigate("emails", `campaigns/${it.id}`) : it.kind === "email" ? navigate("emails", `transactional/${it.id}`) : navigate("workflows", it.id));
  /** A transactional email's name and ID, or taking it away. */
  const txUpdate = (it: Item, v: { name?: string; slug?: string; archive?: boolean }) =>
    sb.rpc("transactional_update", { p_ws: ws.id, p_id: it.id, p_name: v.name ?? it.name, p_slug: v.slug ?? null, p_archive: v.archive ?? false });
  const rpcFor = {
    rename: (it: Item, name: string) => (it.kind === "email" ? txUpdate(it, { name }) : it.kind === "send" ? sb.rpc("email_rename", { p_ws: ws.id, p_id: it.id, p_name: name }) : sb.rpc("workflow_rename", { p_id: it.id, p_name: name })),
    duplicate: (it: Item) => (it.kind === "send" ? sb.rpc("email_duplicate", { p_ws: ws.id, p_id: it.id }) : sb.rpc("workflow_duplicate", { p_id: it.id })),
    move: (it: Item, to: string | null) => (it.kind !== "workflow" ? sb.rpc("email_set_folder", { p_ws: ws.id, p_id: it.id, p_folder: to }) : sb.rpc("workflow_set_folder", { p_ws: ws.id, p_id: it.id, p_folder: to })),
    pause: (it: Item, pause: boolean) =>
      it.kind === "send" ? sb.rpc("email_campaign_pause", { p_ws: ws.id, p_email: it.id, p_pause: pause }) : sb.rpc("workflow_set_status", { p_id: it.id, p_status: pause ? "paused" : "live" }),
    remove: (it: Item) => (it.kind === "email" ? txUpdate(it, { archive: true }) : it.kind === "send" ? sb.rpc("email_draft_delete", { p_ws: ws.id, p_id: it.id }) : sb.rpc("workflow_delete", { p_id: it.id })),
  };
  const can = {
    // A form's own workflow goes live with its form.
    publish: (it: Item) => it.kind === "workflow" && !it.form && it.status === "draft",
    // A form's own workflow lives with its form: it's named, copied and deleted there.
    duplicate: (it: Item) => it.kind !== "email" && !it.form,
    move: (it: Item) => !it.form,
    pause: (it: Item) => (it.kind === "send" ? ["scheduled", "sending", "testing"].includes(it.status) : it.kind === "workflow" && (it.status === "live" || (!!it.form?.draft && it.status === "draft"))),
    resume: (it: Item) => it.status === "paused",
    remove: (it: Item) => !it.form && (it.kind !== "send" || it.status === "draft"),
  };

  const rename = async (it: Item) => {
    const name = (await askText("Rename", { initial: it.name, ok: "Save" }))?.trim();
    if (name && name !== it.name) await act(() => rpcFor.rename(it, name));
  };
  const changeId = async (it: Item) => {
    const slug = (await askText("Change the ID", { initial: it.tx?.slug, ok: "Save", body: "API calls that use the old ID will fail." }))?.trim();
    if (slug && slug !== it.tx?.slug) await act(() => txUpdate(it, { slug }));
  };
  const pause = async (list: Item[], on: boolean) => {
    const one = list.length === 1 ? list[0]! : null;
    const title = one ? `Pause ${one.name}` : `Pause ${plural(list.length, "item", "items")}`;
    if (on && !(await askConfirm(title, { body: "Enrolled contacts hold their position until you resume.", ok: "Pause" }))) return;
    await act(() => Promise.all(list.map((it) => rpcFor.pause(it, on))));
  };
  const publish = async (list: Item[]) => {
    const one = list.length === 1 ? list[0]! : null;
    if (!(await askConfirm(one ? `Publish ${one.name}` : `Publish ${plural(list.length, "workflow", "workflows")}`, { body: "Each sends real emails the next time it's triggered.", ok: "Publish" }))) return;
    setError("");
    setUnpublished([]);
    setPublishing({ done: 0, of: list.length });
    const failed: { it: Item; text: string }[] = [];
    await limited(
      list.map((it) => async () => {
        try {
          await postJson(session, "/api/workflows/publish", { workflowId: it.id });
        } catch (e) {
          failed.push({ it, text: errorText(e) });
        }
        setPublishing((p) => p && { ...p, done: p.done + 1 });
      }),
      PUBLISH_AT_ONCE,
    );
    setPublishing(null);
    setUnpublished(failed);
    setPicked(new Set(failed.map((f) => f.it.key)));
    if (failed.length < list.length) toast.show(`${plural(list.length - failed.length, "workflow", "workflows")} published`);
    reload();
  };
  const remove = async (list: Item[]) => {
    const one = list.length === 1 ? list[0]! : null;
    const title = one ? `Delete ${one.name}` : `Delete ${plural(list.length, "item", "items")}`;
    // An app may still be calling these: say so before they go.
    const called = list.some((it) => it.transactional && it.status === "live");
    if (!(await askConfirm(title, { body: called ? "API calls that send this email will fail." : "Its run history is also deleted.", ok: "Delete", danger: true }))) return;
    await act(() => Promise.all(list.map(rpcFor.remove)));
  };
  const cancel = async (it: Item) => {
    if (!(await askConfirm(`Cancel ${it.name}`, { body: "The email returns to draft and won't be sent.", ok: "Cancel sending", danger: true }))) return;
    await act(() => sb.rpc("email_campaign_cancel", { p_ws: ws.id, p_email: it.id }));
  };
  const sendTest = async (it: Item) => {
    setError("");
    try {
      const row = await sb.from("emails").select("subject, doc").eq("id", it.id).eq("workspace_id", ws.id).maybeSingle();
      if (row.error) throw dbError(row.error);
      const email = row.data as { subject: string; doc: unknown } | null;
      await postJson(session, "/api/email/test", { workspaceId: ws.id, subject: email?.subject ?? "", doc: email?.doc });
      toast.show("Test sent");
    } catch (e) {
      setError(errorText(e));
    }
  };
  /** A form's workflow on or off. */
  const turn = (it: Item, on: boolean) =>
    act(async () => {
      await setFlow({ sb, session, id: it.id, on, formDraft: !!it.form?.draft, stale: !it.form?.ran });
      return { error: null };
    });
  const flowMenu = (it: Item, form: NonNullable<Item["form"]>) => [
    { label: "Open", run: () => openItem(it) },
    { label: "Open the form", run: () => navigate("forms", form.id) },
    flowOn({ status: it.status as FlowRow["status"], formDraft: form.draft }) ? { label: "Turn off", run: () => void turn(it, false) } : { label: "Turn on", run: () => void turn(it, true) },
  ];
  const itemMenu = (it: Item) => [
    { label: "Open", run: () => openItem(it) },
    { label: "Rename", run: () => void rename(it) },
    it.tx ? { label: "Change ID", run: () => void changeId(it) } : null,
    can.duplicate(it) ? { label: "Duplicate", run: () => void act(() => rpcFor.duplicate(it)) } : null,
    { label: "Move to folder", run: () => setMoving([it]) },
    it.kind === "send" ? { label: "Send a test", run: () => void sendTest(it) } : null,
    can.pause(it) ? { label: "Pause", run: () => void pause([it], true) } : null,
    can.resume(it) ? { label: "Resume", run: () => void pause([it], false) } : null,
    it.kind === "send" && ["scheduled", "sending", "testing", "paused"].includes(it.status) ? { label: "Cancel sending", danger: true, run: () => void cancel(it) } : null,
    can.remove(it) ? { label: "Delete", danger: true, run: () => void remove([it]) } : null,
  ];

  const newFolder = async () => {
    const name = (await askText("Folder name", { placeholder: "Onboarding", ok: "Create" }))?.trim();
    if (name) await act(() => sb.rpc("workflow_folder_save", { p_ws: ws.id, p_id: null, p_name: name }));
  };
  const renameFolder = async (f: FolderRow) => {
    const name = (await askText("Rename folder", { initial: f.name, ok: "Save" }))?.trim();
    if (name && name !== f.name) await act(() => sb.rpc("workflow_folder_save", { p_ws: ws.id, p_id: f.id, p_name: name }));
  };
  const deleteFolder = async (f: FolderRow) => {
    const body = items.some((r) => r.folder === f.id) ? "The folder is deleted. Its contents are kept." : undefined;
    if (!(await askConfirm(`Delete ${f.name}`, { body, ok: "Delete", danger: true }))) return;
    await act(() => sb.rpc("workflow_folder_delete", { p_ws: ws.id, p_id: f.id }));
    if (at) navigate("workflows");
  };
  const folderMenu = (f: FolderRow, i: number) => [
    { label: "Rename", run: () => void renameFolder(f) },
    i > 0 ? { label: "Move up", run: () => void act(() => sb.rpc("workflow_folder_move", { p_ws: ws.id, p_id: f.id, p_by: -1 })) } : null,
    i < folders.length - 1 ? { label: "Move down", run: () => void act(() => sb.rpc("workflow_folder_move", { p_ws: ws.id, p_id: f.id, p_by: 1 })) } : null,
    { label: "Delete", danger: true, run: () => void deleteFolder(f) },
  ];

  const newButton = (
    <Button onClick={() => setDialog("new")}>
      <Plus size={14} /> New workflow
    </Button>
  );
  const connectButton = (
    <Button variant="ghost" icon={<Plug size={14} />} onClick={() => navigate("workflows", "connect")}>
      Connect your app
    </Button>
  );
  const dialogs = (
    <>
      {toast.node}
      {dialog === "new" ? (
        <NewWorkflowDialog
          sb={sb}
          ws={ws.id}
          folder={folderId}
          onClose={() => setDialog(null)}
          open={(to) => navigate(to.route, to.id)}
          onDescribe={describe ? (tx) => (setForTx(tx), setDialog("describe")) : undefined}
          onTemplates={() => navigate("workflows", "new", folderId ? `folder=${folderId}` : undefined)}
          brand={brand}
          onEmail={(t, tx) => (setTemplate(t), setForTx(tx), setDialog("emails"))}
        />
      ) : null}
      {dialog === "emails" ? (
        <TemplateGallery
          session={session}
          ws={ws.id}
          brand={brand}
          start={template}
          onMade={async (e) => {
            const to = await (forTx ? createTx : createSend)(sb, ws.id, folderId, e);
            navigate(to.route, to.id);
          }}
          onBack={() => setDialog("new")}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "describe" && describe ? (
        <Wizard name="New workflow" title={forTx ? "Describe the email" : "Describe a workflow"} stage={<FlowPicture start={{ icon: <Bolt size={18} />, label: null }} />} onBack={() => setDialog("new")} onClose={() => setDialog(null)}>
          {describe(() => setDialog(null), forTx)}
        </Wizard>
      ) : null}
      {moving ? <MoveDialog folders={folders} onClose={() => setMoving(null)} onMove={(to) => (setMoving(null), void act(() => Promise.all(moving.map((it) => rpcFor.move(it, to)))))} /> : null}
    </>
  );

  if (!items.length && !at)
    return (
      <Page title="Workflows">
        {dialogs}
        <ToolIntro
          drawing="workflow"
          title="Create your first workflow"
          lead="Send one-time emails, or automate them when a contact submits a form, joins a list or triggers an event."
          action={
            <>
              {newButton}
              {connectButton}
              {describe ? (
                <Button variant="ghost" onClick={() => (setForTx(false), setDialog("describe"))}>
                  <AiMark size={13} /> Describe a workflow
                </Button>
              ) : null}
            </>
          }
        />
      </Page>
    );

  const scope = at ? items.filter((it) => folderOf(it) === at) : items;
  const term = q.trim().toLowerCase();
  const fits = (it: Item) => !term || it.name.toLowerCase().includes(term) || startsWords(it).toLowerCase().includes(term) || (it.transactional && "transactional".includes(term)) || !!it.tx?.slug.includes(term);
  const shown = scope.filter((it) => inTab(tab, it.status) && fits(it));
  const pickedItems = items.filter((it) => picked.has(it.key));
  const allPicked = shown.length > 0 && shown.every((it) => picked.has(it.key));
  const toggle = (key: string) =>
    setPicked((s) => {
      const x = new Set(s);
      if (x.has(key)) x.delete(key);
      else x.add(key);
      return x;
    });
  const rail = railOf(items, folders);
  const go = (to: string) => (setPicked(new Set()), navigate("workflows", to ? `${FOLDER_PREFIX}${to}` : ALL));

  const row = (it: Item) => {
    const nums = numbersOf(it, stats);
    const [label, tone] = statusOf(it);
    const Icon = it.trigger ? TRIGGER_ICON[it.trigger.kind] : it.tx ? Code : Send;
    return (
      <tr key={it.key} data-item={it.key} className="cursor-pointer hover:[&>td]:bg-paper" onClick={() => openItem(it)}>
        <Td>
          <span onClick={(e) => e.stopPropagation()} className="flex">
            <Checkbox on={picked.has(it.key)} label={`Select ${it.name}`} onChange={() => toggle(it.key)} />
          </span>
        </Td>
        <Td className="py-2 whitespace-normal">
          <span className={`flex min-w-[160px] flex-wrap items-center gap-x-2 gap-y-0.5`}>
            <a
              href={it.kind === "send" ? `/emails/campaigns/${it.id}` : it.kind === "email" ? `/emails/transactional/${it.id}` : `/emails/automations/${it.id}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openItem(it);
              }}
              className="rounded-sm font-medium break-words text-ink focus-visible:shadow-focus"
            >
              {it.name}
            </a>
            {it.transactional ? <Badge>Transactional</Badge> : null}
          </span>
          {it.tx ? <code className="block font-mono text-[12px] text-muted [overflow-wrap:anywhere]">{it.tx.slug}</code> : null}
        </Td>
        <Td className="whitespace-normal text-muted">
          <span className="flex min-w-[160px] items-center gap-2">
            <Icon size={14} className="shrink-0 text-faint" />
            <span className="break-words">{startsWords(it)}</span>
          </span>
        </Td>
        <Td>
          <Badge tone={tone} dot>
            {label}
          </Badge>
        </Td>
        <Td className="text-right text-muted tabular-nums">{it.emails ? n(it.emails) : null}</Td>
        <Td className="text-right tabular-nums">{nums && it.status !== "draft" ? n(nums.sent) : null}</Td>
        <Td className="text-right tabular-nums">{nums?.sent ? rate(nums.opened, nums.sent) : null}</Td>
        <Td className="text-right tabular-nums">{nums?.sent ? rate(nums.clicked, nums.sent) : null}</Td>
        <Td className="text-muted">{it.changed ? dayWords(it.changed) : null}</Td>
        <Td className="pr-3 text-right">
          <span onClick={(e) => e.stopPropagation()} className="inline-flex">
            <MoreMenu small label={`${it.name} options`} items={it.form ? flowMenu(it, it.form) : itemMenu(it)} />
          </span>
        </Td>
      </tr>
    );
  };

  const table = (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] border-collapse">
        <thead>
          <tr>
            <Th className="w-10">
              <Checkbox on={allPicked} label="Select all rows" onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map((it) => it.key)))} />
            </Th>
            <Th>Workflow</Th>
            <Th>Trigger</Th>
            <Th>Status</Th>
            <Th className="text-right">Emails</Th>
            <Th className="text-right">Sent</Th>
            <Th className="text-right">Opened</Th>
            <Th className="text-right">Clicked</Th>
            <Th>Changed</Th>
            <Th className="w-12">
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>{shown.map((it) => row(it))}</tbody>
      </table>
    </div>
  );
  const noMatch = (
    <Empty
      drawing="nomatch"
      title="No matches"
      action={
        <Button variant="ghost" onClick={() => (setQ(""), setTab("all"))}>
          Clear filters
        </Button>
      }
    >
      {term ? `No results for “${q.trim()}”.` : "No items yet."}
    </Empty>
  );
  const railButton = (key: string, name: string, count: number, menu: React.ReactNode, icon: React.ReactNode) => {
    const on = (at ?? ALL) === key;
    return (
      <div key={key || "all"} className={`group flex min-h-8 items-center gap-1 rounded-sm pr-1 ${on ? "bg-hover" : "hover:bg-hover"}`}>
        <button type="button" data-rail={key || "all"} aria-current={on ? "page" : undefined} onClick={() => go(key)} className={`flex min-w-0 flex-1 items-center gap-2 rounded-sm py-1.5 pl-2.5 text-left text-[13px] focus-visible:shadow-focus ${on ? "font-medium text-ink" : "text-muted group-hover:text-ink"}`}>
          {icon}
          <span className="min-w-0 flex-1 break-words">{name}</span>
          <span className="text-[12px] text-faint tabular-nums">{n(count)}</span>
        </button>
        {menu ? <span className="inline-flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">{menu}</span> : <span className="w-6" />}
      </div>
    );
  };
  const folderIcon = <Folder size={14} className="shrink-0 text-faint" />;

  return (
    <Page
      title={at === FORMS ? "Forms" : at ? (folder?.name ?? "No folder") : "Workflows"}
      count={n(scope.length)}
      flush
      actions={
        <>
          {items.some((it) => it.transactional) ? (
            <Button variant="ghost" onClick={() => navigate("emails", "transactional/logs")}>
              Logs
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => navigate("workflows", "new", folderId ? `folder=${folderId}` : undefined)}>
            Templates
          </Button>
          {connectButton}
          {newButton}
        </>
      }
    >
      {dialogs}
      <div className="flex min-h-full flex-col md:flex-row">
        <nav aria-label="Folders" className="hidden w-56 shrink-0 flex-col gap-0.5 border-r border-line px-2 py-3 md:flex">
          {railButton(ALL, "Workflows", items.length, null, <Folder size={14} className="shrink-0 text-faint" />)}
          <span className="h-2" />
          {rail.map((g) => railButton(g.id, g.name, g.count, g.folder ? <MoreMenu small label={`${g.name} folder`} items={folderMenu(g.folder, folders.findIndex((f) => f.id === g.id))} /> : null, g.id === FORMS ? <FormIcon size={14} className="shrink-0 text-faint" /> : folderIcon))}
          <button type="button" onClick={() => void newFolder()} className="press mt-1 flex min-h-8 items-center gap-2 rounded-sm px-2.5 text-left text-[13px] text-muted hover:bg-hover hover:text-ink focus-visible:shadow-focus">
            <FolderPlus size={14} className="shrink-0" /> New folder
          </button>
        </nav>
        <div className="min-w-0 flex-1">
          {pickedItems.length ? (
            <PickedBar count={pickedItems.length} onClear={() => setPicked(new Set())}>
              {publishing || pickedItems.some(can.publish) ? (
                <Button size="sm" busy={!!publishing} onClick={() => void publish(pickedItems.filter(can.publish))}>
                  {publishing ? `Publishing ${n(publishing.done)} of ${n(publishing.of)}` : "Publish"}
                </Button>
              ) : null}
              {pickedItems.some(can.move) ? (
                <Button size="sm" variant="ghost" onClick={() => setMoving(pickedItems.filter(can.move))}>
                  Move
                </Button>
              ) : null}
              {pickedItems.some(can.duplicate) ? (
                <Button size="sm" variant="ghost" onClick={() => void act(() => Promise.all(pickedItems.filter(can.duplicate).map(rpcFor.duplicate)))}>
                  Duplicate
                </Button>
              ) : null}
              {pickedItems.some(can.pause) ? (
                <Button size="sm" variant="ghost" onClick={() => void pause(pickedItems.filter(can.pause), true)}>
                  Pause
                </Button>
              ) : null}
              {pickedItems.some(can.remove) ? (
                <Button size="sm" variant="ghost" onClick={() => void remove(pickedItems.filter(can.remove))}>
                  Delete
                </Button>
              ) : null}
            </PickedBar>
          ) : (
            <ListBar>
              <span className="md:hidden">
                <Select<string>
                  ariaLabel="Folder"
                  value={at ?? ALL}
                  onChange={go}
                  options={[{ value: ALL, label: "Workflows" }, ...rail.map((g) => ({ value: g.id, label: g.name }))]}
                  menuWidth={220}
                  className="h-7 rounded-sm bg-card px-3 text-[13px] font-medium text-ink shadow-chip"
                />
              </span>
              <Tabs<ListTab> inline value={tab} onChange={(t) => (setTab(t), setPicked(new Set()))} tabs={LIST_TABS.map((t) => ({ value: t, label: TAB_LABEL[t], count: scope.filter((it) => inTab(t, it.status)).length }))} />
              <span className="flex-1" />
              <SearchBox value={q} onChange={setQ} placeholder="Search workflows" />
            </ListBar>
          )}
          {error ? <ErrorNote message={error} onClose={() => setError("")} className="mx-4 mt-3" /> : null}
          {unpublished.length ? (
            <div role="alert" className="mx-4 my-3 flex min-w-0 flex-col gap-2 rounded-lg bg-rose-wash px-3 py-2 text-[13px] text-ink">
              <div className="flex items-center justify-between gap-2 font-medium">
                {plural(unpublished.length, "workflow wasn't", "workflows weren't")} published
                <Button size="sm" variant="plain" onClick={() => setUnpublished([])}>
                  Close
                </Button>
              </div>
              <ul className="m-0 flex max-h-60 list-none flex-col gap-1 overflow-y-auto p-0">
                {unpublished.map(({ it, text }) => (
                  <li key={it.key} className="[overflow-wrap:anywhere]">
                    <button type="button" onClick={() => openItem(it)} className="press rounded-sm font-medium underline underline-offset-2 focus-visible:shadow-focus">
                      {it.name}
                    </button>
                    : {text}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {shown.length ? table : noMatch}
        </div>
      </div>
    </Page>
  );
}

/** Move to folder: each folder, and No folder. */
function MoveDialog({ folders, onClose, onMove }: { folders: FolderRow[]; onClose: () => void; onMove: (to: string | null) => void }) {
  const choices = [...folders.map((f) => ({ id: f.id as string | null, name: f.name })), { id: null, name: "No folder" }];
  return (
    <Wizard title="Move to folder" stage={<NamePicture icon={<Folder size={20} />} />} onClose={onClose}>
      <div className="flex flex-col gap-2">
        {choices.map((c) => (
          <button key={c.id ?? NONE} type="button" data-move={c.id ?? NONE} onClick={() => onMove(c.id)} className="press flex min-h-12 items-center gap-3 rounded-xl bg-card px-4 text-left text-[14px] font-medium text-ink shadow-rest hover:shadow-hover focus-visible:shadow-focus">
            <Folder size={14} className="shrink-0 text-faint" />
            <span className="min-w-0 break-words">{c.name}</span>
          </button>
        ))}
      </div>
    </Wizard>
  );
}

function OpenWorkflow({ sb, session, ws, role, navigate, id, back }: ViewProps & { id: string; back: { label: string; go: () => void } }) {
  const res = useQuery(`workflow:${ws.id}:${id}`, () => loadWorkflow(sb, ws.id, id), { staleMs: 0 });
  const { reload, set } = res;
  if (!res.data)
    return (
      <Page title="Workflow" back={{ label: back.label, onClick: back.go }}>
        <ErrorNote message={res.error} onRetry={reload} />
        {res.error ? null : <Loading />}
      </Page>
    );
  return <WorkflowEditor patch={set} sb={sb} session={session} ws={ws} role={role} navigate={navigate} data={res.data} reload={async () => reload()} home={back} />;
}
