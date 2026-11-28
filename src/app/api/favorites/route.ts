import { endpoint, InputError, json } from "@/lib/http";
import { favoritesFor, requireUser, saveFavorite } from "@/lib/store";

const headers = { "Cache-Control": "no-store" };

export const GET = endpoint(async () => {
  const user = await requireUser();
  return Response.json(favoritesFor(user.id), { headers });
});

export const PUT = endpoint(async request => {
  const user = await requireUser();
  const { productId, saved } = await json(request);
  if (typeof productId !== "string" || typeof saved !== "boolean") throw new InputError("Choose a product.");
  return Response.json(saveFavorite(user.id, productId, saved), { headers });
});
