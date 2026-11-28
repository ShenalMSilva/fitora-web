export class InputError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function endpoint(handler: (request: Request) => Promise<Response> | Response):
  (request: Request) => Promise<Response>;
export function endpoint<P extends Record<string, string>>(
  handler: (request: Request, context?: { params: Promise<P> }) => Promise<Response> | Response,
): (request: Request, context: { params: Promise<P> }) => Promise<Response>;
export function endpoint<P extends Record<string, string>>(
  handler: (request: Request, context?: { params: Promise<P> }) => Promise<Response> | Response,
) {
  return async (request: Request, context?: { params: Promise<P> }) => {
    try {
      const origin = request.headers.get("origin");
      if (request.method !== "GET" && (request.headers.get("sec-fetch-site") === "cross-site" ||
        (origin && new URL(origin).host !== (request.headers.get("host") || new URL(request.url).host)))) {
        throw new InputError("Use this feature from the FITORA app.", 403);
      }
      return await handler(request, context);
    } catch (error) {
      if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
      console.error("FITORA request failed", error);
      return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}
export async function json(request: Request): Promise<Record<string, unknown>> {
  try {
    const data = await request.json();
    if (!data || Array.isArray(data) || typeof data !== "object") throw new Error();
    return data;
  } catch { throw new InputError("Send a valid JSON object."); }
}
export async function form(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit + 65536) throw new InputError("That file is too large.", 413);
  try { return await request.formData(); }
  catch { throw new InputError("Choose a valid file to upload."); }
}
export async function file(data: FormData, key: string, limit: number) {
  const value = data.get(key);
  if (!value || typeof value === "string" || !value.size) throw new InputError("Choose a file first.");
  if (value.size > limit) throw new InputError("That file is too large.", 413);
  return Buffer.from(await value.arrayBuffer());
}
