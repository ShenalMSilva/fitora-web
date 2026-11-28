import { endpoint } from "@/lib/http";
import { cancelOrder, requireUser } from "@/lib/store";

export const runtime = "nodejs";
export const POST = endpoint(async (_request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await context!.params;
  return Response.json({ order: cancelOrder(user.id, id) });
});
