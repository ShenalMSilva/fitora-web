import { redirect } from "next/navigation";
import { StaffAdminPanel } from "@/components/storefront";
import { can, currentUser } from "@/lib/store";
export const dynamic = "force-dynamic";
export default async function StaffAdminPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!can(user, "staff.manage")) redirect("/staff");
  return <StaffAdminPanel />;
}
