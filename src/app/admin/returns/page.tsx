import { redirect } from "next/navigation";
import { StaffReturnsPanel } from "@/components/returns-panel";
import { returnAccess } from "@/lib/returns";
import { currentUser } from "@/lib/store";

export default async function ReturnsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!Object.values(returnAccess(user)).some(Boolean)) redirect(user.role === "CUSTOMER" ? "/account" : "/staff");
  return <StaffReturnsPanel />;
}
