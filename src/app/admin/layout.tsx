import type { ReactNode } from "react";
import { currentUser } from "@/lib/store";
import { AdminWorkspace } from "./workspace";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  if (!user || (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN")) return children;
  return <AdminWorkspace name={user.name} role={user.role}>{children}</AdminWorkspace>;
}
