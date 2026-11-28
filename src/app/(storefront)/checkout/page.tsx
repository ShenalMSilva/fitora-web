import { CheckoutPage } from "@/components/storefront";
import { checkoutRates, currentUser, deliveryProfile, listAddresses } from "@/lib/store";

export default async function CheckoutRoute() {
  const user = await currentUser();
  return <CheckoutPage delivery={user ? deliveryProfile(user.id) : undefined}
    rates={checkoutRates()} addresses={user ? listAddresses(user.id) : []} bankInstructions={process.env.FITORA_BANK_TRANSFER_INSTRUCTIONS} signedIn={!!user} />;
}
