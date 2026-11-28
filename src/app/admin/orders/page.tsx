import { redirect } from "next/navigation";
import { StaffOrdersPanel } from "@/components/fulfillment-panel";
import { fulfillmentQueue } from "@/lib/fulfillment";
import { can, currentUser } from "@/lib/store";

export default async function AdminOrdersPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!can(user, "orders.read")) redirect("/staff");
  return <main className="shell content-page">
    <h1>Orders</h1>
    <StaffOrdersPanel role={user.role} canVerify={can(user, "payments.verify")}
      canProcess={can(user, "orders.process")} canDeliver={can(user, "deliveries.update")}
      initialQueue={fulfillmentQueue(user)} />
  </main>;
}
