import { profileView } from "@/lib/db";
import { catalogueOptions, currentUser, isFittingOwner, productsForShop, searchProducts, withUserFittingProfile, type ShopQuery } from "@/lib/store";
import { Shop } from "@/components/shop";
export const dynamic = "force-dynamic";
export default async function ShopPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const product = typeof params.product === "string" ? params.product : undefined;
  const reviewFocus = params.review === "1";
  const reviewOrderItem = typeof params.orderItem === "string" ? params.orderItem : undefined;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const category = typeof params.category === "string" ? params.category : "All";
  const stringParam = (name: string) => typeof params[name] === "string" ? params[name] as string : undefined;
  const page = Number(stringParam("page") ?? 1);
  const pageSize = Number(stringParam("pageSize") ?? 12);
  const result = searchProducts({ query, category, gender: stringParam("gender"), size: stringParam("size"), color: stringParam("color"),
    brand: stringParam("brand"), material: stringParam("material"), minPrice: Number(stringParam("minPrice")) || undefined,
    maxPrice: Number(stringParam("maxPrice")) || undefined, stock: stringParam("stock") === "in" || stringParam("stock") === "out" ? stringParam("stock") as "in" | "out" : undefined,
    sort: stringParam("sort") as ShopQuery["sort"], page: Number.isFinite(page) ? page : 1, pageSize: Number.isFinite(pageSize) ? pageSize : 12 });
  const user = await currentUser();
  const fittingProfile = user && await isFittingOwner(user) ? withUserFittingProfile(user, () => profileView()) : null;
  const initialProduct = product ? productsForShop().find(item => item.id === product) : undefined;
  return <Shop key={JSON.stringify([product, reviewFocus, reviewOrderItem, query, category, page, stringParam("gender"), stringParam("size"), stringParam("color"), stringParam("brand"), stringParam("material"), stringParam("minPrice"), stringParam("maxPrice"), stringParam("stock"), stringParam("sort")])}
    products={result.products} initialProduct={initialProduct} initialReviewFocus={reviewFocus} initialReviewOrderItem={reviewOrderItem} profile={fittingProfile} initialProductId={product} initialCategory={category} signedIn={!!user} query={query}
    pageInfo={{ total: result.total, page: result.page, pageSize: result.pageSize }} filters={{ gender: stringParam("gender") ?? "", size: stringParam("size") ?? "", color: stringParam("color") ?? "", brand: stringParam("brand") ?? "", material: stringParam("material") ?? "", minPrice: stringParam("minPrice") ?? "", maxPrice: stringParam("maxPrice") ?? "", stock: stringParam("stock") ?? "", sort: stringParam("sort") ?? "" }} options={catalogueOptions()} />;
}
