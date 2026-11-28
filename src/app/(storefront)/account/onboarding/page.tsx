import { redirect } from "next/navigation";
import { currentUser, customerOnboardingComplete } from "@/lib/store";
import { OnboardingWizard } from "@/components/onboarding-wizard";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role !== "CUSTOMER") redirect("/account");
  if (customerOnboardingComplete(user.id)) redirect("/account");
  return <main className="shell content-page narrow onboarding-page">
    <span className="eyebrow">YOUR FITORA STYLE PROFILE</span>
    <h1>Find pieces that feel like you.</h1>
    <p className="muted">A few quick steps help us suggest better fitting clothes and styles you’ll enjoy.</p>
    <OnboardingWizard />
  </main>;
}
