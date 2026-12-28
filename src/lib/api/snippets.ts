// The send call in curl, Node, Python and PHP (T11): the transactional email's API panel and /docs/api, filled with
// the email's ID and its sample event. Runs anywhere.

export type SnippetLang = "curl" | "node" | "python" | "php";
export const SNIPPET_LANGS: { id: SnippetLang; label: string }[] = [
  { id: "curl", label: "curl" },
  { id: "node", label: "Node" },
  { id: "python", label: "Python" },
  { id: "php", label: "PHP" },
];

const INDENT = 2;
const json = (v: unknown, pad = 0) => JSON.stringify(v, null, INDENT).replace(/\n/g, `\n${" ".repeat(pad)}`);

/** Python's literal for a JSON value: true, false and null spelled its way. */
function py(v: unknown, pad = 0): string {
  const [at, end] = [" ".repeat(pad + INDENT), " ".repeat(pad)];
  if (v === null || v === undefined) return "None";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => `${at}${py(x, pad + INDENT)}`).join(",\n")}\n${end}]` : "[]";
  if (typeof v === "object") {
    const rows = Object.entries(v).map(([k, x]) => `${at}${JSON.stringify(k)}: ${py(x, pad + INDENT)}`);
    return rows.length ? `{\n${rows.join(",\n")}\n${end}}` : "{}";
  }
  return JSON.stringify(v);
}

/** PHP's array literal for a JSON object. */
function php(v: unknown, pad = 0): string {
  const sp = (n: number) => " ".repeat(n);
  if (v === null) return "null";
  if (Array.isArray(v)) return `[${v.map((x) => php(x, pad)).join(", ")}]`;
  if (typeof v === "object") {
    const rows = Object.entries(v as Record<string, unknown>).map(([k, x]) => `${sp(pad + 4)}${JSON.stringify(k).replace(/^"|"$/g, "'")} => ${php(x, pad + 4)},`);
    return rows.length ? `[\n${rows.join("\n")}\n${sp(pad)}]` : "[]";
  }
  if (typeof v === "string") return `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  return String(v);
}

/** What the API sheet can add to a send. */
export type SendOption = "schedule" | "attachment" | "copies" | "tags" | "once";
export const SEND_OPTIONS: { id: SendOption; label: string }[] = [
  { id: "schedule", label: "Schedule" },
  { id: "attachment", label: "Attachment" },
  { id: "copies", label: "cc and bcc" },
  { id: "tags", label: "Tags" },
  { id: "once", label: "No duplicates" },
];

type SnippetInput = {
  base: string;
  email: string;
  data: Record<string, unknown>;
  to?: string;
  options?: SendOption[];
  /** A list of sends in one call, to these addresses. */
  batch?: string[];
  /** For the sample time a schedule shows; tomorrow at 9:00 UTC from it. */
  now?: number;
};

const DAY_MS = 86_400_000;
const NINE = 9;
/** Tomorrow at 9:00 UTC. */
function tomorrow(now: number): string {
  const d = new Date(now + DAY_MS);
  d.setUTCHours(NINE, 0, 0, 0);
  return d.toISOString().replace(".000", "");
}

/** The JSON a send takes, with the options asked for. */
export function sendBody(o: SnippetInput): Record<string, unknown> {
  const on = new Set(o.options ?? []);
  const one = (to: string) => ({ email: o.email, to, data: o.data });
  if (o.batch) return { emails: o.batch.map(one) };
  return {
    ...one(o.to ?? "ana@example.com"),
    ...(on.has("schedule") ? { scheduled_at: tomorrow(o.now ?? Date.now()) } : {}),
    ...(on.has("attachment") ? { attachments: [{ filename: "receipt.pdf", url: "https://example.com/receipt.pdf" }] } : {}),
    ...(on.has("copies") ? { cc: ["accounts@example.com"], bcc: ["records@example.com"] } : {}),
    ...(on.has("tags") ? { tags: [{ name: "store", value: "portland" }] } : {}),
    ...(on.has("once") ? { idempotency_key: `${o.email}-1042` } : {}),
  };
}

/** The call to send this email, in one language: to one address, or to a list with `batch`. */
export const sendSnippet = (lang: SnippetLang, o: SnippetInput): string => callSnippet(lang, `${o.base.replace(/\/$/, "")}/api/v1/emails/${o.batch ? "send-batch" : "send"}`, sendBody(o));

/** The call that starts a workflow with an event from the app (docs/transactional-workflows.md). */
export const eventSnippet = (lang: SnippetLang, base: string, event: object): string => callSnippet(lang, `${base.replace(/\/$/, "")}/api/v1/events`, event);

/** A POST to the API in one language. */
function callSnippet(lang: SnippetLang, url: string, body: object): string {
  switch (lang) {
    case "curl":
      return `curl ${url} \\\n  -H "Authorization: Bearer $CLARITIA_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '${json(body, 2).replace(/'/g, "'\\''")}'`;
    case "node":
      return `const res = await fetch("${url}", {\n  method: "POST",\n  headers: {\n    Authorization: \`Bearer \${process.env.CLARITIA_KEY}\`,\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify(${json(body, 2)}),\n});\nconst send = await res.json();`;
    case "python":
      return `import os, requests\n\nres = requests.post(\n    "${url}",\n    headers={"Authorization": f"Bearer {os.environ['CLARITIA_KEY']}"},\n    json=${py(body, 4)},\n)\nsend = res.json()`;
    case "php":
      return `<?php\n$ch = curl_init('${url}');\ncurl_setopt_array($ch, [\n    CURLOPT_POST => true,\n    CURLOPT_RETURNTRANSFER => true,\n    CURLOPT_HTTPHEADER => [\n        'Authorization: Bearer ' . getenv('CLARITIA_KEY'),\n        'Content-Type: application/json',\n    ],\n    CURLOPT_POSTFIELDS => json_encode(${php(body, 4)}),\n]);\n$send = json_decode(curl_exec($ch), true);`;
  }
}
