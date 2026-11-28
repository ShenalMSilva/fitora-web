import { endpoint, InputError, json } from "@/lib/http";
import { adminProducts, duplicateProduct, updateProduct, type ProductInput } from "@/lib/product-service";
import { requirePermission, requireUser } from "@/lib/store";

export const runtime = "nodejs";
export const PATCH = endpoint(async (request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(); requirePermission(user, "products.update");
  const { id } = await context!.params;
  const body = await json(request);
  return Response.json({ product: updateProduct(id, body as unknown as ProductInput,user.id) });
});
export const GET = endpoint(async (_request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(); requirePermission(user, "products.read");
  const { id } = await context!.params;
  const item = adminProducts().find(product => product.id === id);
  if (!item) throw new InputError("Product not found.", 404);
  return Response.json({ product: item }, { headers: { "Cache-Control": "no-store" } });
});
export const POST = endpoint(async (request, context?: { params: Promise<{ id: string }> }) => {
  const user = await requireUser(); requirePermission(user, "products.create");
  const { id } = await context!.params; const body = await json(request);
  if (body.action !== "duplicate") throw new InputError("Choose a supported product action.");
  return Response.json({ product: duplicateProduct(id,user.id) }, { status: 201 });
});
