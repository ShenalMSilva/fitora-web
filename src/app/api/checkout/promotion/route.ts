import { endpoint, InputError, json } from "@/lib/http";
import { checkoutPromotionQuote, requireUser } from "@/lib/store";

export const runtime = "nodejs";
export const POST = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  const method = body.shippingMethod ?? "STANDARD";
  if (method !== "STANDARD" && method !== "EXPRESS" ||
      (body.code !== undefined && typeof body.code !== "string") ||
      (body.addressId !== undefined && typeof body.addressId !== "string") ||
      (body.district !== undefined && typeof body.district !== "string")) throw new InputError("Check the coupon and shipping details.");
  return Response.json(checkoutPromotionQuote(user, body.code, method, body.addressId as string | undefined, body.district as string | undefined),
    { headers: { "Cache-Control": "no-store" } });
});
