import { endpoint } from "@/lib/http";
import { customerOrders, requireUser } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async () => {
  const user = await requireUser();
  return Response.json({ orders: customerOrders(user.id) }, { headers: { "Cache-Control": "no-store" } });
});
