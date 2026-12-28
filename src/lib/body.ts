// The one way an API route reads a JSON body. A body can be anything someone sends, "null" and "[]" included, so it's
// an object or nothing before a route looks inside. tests/gates.test.ts fails on a route that calls request.json().

/** The JSON object in a text, or null when it holds anything else. */
export function parseObject(text: string): Record<string, unknown> | null {
  try {
    const b = JSON.parse(text) as unknown;
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A request's JSON object, or null when its body is anything else. */
export const jsonBody = async (request: Request) => parseObject(await request.text().catch(() => ""));

/** A request's JSON object, or an empty one: every field then reads as missing, which each route already answers. */
export const bodyOf = async (request: Request): Promise<Record<string, unknown>> => (await jsonBody(request)) ?? {};
