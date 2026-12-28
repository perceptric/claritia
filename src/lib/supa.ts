import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { gateFetch } from "./text.ts";

/** The sign-in service, and the relay's live-editing address (COLLAB_URL, docs/optimize-plan.md O4) when set. */
export type SupaConfig = { url: string; key: string; collab?: string | null };

let client: SupabaseClient | null = null;

/** One Supabase client for the browser. Sessions are kept in this browser and refresh on their own. */
export function getSupabase({ url, key }: SupaConfig): SupabaseClient {
  client ??= createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
    global: { fetch: gateFetch },
  });
  return client;
}
