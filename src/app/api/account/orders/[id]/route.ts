import { endpoint } from "@/lib/http";
import { customerOrderDetail } from "@/lib/fulfillment";
import { orderDocument } from "@/lib/order-document";
import { requireUser } from "@/lib/store";

export const GET = endpoint(async (request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const order = customerOrderDetail(user.id,(await context!.params).id);
  if (new URL(request.url).searchParams.has("invoice")) return orderDocument(order,"invoice");
  return Response.json(order,{ headers: { "Cache-Control": "private, no-store" } });
});
