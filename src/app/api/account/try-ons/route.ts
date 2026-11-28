import { endpoint } from "@/lib/http";
import { requireFittingOwner, tryOnHistory } from "@/lib/store";

export const GET = endpoint(async () => {
  const user = await requireFittingOwner();
  return Response.json({ history: tryOnHistory(user.id) }, { headers: { "Cache-Control": "no-store" } });
});
