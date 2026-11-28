import { profileView } from "@/lib/db";
import { Settings } from "@/components/settings";
import { redirect } from "next/navigation";
import { currentUser, isFittingOwner, withUserFittingProfile } from "@/lib/store";
export const dynamic = "force-dynamic";
export default async function SettingsPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!(await isFittingOwner(user))) redirect("/account");
  return withUserFittingProfile(user, () => <Settings initial={profileView()} />);
}
