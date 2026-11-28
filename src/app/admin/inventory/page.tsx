import { redirect } from "next/navigation";
import { InventoryPanel } from "@/components/inventory-panel";
import { can, currentUser } from "@/lib/store";
export const dynamic = "force-dynamic";
export default async function AdminInventoryPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!can(user, "inventory.read")) redirect(user.role === "CUSTOMER" ? "/account" : "/staff");
  return <InventoryPanel admin={user.role === "ADMIN" || user.role === "SUPER_ADMIN"} receive={can(user, "inventory.receive")} />;
}
