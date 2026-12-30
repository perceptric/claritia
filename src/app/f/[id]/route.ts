import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleaningCtx } from "@/lib/contacts/server";
import { pageOf, questionsOf, type FormDef } from "@/lib/forms/forms";
import { renderForm } from "@/lib/forms/render";
import { submitForm } from "@/lib/forms/submit";
import { serviceClient } from "@/lib/serviceClient";
import { Buckets } from "../../../../collect/limits";

// A live form at /f/<id>, on its own or inside a page's frame. GET shows it, POST takes an answer.

const MAX_BODY = 64 * 1024;
const perIp = new Buckets(0.2, 10); // 10 at once, then one every 5 seconds
const perForm = new Buckets(20, 100);

type Params = { params: Promise<{ id: string }> };

async function liveForm(db: SupabaseClient, id: string): Promise<(FormDef & { workspace_id: string }) | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data, error } = await db.from("forms").select("id, workspace_id, name, status, fields, button, thanks, consent").eq("id", id).eq("status", "live").maybeSingle();
  if (error) throw new Error(error.message);
  return data as (FormDef & { workspace_id: string }) | null;
}

export async function GET(request: Request, { params }: Params) {
  const db = serviceClient();
  const form = db ? await liveForm(db, (await params).id) : null;
  const nonce = randomBytes(16).toString("base64");
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; base-uri 'none'`,
  };
  if (!db || !form) return new Response("<!doctype html><meta charset=utf-8><title>Form</title><p>This form isn't available.</p>", { status: db ? 404 : 503, headers });
  const { custom } = await cleaningCtx(db, form.workspace_id);
  const page = pageOf(new URL(request.url).searchParams.get("page"));
  return new Response(renderForm(form, questionsOf(form.fields, custom), { nonce, page }), { headers });
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const h = request.headers;
  // The address our host's edge saw; headers a browser can set are ignored.
  const ip = h.get("fly-client-ip") || h.get("cf-connecting-ip") || h.get("true-client-ip");
  if ((ip && !perIp.take(ip)) || !perForm.take(id)) return Response.json({ error: "Too many tries. Wait a moment and try again." }, { status: 429 });
  const text = await request.text();
  if (text.length > MAX_BODY) return Response.json({ error: "That's too long to send." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Reload the page and try again." }, { status: 400 });
  }
  const db = serviceClient();
  if (!db) return Response.json({ error: "Not set up." }, { status: 503 });
  const form = await liveForm(db, id);
  if (!form) return Response.json({ error: "This form isn't available." }, { status: 404 });
  const r = await submitForm((fn, args) => db.rpc(fn, args), form, await cleaningCtx(db, form.workspace_id), body);
  return "ok" in r ? Response.json({ ok: true }) : Response.json({ error: r.error, key: r.key }, { status: r.status });
}
