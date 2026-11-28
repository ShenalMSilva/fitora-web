import { endpoint, InputError, json } from "@/lib/http";
import { requirePermission, requireUser, storeDb } from "@/lib/store";

export const runtime = "nodejs";
export const PATCH = endpoint(async (request, context?: { params: Promise<{ id: string; imageId: string }> }) => {
  const user = await requireUser(); requirePermission(user, "products.update");
  const { id, imageId } = await context!.params; const body = await json(request); const connection = storeDb();
  const image = connection.prepare("SELECT id,path FROM StoreProductImage WHERE id=? AND productId=?").get(imageId, id) as { id: string; path: string } | undefined;
  if (!image) throw new InputError("Product image not found.", 404);
  if (body.alt !== undefined && (typeof body.alt !== "string" || body.alt.trim().length > 160)) throw new InputError("Enter a shorter image description.");
  if (body.sortOrder !== undefined && (!Number.isInteger(body.sortOrder) || (body.sortOrder as number) < 0 || (body.sortOrder as number) > 9999)) throw new InputError("Enter a valid image order.");
  const cover = body.isCover === undefined ? undefined : body.isCover;
  if (cover !== undefined && typeof cover !== "boolean") throw new InputError("Choose a valid cover setting.");
  connection.transaction(() => {
    if (cover) connection.prepare("UPDATE StoreProductImage SET isCover=0 WHERE productId=?").run(id);
    connection.prepare("UPDATE StoreProductImage SET alt=COALESCE(?,alt),sortOrder=COALESCE(?,sortOrder),isCover=COALESCE(?,isCover) WHERE id=? AND productId=?")
      .run(body.alt === undefined ? null : String(body.alt).trim(), body.sortOrder === undefined ? null : body.sortOrder, cover === undefined ? null : (cover ? 1 : 0), imageId, id);
    if (cover) connection.prepare("UPDATE Product SET imagePath=? WHERE id=?").run(image.path, id);
  })();
  return Response.json({ ok: true });
});
