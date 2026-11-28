import { endpoint } from "@/lib/http";
import { productsForShop } from "@/lib/store";
export const runtime = "nodejs";
// Public catalogue reads must use the same publication/archive rules as the storefront.
export const GET = endpoint(() => Response.json(productsForShop(), { headers: { "Cache-Control": "no-store" } }));
