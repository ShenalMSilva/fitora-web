import { redirect } from "next/navigation";
import { SiteContentManager } from "@/components/site-content-manager";
import { can,currentUser } from "@/lib/store";
export const dynamic="force-dynamic";
export default async function ContentManagementPage(){const user=await currentUser();if(!user)redirect("/login");if(!can(user,"settings.manage"))redirect(user.role==="CUSTOMER"?"/account":"/staff");return <SiteContentManager/>;}
