import { endpoint, InputError, json } from "@/lib/http";
import { favoritesFor, requireUser, saveFavorite, wishlistMoveToCart } from "@/lib/store";

const headers = { "Cache-Control": "no-store" };

export const GET = endpoint(async () => {
  const user = await requireUser();
  return Response.json(favoritesFor(user.id), { headers });
});

export const PUT = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  if (typeof body.productId !== "string" || typeof body.saved !== "boolean") throw new InputError("Choose a product.");
  return Response.json(saveFavorite(user.id, body.productId, body.saved), { headers });
});

export const POST = endpoint(async request => {
  const user = await requireUser();
  const body = await json(request);
  if (typeof body.productId !== "string") throw new InputError("Choose a product.");
  return Response.json(wishlistMoveToCart(user.id, body.productId, typeof body.variantId === "string" ? body.variantId : undefined), { headers });
});
