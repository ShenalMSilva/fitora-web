import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { StaffOrdersPanel } from "@/components/fulfillment-panel";
import { InventoryPanel } from "@/components/inventory-panel";
import { StaffReturnsPanel } from "@/components/returns-panel";
import { SupportPanel } from "@/components/support-panel";
import { StaffDashboard } from "@/components/staff-dashboard";
import { NotificationsPanel } from "@/components/notifications-panel";
import { ProductAdminPanel } from "@/components/storefront";
import { returnAccess } from "@/lib/returns";
import { fulfillmentQueue } from "@/lib/fulfillment";
import { can, currentUser } from "@/lib/store";
import { staffSummary } from "@/lib/staff-workspace";

export const dynamic = "force-dynamic";

const workspaces = {
  DELIVERY: ["Delivery rider", "Update your assigned deliveries, record failed attempts, and collect cash on delivery."],
  ORDER_PROCESSING: ["Order processing", "Pack orders approved for processing and assign shipments to delivery riders."],
  INVENTORY: ["Inventory operations", "Add products, receive stock and purchase orders, check availability, and inspect returned items."],
  SUPPORT: ["Customer support", "Reply to tickets, look up orders, and review customer return requests."],
  MANAGER: ["Operations manager", "Assign staff, monitor orders and stock, and coordinate support and returns."],
  ADMIN: ["Store operations", "Manage orders and daily operations."],
  SUPER_ADMIN: ["Store operations", "Manage orders and daily operations."],
} as const;

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role === "CUSTOMER") redirect("/account");
  const { view } = await searchParams;

  const [title, description] = workspaces[user.role];
  const manage = can(user, "tasks.manage") || can(user, "staff.manage");
  const isAdmin = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
  const tools: { id: string; title: string; content: ReactNode }[] = [];
  const isRider = user.role === "DELIVERY";
  if (can(user, "support.manage") && user.role === "SUPPORT") {
    tools.push({ id: "support", title: "Support tickets", content: <SupportPanel mode="staff" /> });
  }
  if (can(user, "orders.read")) {
    tools.push({
      id: "orders",
      title: isRider ? "My deliveries" : user.role === "ORDER_PROCESSING" ? "Processing queue" : user.role === "SUPPORT" ? "Order lookup" : "Order queue",
      content: <StaffOrdersPanel role={user.role} canVerify={can(user, "payments.verify")}
        canProcess={can(user, "orders.process")} canDeliver={can(user, "deliveries.update")}
        initialQueue={view === "orders" ? fulfillmentQueue(user) : undefined} />,
    });
  }
  if (can(user, "inventory.read") && user.role !== "ORDER_PROCESSING") {
    tools.push({ id: "stock", title: "Inventory", content: <InventoryPanel embedded admin={isAdmin} receive={can(user, "inventory.receive")} /> });
  }
  if (user.role === "INVENTORY" && can(user, "products.create")) {
    tools.push({ id: "products", title: "Add products", content: <ProductAdminPanel createOnly /> });
  }
  const returns = returnAccess(user);
  if (returns.review || returns.receive || returns.admin) {
    tools.push({ id: "returns", title: user.role === "INVENTORY" ? "Return intake" : "Returns", content: <StaffReturnsPanel embedded /> });
  }
  if (can(user, "support.manage") && user.role !== "SUPPORT") {
    tools.push({ id: "support", title: "Support tickets", content: <SupportPanel mode="staff" /> });
  }
  tools.push({ id: "notifications", title: "Notifications", content: <NotificationsPanel /> });

  return <StaffDashboard title={title} description={description} name={user.name} email={user.email}
    role={user.role} manage={manage} tools={tools} view={view}
    summary={view && (tools.some(tool => tool.id === view) || view === "tasks" || view === "account") ? [] : staffSummary(user)} />;
}
