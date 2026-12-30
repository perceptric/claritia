import { EMBED_JS } from "@/lib/forms/render";

// The one-line embed: <script async src="https://app.tryclaritia.com/form.js" data-form="…"></script>
export const GET = () => new Response(EMBED_JS, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
