import { formByEnding } from "@/lib/forms/byEnding";

// A form by its link ending: /f/<workspace>/<ending> (src/lib/forms/byEnding.ts).
export async function GET(request: Request, { params }: { params: Promise<{ id: string; slug: string }> }) {
  const { id: ws, slug } = await params;
  return formByEnding(request, ws, slug);
}
