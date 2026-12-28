/** s cut to n characters, with an ellipsis when it was longer. */
export const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** s cut to n characters without splitting an emoji: half of one is text the database refuses. */
export const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n).replace(/[\ud800-\udbff]$/, "") : s);

// The gate for text on its way to the database. Postgres refuses two things JavaScript allows: the null character and
// half an emoji. Every database client is made with gateFetch, and the worker's own connection uses cleanDeep
// (worker-intel/rpc.ts), so no caller has to remember. tests/gates.test.ts fails on a client made without it.
const HALF = /\p{Surrogate}/gu;
/** Text the database can keep: no null characters, and � for half an emoji. */
export const cleanText = (s: string) => s.replace(/\0/g, "").replace(HALF, "\ufffd");

/** cleanText on every string and key inside a value. */
export function cleanDeep(v: unknown): unknown {
  if (typeof v === "string") return cleanText(v);
  if (Array.isArray(v)) return v.map(cleanDeep);
  // Only plain objects: a Date or a Buffer goes on as it is.
  if (v && typeof v === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(v) as object | null)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [cleanText(k), cleanDeep(x)]));
  return v;
}

/** How JSON writes a null character or half an emoji. A whole emoji is never written this way by JSON.stringify. */
const MARK = /\\u(0000|d[89a-f])/i;

/** Our own refusals, "already there" and "no row": answers a caller asked for. */
const EXPECTED = /^(P0001|23505|PGRST116)$/;

/** fetch for a database client: what it sends to the database goes through cleanDeep. Other calls pass untouched. */
export const gateFetch: typeof fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : null;
  if (!url?.includes("/rest/v1/")) return fetch(input, init);
  let body = init?.body;
  if (typeof body === "string" && MARK.test(body)) {
    try {
      body = JSON.stringify(cleanDeep(JSON.parse(body)));
    } catch {
      // Not JSON: the database says so itself.
    }
  }
  const res = await fetch(url.replace(/%00/g, ""), body === init?.body ? init : { ...init, body });
  // On a server, an error the database didn't raise on purpose is always logged, so a caller that ignores its result
  // can't hide it. The function or table and the code only: the message can hold customer data.
  if (!res.ok && typeof window === "undefined") {
    const code = ((await res.clone().json().catch(() => null)) as { code?: string } | null)?.code ?? "";
    if (!EXPECTED.test(code)) console.error(`database: ${init?.method ?? "GET"} ${new URL(url).pathname.slice(9)} answered ${res.status} ${code}`);
  }
  return res;
};
