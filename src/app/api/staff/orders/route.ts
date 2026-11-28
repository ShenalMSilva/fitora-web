import { endpoint, json } from "@/lib/http";
import { configureShipping, fulfillmentQueue, fulfillOrder } from "@/lib/fulfillment";
import { requireUser } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async request => {
  const user = await requireUser();
  const query = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(1_000_000, Number.parseInt(query.get("page") ?? "",10) || 1));
  return Response.json(fulfillmentQueue(user,query.get("q") ?? "",query.get("status") ?? "",page),
    { headers: { "Cache-Control": "no-store" } });
});
export const PATCH = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  if (body.action === "shipping") configureShipping(user,body);
  else fulfillOrder(user,body);
  return Response.json({ ok: true });
});
