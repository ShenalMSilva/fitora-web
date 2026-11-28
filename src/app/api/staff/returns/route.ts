import { endpoint, InputError, json } from "@/lib/http";
import { advanceReturn, staffReturns } from "@/lib/returns";
import { requireUser } from "@/lib/store";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
export const GET = endpoint(async () => Response.json(staffReturns(await requireUser()),{headers}));
export const PATCH = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  if (typeof body.id !== "string" || body.id.length > 80) throw new InputError("Select a return.");
  advanceReturn(user,body.id,body);
  return Response.json(staffReturns(user),{headers});
});
