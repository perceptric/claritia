// The relay service: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) and RELAY_SECRET (the same value
// the runner has). Checks API keys and records tunnels through the database's REST API. Live editing on the email canvas
// (/collab, collab.mjs) asks the sign-in service who a token belongs to, once a connection, and checks membership with
// is_member as that person; SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY) is the key it sends, when set.
// Emails over SMTP (smtp.mjs) on SMTP_PORT (default 2525), handed to the API at CLARITIA_API_URL (default APP_URL, then
// https://app.tryclaritia.com).

import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { createCollab } from "./collab.mjs";
import { createRelay } from "./relay.mjs";
import { createSmtp } from "./smtp.mjs";

const env = (k) => process.env[k]?.trim() ?? "";
const url = env("SUPABASE_URL").replace(/\/+$/, "");
const key = env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
const secret = env("RELAY_SECRET");
const missing = [!url && "SUPABASE_URL", !key && "SUPABASE_SERVICE_ROLE_KEY", secret.length < 32 && "RELAY_SECRET (32+ characters)"].filter(Boolean);
if (missing.length) {
  // Wait, answering 503, until the secrets are set, so a first deploy doesn't fail.
  console.error(`Waiting: add ${missing.join(", ")} to the relay's secrets.`);
  createServer((_req, res) => res.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ ok: false, missing }))).listen(
    Number(process.env.PORT || 8080),
  );
} else {
  start();
}

function start() {
  const rest = async (path, init = {}) => {
    const res = await fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers ?? {}) },
    });
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  };
  const log = (...a) => console.log(new Date().toISOString(), ...a);
  const publicKey = env("SUPABASE_PUBLISHABLE_KEY") || env("SUPABASE_ANON_KEY") || key;
  const asUser = (token) => ({ apikey: publicKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
  const expOf = (token) => {
    try {
      return Number(JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")).exp) || null;
    } catch {
      return null;
    }
  };
  const isKey = (k) => /^clr_[A-Za-z0-9_-]{40}$/.test(k);
  const hashOf = (k) => createHash("sha256").update(k).digest("hex");
  const collab = createCollab({
    log,
    verify: async (token) => {
      const res = await fetch(`${url}/auth/v1/user`, { headers: asUser(token), signal: AbortSignal.timeout(8000) });
      if (!res.ok) return null;
      const u = await res.json();
      if (!u?.id) return null;
      const m = u.user_metadata ?? {};
      const name = m.full_name || m.name || [m.first_name, m.last_name].filter(Boolean).join(" ") || String(u.email ?? "").split("@")[0];
      return { id: u.id, name, exp: expOf(token) };
    },
    isMember: async (token, workspace) => {
      const res = await fetch(`${url}/rest/v1/rpc/is_member`, { method: "POST", headers: asUser(token), body: JSON.stringify({ ws: workspace }), signal: AbortSignal.timeout(8000) });
      return res.ok && (await res.json()) === true;
    },
  });

  const relay = createRelay({
    secret,
    log,
    collab,
    verifyKey: async (apiKey) => {
      if (!isKey(apiKey)) return null;
      const rows = await rest("rpc/api_key_auth", { method: "POST", body: JSON.stringify({ p_hash: hashOf(apiKey) }) });
      const row = rows?.[0];
      return row ? { workspaceId: row.workspace_id, keyId: row.key_id } : null;
    },
    saveTunnel: async ({ workspaceId, keyId, ports }) =>
      (await rest("tunnels", { method: "POST", body: JSON.stringify({ workspace_id: workspaceId, api_key_id: keyId, ports }) }))[0].id,
    touchTunnel: async (id) => void (await rest(`tunnels?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ last_seen_at: new Date().toISOString() }) })),
    closeTunnel: async (id) =>
      void (await rest(`tunnels?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ disconnected_at: new Date().toISOString() }) })),
  });
  relay.server.listen(Number(env("PORT") || 8080), () => log("Relay listening."));

  const api = (env("CLARITIA_API_URL") || env("APP_URL") || "https://app.tryclaritia.com").replace(/\/+$/, "");
  const smtp = createSmtp({
    log,
    checkKey: async (k) => {
      if (!isKey(k)) return "no";
      const row = (await rest("rpc/api_key_check", { method: "POST", body: JSON.stringify({ p_hash: hashOf(k) }), signal: AbortSignal.timeout(8000) }))?.[0];
      if (!row) return "no";
      return row.expired ? "expired" : row.scopes && !row.scopes.includes("emails:send") ? "scope" : "ok";
    },
    post: async (k, emails) => {
      const res = await fetch(`${api}/api/v1/emails/send-batch`, {
        method: "POST",
        headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
        body: JSON.stringify({ emails }),
        signal: AbortSignal.timeout(15_000),
      });
      return { status: res.status, body: await res.json().catch(() => null) };
    },
  });
  smtp.listen(Number(env("SMTP_PORT") || 2525), () => log("SMTP listening."));
  // A deploy stops the container: finish the messages being handed over first.
  process.once("SIGTERM", () => smtp.close(() => process.exit(0)));
}
