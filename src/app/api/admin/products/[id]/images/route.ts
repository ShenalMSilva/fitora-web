import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { endpoint, file, form } from "@/lib/http";
import { saveMedia } from "@/lib/media";
import { requirePermission, requireUser, storeDb } from "@/lib/store";

export const runtime = "nodejs";
const IMAGE_LIMIT = 8 * 1024 * 1024;

export const POST = endpoint(async (request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(); requirePermission(user, "products.update");
  const { id } = await context!.params; const connection = storeDb();
  if (!connection.prepare("SELECT 1 FROM Product WHERE id=?").get(id)) return Response.json({ error: "Product not found." }, { status: 404 });
  const data = await form(request, IMAGE_LIMIT);
  const bytes = await file(data, "image", IMAGE_LIMIT);
  let normalized: Buffer;
  try { normalized = await sharp(bytes).rotate().resize({ width: 1800, height: 2200, fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer(); }
  catch { return Response.json({ error: "Choose a valid JPG, PNG or WebP image." }, { status: 400 }); }
  const storageName = await saveMedia(normalized, "webp");
  const imageId = randomUUID(); const path = `/api/product-images/${imageId}`;
  const count = (connection.prepare("SELECT COUNT(*) AS count FROM StoreProductImage WHERE productId=?").get(id) as { count: number }).count;
  const makeCover = new URL(request.url).searchParams.get("cover") === "1" || count === 0;
  const alt = typeof data.get("alt") === "string" ? String(data.get("alt")).trim().slice(0, 160) : "";
  connection.transaction(() => {
    if (makeCover) connection.prepare("UPDATE StoreProductImage SET isCover=0 WHERE productId=?").run(id);
    connection.prepare("INSERT INTO StoreProductImage(id,productId,path,storageName,alt,sortOrder,isCover) VALUES (?,?,?,?,?,?,?)")
      .run(imageId, id, path, storageName, alt, count, makeCover ? 1 : 0);
    if (makeCover) connection.prepare("UPDATE Product SET imagePath=? WHERE id=?").run(path, id);
  })();
  return Response.json({ image: { id: imageId, path, sortOrder: count, isCover: makeCover } }, { status: 201 });
});
