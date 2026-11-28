import { redirect } from "next/navigation";
import { ProductAdminPanel } from "@/components/storefront";
import { can, currentUser } from "@/lib/store";
export const dynamic = "force-dynamic";
export default async function AdminProductsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!can(user, "products.read")) redirect("/staff");
  return <ProductAdminPanel />;
}
