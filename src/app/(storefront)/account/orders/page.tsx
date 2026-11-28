import { redirect } from "next/navigation";

export default function AccountOrdersRoute() {
  redirect("/account?section=orders");
}
