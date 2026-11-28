import { cookies } from "next/headers";
import { endpoint } from "@/lib/http";
import { clearSessionCookie, deleteSession } from "@/lib/store";

export const runtime = "nodejs";
export const POST = endpoint(async () => {
  const jar = await cookies();
  const token = jar.get("fitora_session")?.value;
  if (token) deleteSession(token);
  jar.set(clearSessionCookie());
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
