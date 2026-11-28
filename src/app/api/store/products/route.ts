import { endpoint } from "@/lib/http";
import { catalogueOptions, searchProducts, type ShopQuery } from "@/lib/store";

export const runtime = "nodejs";
export const GET = endpoint(request => {
  const params = new URL(request.url).searchParams;
  const query = params.get("q") ?? "";
  const page = Number(params.get("page") ?? 1); const pageSize = params.get("suggest") === "1" ? 8 : Number(params.get("pageSize") ?? 12);
  const result = searchProducts({ query, category: params.get("category") ?? undefined, gender: params.get("gender") ?? undefined,
    size: params.get("size") ?? undefined, color: params.get("color") ?? undefined, brand: params.get("brand") ?? undefined,
    material: params.get("material") ?? undefined, minPrice: Number(params.get("minPrice")) || undefined, maxPrice: Number(params.get("maxPrice")) || undefined,
    stock: params.get("stock") === "in" || params.get("stock") === "out" ? params.get("stock") as "in" | "out" : undefined,
    sort: ["newest", "price-asc", "price-desc", "name", "featured"].includes(params.get("sort") ?? "") ? params.get("sort") as ShopQuery["sort"] : undefined,
    page: Number.isFinite(page) ? page : 1, pageSize: Number.isFinite(pageSize) ? pageSize : 12 });
  if (params.get("suggest") === "1") {
    return Response.json({ suggestions: result.products.map(item => ({ id: item.id, name: item.name, imagePath: item.imagePath,
      description: item.description, price: item.price, available: item.available })) }, { headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ ...result, options: catalogueOptions() }, { headers: { "Cache-Control": "no-store" } });
});
