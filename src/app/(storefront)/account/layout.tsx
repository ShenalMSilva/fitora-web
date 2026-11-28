import { redirect } from "next/navigation";
import { currentUser } from "@/lib/store";
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  if (!await currentUser()) redirect("/login");
  return children;
}
