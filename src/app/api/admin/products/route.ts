import { endpoint, json } from "@/lib/http";
import { adminProducts, createProduct, type ProductInput } from "@/lib/product-service";
import { requirePermission, requireUser } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(async () => {
  const user = await requireUser(); requirePermission(user, "products.read");
  return Response.json({ products: adminProducts() },
  { headers: { "Cache-Control": "no-store" } });
});
export const POST = endpoint(async request => {
  const user = await requireUser(); requirePermission(user, "products.create");
  const body = await json(request);
  return Response.json({ product: createProduct(body as unknown as ProductInput,user.id) }, { status: 201 });
});
