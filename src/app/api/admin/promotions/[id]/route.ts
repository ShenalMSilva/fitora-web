import { endpoint, json } from "@/lib/http";
import { requirePermission, requireUser, storeDb } from "@/lib/store";
import { savePromotion } from "@/lib/promotions";

export const runtime = "nodejs";
export const PATCH = endpoint(async (request: Request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(); requirePermission(user, "promotions.manage");
  const body = await json(request);
  const { id } = await context!.params;
  savePromotion(storeDb(), body, id);
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
});
