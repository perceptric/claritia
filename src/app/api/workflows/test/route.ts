import { bodyOf } from "@/lib/body";
import { buildForSend } from "@/lib/emails/server";
import { fromDb } from "@/lib/emails/transactional";
import { LIMITS, validAddress } from "@/lib/emails/txInput";
import { bad, fail } from "@/lib/http";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { readEmailDoc } from "@/lib/design/email/doc";
import { neededData } from "@/lib/workflows/merge";

// Send test for a transactional workflow's email, as it is in the editor (docs/transactional-workflows.md): POST
// { workflowId, subject, preheader, doc, hide, to: [up to 5 addresses], data }. It goes through the same sender as the
// real ones, marked test: it counts toward no limit and starts no workflow.

const DETAIL = /^[A-Za-z0-9_]{1,60}$/;
const DETAIL_MAX = 500;
/** What workflow_email_test raises for the person to read. */
const PLAIN = /^(Send a test to 1 to 5 addresses|Too many tests this hour\. Try again later|Check the to address)/;

/** The details typed in the editor: named as an event's properties are, words only. */
const detailsIn = (raw: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {}).flatMap(([k, v]) => (DETAIL.test(k) && typeof v === "string" ? [[k, v.slice(0, DETAIL_MAX)]] : [])));

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as Record<string, unknown>;
  const id = typeof b.workflowId === "string" && isUuid(b.workflowId) ? b.workflowId : "";
  // Read through the person's own client: no row means not their workspace.
  const { data: w } = await auth.sb.from("workflows").select("id, name, workspace_id").eq("id", id).maybeSingle();
  if (!w) return bad("Workflow not found.", 404);
  const ws = w.workspace_id as string;
  const to = (Array.isArray(b.to) ? b.to : []).map((x) => (typeof x === "string" ? x.trim().toLowerCase() : "")).filter(Boolean);
  if (!to.length) return bad("Add an address.");
  if (to.length > LIMITS.copies) return bad(`Up to ${LIMITS.copies} addresses.`);
  const wrong = to.find((x) => !validAddress(x));
  if (wrong) return bad(`Check ${wrong}.`);
  const data = detailsIn(b.data);
  const subject = typeof b.subject === "string" ? b.subject.trim().slice(0, 200) : "";
  if (!subject) return bad("Write a subject first.");
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const doc = readEmailDoc(b.doc, { allowHtml: (await roleIn(auth, ws)) === "owner" });
  const built = await buildForSend(db, ws, doc, { subject });
  if ("error" in built) return bad(built.error);
  const preheader = built.preheader || (typeof b.preheader === "string" ? b.preheader.slice(0, 200) : "");
  const missing = neededData(subject, preheader, built.html, built.text).filter((k) => !data[k]);
  if (missing.length) return bad(`Fill in ${missing.join(", ")}.`);
  const values = { name: w.name, subject, preheader, html: built.html, text: built.text, links: built.links, hide: b.hide !== false };
  const { data: sent, error } = await db.rpc("workflow_email_test", { p_ws: ws, p_user: auth.user.id, p_values: values, p_to: [...new Set(to)], p_data: data });
  if (!error) return Response.json({ sent });
  const plain = PLAIN.exec(error.message);
  if (plain) return bad(`${plain[1]}.`);
  const e = fromDb(error.message);
  return fail(e, e.status);
}
