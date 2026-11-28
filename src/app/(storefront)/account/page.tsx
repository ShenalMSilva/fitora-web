import { redirect } from "next/navigation";
import { CustomerAccountDashboard } from "@/components/customer-account-dashboard";
import { profileView } from "@/lib/db";
import { currentUser, isFittingOwner, withUserFittingProfile } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function AccountRoute({ searchParams }: { searchParams: Promise<{ section?: string | string[] }> }) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role !== "CUSTOMER") redirect(user.role === "ADMIN" || user.role === "SUPER_ADMIN" ? "/admin" : "/staff");
  const params = await searchParams;
  const section = Array.isArray(params.section) ? params.section[0] : params.section;
  const profile = await isFittingOwner(user) ? withUserFittingProfile(user, () => profileView()) : null;
  return <CustomerAccountDashboard user={user} section={section} profile={profile} />;
}
