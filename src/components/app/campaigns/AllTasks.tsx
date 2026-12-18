"use client";

// Every task across every campaign (docs/campaigns-notion-plan.md N3): My tasks, Due this week, Tia's tasks and All
// tasks to start with, as saved views the team can change or add to. A task opens over the page.

import { useState } from "react";
import { loadTasks, loadTeam, loadViews, tasksKey, teamKey, viewsKey } from "@/lib/campaigns/client";
import type { TaskRow } from "@/lib/campaigns/shape";
import { ListIcon } from "../../Icons";
import { DbView } from "../db/DbView";
import { ErrorNote, errorText, Loading, Page, useQuery, type ViewProps } from "../ui";
import { TaskPeek } from "./TaskPeek";
import { taskActions, taskColumns } from "./tasks";
import { useViewConfig, ViewTabs } from "./ViewTabs";

export function AllTasks(props: ViewProps & { view: string }) {
  const { sb, ws, session, navigate } = props;
  const me = session.user.id;
  const q = useQuery(tasksKey(ws.id), () => loadTasks(sb, ws.id));
  const team = useQuery(teamKey(ws.id), () => loadTeam(sb, ws.id));
  const views = useQuery(viewsKey(ws.id, "tasks"), () => loadViews(sb, ws.id, "tasks"));
  const [openTask, setOpenTask] = useState("");
  const view = views.data?.find((v) => v.id === props.view) ?? views.data?.[0];
  const [config, setConfig] = useViewConfig(sb, view);
  const actions = taskActions({ sb, session, ws: ws.id, q });
  const back = { label: "Campaigns", onClick: () => navigate("campaigns") };
  if (q.error || views.error) return <Page title="All tasks" trail={[back]}><ErrorNote message={errorText(q.error || views.error)} onRetry={() => { q.reload(); views.reload(); }} /></Page>;
  if (!q.data || !views.data || !view) return <Page title="All tasks" trail={[back]}><Loading /></Page>;
  const rows = q.data;
  const columns = taskColumns({ team: team.data ?? [], set: actions.set, campaign: true, openCampaign: (r) => navigate("campaigns", r.plan_id) });
  const task = rows.find((t) => t.id === openTask);
  return (
    <Page title="All tasks" icon={<ListIcon size={16} />} trail={[back]}>
      <div className="flex min-w-0 flex-col gap-3 pb-16">
        <ViewTabs sb={sb} ws={ws.id} scope="tasks" views={views.data} current={view.id} onPick={(id) => navigate("campaigns", `tasks/${id}`)} />
        <DbView<TaskRow>
          rows={rows.filter((r) => r.parent_id === null)}
          columns={columns}
          kind={view.kind}
          config={config}
          onConfig={setConfig}
          onOpen={(r) => setOpenTask(r.id)}
          onMove={(r, to) => actions.move(r, to, config.group)}
          dateKey="due"
          me={me}
          empty="No tasks here."
        />
      </div>
      {task ? (
        <TaskPeek
          sb={sb}
          session={session}
          ws={ws.id}
          me={me}
          team={team.data ?? []}
          task={task}
          siblings={rows.filter((r) => r.plan_id === task.plan_id)}
          pieces={[]}
          actions={actions}
          onClose={() => {
            setOpenTask("");
            q.reload();
          }}
          onOpenTask={setOpenTask}
        />
      ) : null}
    </Page>
  );
}
