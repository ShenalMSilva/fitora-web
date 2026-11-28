import { redirect } from "next/navigation";
import { ReviewModeration } from "@/components/review-moderation";
import { can,currentUser } from "@/lib/store";
export const dynamic="force-dynamic";
export default async function ReviewsPage(){const user=await currentUser();if(!user)redirect("/login");if(!can(user,"reviews.moderate"))redirect(user.role==="CUSTOMER"?"/account":"/staff");return <ReviewModeration/>;}
