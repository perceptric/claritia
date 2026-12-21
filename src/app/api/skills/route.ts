// Tia's skills for the app (docs/tia-skills-plan.md Part 8): GET lists every skill the person can see, without their
// files, each marked usable when it's ready and its app is connected; GET with key gives one skill with its files.
// Claritia's own skills live in code (src/lib/agent/skills); a team's own skills come with 230.

import { isMember } from "@/lib/contacts/server";
import { metaOf, usable } from "@/lib/agent/skills/format";
import { SYSTEM_META, systemSkill } from "@/lib/agent/skills/system";
import { suiteConnected, type SuiteApp } from "@/lib/agent/suite";
import { bad } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const params = new URL(request.url).searchParams;
  const ws = params.get("workspaceId") ?? "";
  if (!isUuid(ws) || !(await isMember(auth, ws)))
    return bad("Workspace not found.", 404);
  const db = serviceClient();
  const connected = db
    ? await suiteConnected(db, ws).catch(() => [] as SuiteApp[])
    : [];
  const key = params.get("key");
  if (key) {
    const s = systemSkill(key);
    if (!s) return bad("Skill not found.", 404);
    return Response.json(
      { skill: { ...metaOf(s), files: s.files, usable: usable(s, connected) } },
      noStore,
    );
  }
  return Response.json(
    {
      skills: SYSTEM_META.map((s) => ({ ...s, usable: usable(s, connected) })),
      connected,
    },
    noStore,
  );
}
