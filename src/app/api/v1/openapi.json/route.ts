import { logged } from "@/lib/api/log";
import { openApi } from "@/lib/api/spec";
import { APP_URL } from "@/lib/site";

// Every /api/v1 route as OpenAPI 3.1 (T11), made from src/lib/api/spec.ts. Open to anyone: it holds no data.
async function get() {
  return Response.json(openApi(APP_URL), { headers: { "cache-control": "public, max-age=300" } });
}

export const GET = logged("/api/v1/openapi.json", get);
