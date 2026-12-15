// How a receiver checks a webhook's Claritia-Signature (T4): the short examples Settings › Webhooks and /docs/api show.
// tests/webhookSignature.test.ts runs the Node one against a real signed send, so the shown code always works.
// Runs anywhere.

export const SIGNATURE_NODE = `import { createHmac, timingSafeEqual } from "node:crypto";

// body: the raw request body as text. header: the Claritia-Signature header.
export function verify(body, header, secret) {
  const { t, v1 } = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  const want = createHmac("sha256", secret).update(\`\${t}.\${body}\`).digest("hex");
  const fresh = Math.abs(Date.now() / 1000 - Number(t)) < 300;
  return fresh && v1?.length === want.length && timingSafeEqual(Buffer.from(v1), Buffer.from(want));
}`;

export const SIGNATURE_PYTHON = `import hashlib, hmac, time

# body: the raw request body as bytes. header: the Claritia-Signature header.
def verify(body: bytes, header: str, secret: str) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(","))
    want = hmac.new(secret.encode(), f"{parts['t']}.".encode() + body, hashlib.sha256).hexdigest()
    fresh = abs(time.time() - int(parts["t"])) < 300
    return fresh and hmac.compare_digest(parts.get("v1", ""), want)`;
