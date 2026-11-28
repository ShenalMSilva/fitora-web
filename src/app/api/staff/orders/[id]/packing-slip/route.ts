import { endpoint } from "@/lib/http";
import { packingOrder } from "@/lib/fulfillment";
import { orderDocument } from "@/lib/order-document";
import { requireUser } from "@/lib/store";

export const GET = endpoint(async (_request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  return orderDocument(packingOrder(user,(await context!.params).id),"packing-slip");
});
