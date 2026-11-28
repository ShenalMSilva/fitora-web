import { redirect } from "next/navigation";
import { PromotionPanel } from "@/components/promotion-panel";
import { can, currentUser } from "@/lib/store";
export const dynamic = "force-dynamic";
export default async function PromotionsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!can(user, "promotions.manage")) redirect(user.role === "CUSTOMER" ? "/account" : "/staff");
  return <PromotionPanel />;
}
