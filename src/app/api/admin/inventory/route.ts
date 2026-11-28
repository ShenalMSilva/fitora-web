import { endpoint, InputError, json } from "@/lib/http";
import { inventoryList, receiveStock, requirePermission, requireUser } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async () => {
  const user = await requireUser(); requirePermission(user, "inventory.read");
  return Response.json({ inventory: inventoryList() }, { headers: { "Cache-Control": "no-store" } });
});
export const POST = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  if (typeof body.variantId !== "string" || typeof body.quantity !== "number" || typeof body.reason !== "string") throw new InputError("Choose a product option and quantity, and explain the stock receipt.");
  return Response.json({ inventory: receiveStock(user, body.variantId, body.quantity, body.reason) }, { status: 201 });
});
