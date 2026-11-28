import { endpoint, json } from "@/lib/http";
import { inventoryOperations, mutateInventory } from "@/lib/inventory";
import { requirePermission, requireUser } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async () => {
  requirePermission(await requireUser(), "inventory.read");
  return Response.json(inventoryOperations(), { headers: { "Cache-Control": "no-store" } });
});
export const POST = endpoint(async request => {
  const user = await requireUser();
  return Response.json(mutateInventory(user, await json(request)), { headers: { "Cache-Control": "no-store" } });
});
