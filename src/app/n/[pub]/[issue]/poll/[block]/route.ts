import { serviceClient } from "@/lib/serviceClient";
import { linkBase } from "@/lib/email/render";
import { issueKey } from "@/lib/newsletters/paths";
import { pollResults } from "@/lib/newsletters/postWeb";
import { pollResultsHtml } from "@/lib/newsletters/webBlocks";
import { currentReader, formSession, notice, readForm, seeOther, NOT_FOUND } from "@/lib/newsletters/readerRoutes";

// A Poll block's results (docs/v4-kb.md): the thank-you page a click in the email opens (the /r link records the
// answer first), and the form a signed-in reader votes with on the post's page. Back to the post after a vote.

const OK = 200;
// A block id as the doc saves it: "ab12cd34" matches; "../x" doesn't. https://regex101.com/?regex=%5E%5Ba-z0-9%5D%7B1%2C24%7D%24&testString=ab12cd34
const BLOCK = /^[a-z0-9]{1,24}$/;
const MAX_ANSWER = 4;

type Found = { id: string; subject: string } | null;
type Params = { params: Promise<{ pub: string; issue: string; block: string }> };

async function findPost(pub: string, issue: string) {
  const key = issueKey(issue);
  const db = serviceClient();
  if (!key || !db) return null;
  const { data } = await db.rpc("post_find", { p_slug: pub, p_issue: key });
  const post = data as Found;
  return post?.id ? { db, key, post } : null;
}

export async function GET(request: Request, { params }: Params) {
  const { pub, issue, block } = await params;
  const found = BLOCK.test(block) ? await findPost(pub, issue) : null;
  if (!found) return notice(NOT_FOUND, "Not found", "This poll isn't here.");
  const signed = await currentReader(found.db, pub, request);
  const r = await pollResults(found.db, found.post.id, block, signed?.reader.contact_id ?? null);
  if (!r) return notice(NOT_FOUND, "Not found", "This poll isn't here.");
  const thanks = typeof r.mine === "number" ? "Thanks for voting." : "Here's how readers voted.";
  const back = `<p class="lead"><a href="${linkBase()}/n/${pub}/${issue}">Read the post</a></p>`;
  return notice(OK, thanks, found.post.subject, `${pollResultsHtml("", r)}${back}`);
}

export async function POST(request: Request, { params }: Params) {
  const { pub, issue, block } = await params;
  const back = `${linkBase()}/n/${pub}/${issue}`;
  const found = BLOCK.test(block) ? await findPost(pub, issue) : null;
  if (!found) return notice(NOT_FOUND, "Not found", "This poll isn't here.");
  const form = await readForm(request);
  const session = formSession(request, form);
  if (!session) return seeOther(`${back}#like`);
  const answer = Number(form.get("a"));
  if (!Number.isInteger(answer) || answer < 0 || answer > MAX_ANSWER) return seeOther(`${back}#b-${block}`);
  await found.db.rpc("post_poll_vote_reader", { p_slug: pub, p_issue: found.key, p_session: session, p_block: block, p_answer: answer });
  return seeOther(`${back}#b-${block}`);
}
