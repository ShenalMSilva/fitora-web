import { endpoint, json } from "@/lib/http";
import { requirePermission, requireUser, storeDb } from "@/lib/store";
import { listPromotions, savePromotion } from "@/lib/promotions";
import { writeAudit } from "@/lib/audit-log";

export const runtime = "nodejs";
export const GET = endpoint(async () => {
  const user = await requireUser(); requirePermission(user, "promotions.manage");
  return Response.json({ promotions: listPromotions(storeDb()) }, { headers: { "Cache-Control": "no-store" } });
});
export const POST = endpoint(async request => {
  const user = await requireUser(); requirePermission(user, "promotions.manage");
  const id = savePromotion(storeDb(), await json(request));
  writeAudit(user.id,"PROMOTION_CREATED","PROMOTION",id);
  return Response.json({ id }, { status: 201, headers: { "Cache-Control": "no-store" } });
});
